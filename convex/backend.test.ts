/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { hashPassword } from "./lib/security";

const modules = import.meta.glob("./**/*.ts");

type T = ReturnType<typeof convexTest>;

async function signup(t: T, role: "producer" | "transporter", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: "582914", displayName: `${role} ${phone.slice(-3)}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

describe("auth", () => {
  it("signs up, opens a session and refuses a duplicate phone", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "producer", "+245955000300");
    expect(await t.query(api.auth.session, { token })).toMatchObject({ role: "producer" });
    expect(await t.mutation(internal.auth.signup, { role: "transporter", phone: "+245 955 000 300", pin: "582914", displayName: "Autre" })).toEqual({ ok: false, error: "phone_taken" });
    expect(await t.mutation(internal.auth.signup, { role: "producer", phone: "+245955000301", pin: "12" })).toEqual({ ok: false, error: "invalid_pin" });
  });

  it("logs in with the PIN and locks the number after 5 failures", async () => {
    const t = convexTest(schema, modules);
    await signup(t, "producer", "+245955000302");
    expect(await t.mutation(internal.auth.login, { phone: "+245955000302", pin: "582914" })).toMatchObject({ ok: true });
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(await t.mutation(internal.auth.login, { phone: "+245955000302", pin: "0000" })).toEqual({ ok: false, error: "invalid_credentials" });
    }
    expect(await t.mutation(internal.auth.login, { phone: "+245955000302", pin: "582914" })).toEqual({ ok: false, error: "locked" });
  });

  it("logs out and ignores unknown tokens", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "producer", "+245955000303");
    await t.mutation(api.auth.logout, { token });
    expect(await t.query(api.auth.session, { token })).toBeNull();
    expect(await t.query(api.auth.session, { token: "nope" })).toBeNull();
  });
});

describe("audit H1 : le numéro ne sert jamais de nom", () => {
  it("requires a name without a phone number at signup and in the profile", async () => {
    const t = convexTest(schema, modules);
    const base = { role: "transporter" as const, phone: "+245955000310", pin: "582914" };
    expect(await t.mutation(internal.auth.signup, base)).toEqual({ ok: false, error: "invalid_name" });
    expect(await t.mutation(internal.auth.signup, { ...base, displayName: "+245 955 000 310" })).toEqual({ ok: false, error: "name_has_phone" });
    expect(await t.mutation(internal.auth.signup, { ...base, displayName: "Braima", companyName: "Transportes 955000310" })).toEqual({ ok: false, error: "name_has_phone" });
    const result = await t.mutation(internal.auth.signup, { ...base, displayName: "Braima" });
    if (!result.ok) throw new Error(result.error);
    await expect(t.mutation(api.users.updateProfile, { token: result.token, displayName: "Braima 95 500 03 10" })).rejects.toThrow(/name_has_phone/);
    await expect(t.mutation(api.users.updateProfile, { token: result.token, displayName: "  " })).rejects.toThrow(/invalid_name/);
  });

  it("hides an older account's phone-like name in public views, and the migration renames it", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "transporter", "+245955000320");
    // Ancien compte inscrit sans nom : son numéro lui servait de nom.
    await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", "245955000320")).unique())!;
      await ctx.db.patch("users", user._id, { displayName: "+245955000320", lang: "fr" });
    });
    await t.mutation(api.trucks.create, {
      token, name: "Camion", category: "camion", listingMode: "transport", capacityTons: 10, zone: "gabu", location: "Gabú",
      serviceZones: [], goods: [], availability: "available", description: "", photoIds: [],
    });
    const publicViews = JSON.stringify([await t.query(api.trucks.list, {}), await t.query(api.fleet.publicList, {})]);
    expect(publicViews).not.toContain("955000320");
    expect(publicViews).toMatch(/Membre #[0-9A-Z]{4}/);

    expect(await t.mutation(internal.migrations.renamePhoneNames, {})).toEqual({ updated: 1, done: true });
    expect((await t.query(api.users.me, { token })).displayName).toMatch(/^Membre #[0-9A-Z]{4}$/);
    expect(await t.mutation(internal.migrations.renamePhoneNames, {})).toEqual({ updated: 0, done: true });
  });
});

describe("audit H2 : PIN et blocage", () => {
  it("refuses short or trivial PINs for new accounts and resets", async () => {
    const t = convexTest(schema, modules);
    const base = { role: "producer" as const, phone: "+245955000330", displayName: "Awa" };
    expect(await t.mutation(internal.auth.signup, { ...base, pin: "4821" })).toEqual({ ok: false, error: "invalid_pin" });
    expect(await t.mutation(internal.auth.signup, { ...base, pin: "123456" })).toEqual({ ok: false, error: "weak_pin" });
    expect(await t.mutation(internal.auth.signup, { ...base, pin: "582914" })).toMatchObject({ ok: true });
    await expect(t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000009", pin: "111111", displayName: "Admin" })).rejects.toThrow(/weak_pin/);
  });

  it("still lets an older 4-digit PIN log in, asks for a new one, and changes it", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { phone: "+245955000340", phoneKey: "245955000340", passwordHash: await hashPassword("4821"), role: "producer", profiles: ["producer"], displayName: "Ancien" });
    });
    const login = await t.mutation(internal.auth.login, { phone: "+245955000340", pin: "4821" });
    if (!login.ok) throw new Error(login.error);
    expect(login.pinUpgrade).toBe(true);
    const other = await t.mutation(internal.auth.login, { phone: "+245955000340", pin: "4821" });
    if (!other.ok) throw new Error(other.error);
    expect(await t.mutation(api.users.changePin, { token: login.token, currentPin: "0000", newPin: "730291" })).toEqual({ ok: false, error: "invalid_credentials" });
    expect(await t.mutation(api.users.changePin, { token: login.token, currentPin: "4821", newPin: "222222" })).toEqual({ ok: false, error: "weak_pin" });
    expect(await t.mutation(api.users.changePin, { token: login.token, currentPin: "4821", newPin: "730291" })).toEqual({ ok: true });
    // Cet appareil reste connecté, les autres sont déconnectés.
    expect(await t.query(api.auth.session, { token: login.token })).not.toBeNull();
    expect(await t.query(api.auth.session, { token: other.token })).toBeNull();
    expect(await t.mutation(internal.auth.login, { phone: "+245955000340", pin: "4821" })).toEqual({ ok: false, error: "invalid_credentials" });
    expect(await t.mutation(internal.auth.login, { phone: "+245955000340", pin: "730291" })).toMatchObject({ ok: true, pinUpgrade: false });
  });

  it("locks longer after each new series of failures, and answers the same for unknown numbers", async () => {
    const t = convexTest(schema, modules);
    await signup(t, "producer", "+245955000350");
    const fail = async () => { for (let index = 0; index < 5; index++) await t.mutation(internal.auth.login, { phone: "+245955000350", pin: "000001" }); };
    const lockMinutes = () => t.run(async (ctx) => {
      const record = (await ctx.db.query("attempts").withIndex("by_key", (q) => q.eq("key", "login:245955000350:direct")).unique())!;
      return Math.round((record.lockedUntil! - Date.now()) / 60_000);
    });
    const expireLock = () => t.run(async (ctx) => {
      const record = (await ctx.db.query("attempts").withIndex("by_key", (q) => q.eq("key", "login:245955000350:direct")).unique())!;
      await ctx.db.patch("attempts", record._id, { lockedUntil: Date.now() - 1, since: Date.now() - 20 * 60_000 });
    });
    await fail();
    expect(await lockMinutes()).toBe(15);
    await expireLock();
    await fail();
    expect(await lockMinutes()).toBe(60);
    await expireLock();
    await fail();
    expect(await lockMinutes()).toBe(240);
    await expireLock();
    await fail();
    expect(await lockMinutes()).toBe(240); // plafond
    expect(await t.mutation(internal.auth.login, { phone: "+245955999999", pin: "582914" })).toEqual({ ok: false, error: "invalid_credentials" });
  });
});

describe("audit H3 : sessions", () => {
  it("closes every session when the admin resets the PIN, and on « log out everywhere »", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Admin" });
    const admin = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
    if (!admin.ok) throw new Error(admin.error);
    const first = await signup(t, "producer", "+245955000360");
    const userId = (await t.query(api.auth.session, { token: first }))!.userId;
    await t.mutation(api.users.resetPin, { token: admin.token, userId, pin: "730291" });
    expect(await t.query(api.auth.session, { token: first })).toBeNull();

    const a = await t.mutation(internal.auth.login, { phone: "+245955000360", pin: "730291" });
    const b = await t.mutation(internal.auth.login, { phone: "+245955000360", pin: "730291" });
    if (!a.ok || !b.ok) throw new Error("login");
    await t.mutation(api.auth.logoutAll, { token: a.token });
    expect(await t.query(api.auth.session, { token: a.token })).toBeNull();
    expect(await t.query(api.auth.session, { token: b.token })).toBeNull();
  });

  it("gives the admin a 12-hour session and refuses an expired session in mutations", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Admin" });
    const admin = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
    if (!admin.ok) throw new Error(admin.error);
    const hours = await t.run(async (ctx) => Math.round(((await ctx.db.query("sessions").first())!.expiresAt - Date.now()) / 3_600_000));
    expect(hours).toBe(12);
    const token = await signup(t, "producer", "+245955000370");
    await t.run(async (ctx) => {
      for (const session of await ctx.db.query("sessions").collect()) await ctx.db.patch("sessions", session._id, { expiresAt: Date.now() - 1 });
    });
    await expect(t.mutation(api.users.updateProfile, { token, displayName: "Awa" })).rejects.toThrow(/unauthenticated/);
    await t.mutation(internal.auth.purgeExpired, {});
    expect(await t.query(api.auth.session, { token })).toBeNull();
  });
});

describe("admin", () => {
  it("bootstraps a single admin who can block an account, which logs it out", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Admin" });
    await expect(t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000002", pin: "604817", displayName: "Other" })).rejects.toThrow();
    const admin = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
    if (!admin.ok) throw new Error("admin login");
    const token = await signup(t, "transporter", "+245955000400");
    const session = await t.query(api.auth.session, { token });
    await t.mutation(api.users.setDisabled, { token: admin.token, userId: session!.userId, disabled: true });
    expect(await t.query(api.auth.session, { token })).toBeNull();
    expect(await t.mutation(internal.auth.login, { phone: "+245955000400", pin: "582914" })).toEqual({ ok: false, error: "disabled" });
    await expect(t.query(api.users.list, { token })).rejects.toThrow();
  });
});

describe("profile", () => {
  it("keeps only the fields of the account's role", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "producer", "+245955000500");
    const profile = await t.mutation(api.users.updateProfile, { token, mainZone: "gabu", workZones: ["bissau"], vehicleCategories: ["camion"] });
    expect(profile.mainZone).toBe("gabu");
    expect(profile.workZones).toEqual([]);
    expect(profile.vehicleCategories).toEqual([]);
  });
});

describe("trucks", () => {
  it("publishes a truck immediately in the catalogue, adds its type to the transporter, and lets the admin hide it", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "transporter", "+245955000600", { companyName: "Transportes Djaló" });
    await t.mutation(api.trucks.create, {
      token, name: "Mercedes Actros", category: "camion", listingMode: "transport", capacityTons: 20, zone: "gabu", location: "Gabú",
      serviceZones: ["gabu", "bafata"], goods: ["Cajou"], availability: "available", description: "Benne", photoIds: [],
    });
    const catalogue = await t.query(api.trucks.list, {});
    expect(catalogue).toHaveLength(1);
    expect(catalogue[0]).toMatchObject({ ownerName: "Transportes Djaló", category: "camion" });
    expect(catalogue[0]).not.toHaveProperty("ownerPhone");
    expect(await t.query(api.trucks.list, { category: "moto_tricycle" })).toHaveLength(0);
    expect(await t.query(api.trucks.list, { zone: "bafata" })).toHaveLength(1);
    const detail = await t.query(api.trucks.bySlug, { slug: catalogue[0].slug });
    expect(JSON.stringify(detail)).not.toContain("955000600"); // plus de téléphone public : messagerie interne
    expect((await t.query(api.users.me, { token })).vehicleCategories).toEqual(["camion"]);
  });

  it("averages ratings from producers, one per producer", async () => {
    const t = convexTest(schema, modules);
    const transporter = await signup(t, "transporter", "+245955000601");
    const truckId = await t.mutation(api.trucks.create, {
      token: transporter, name: "Canter", category: "camionnette", listingMode: "transport", capacityTons: 3, zone: "bissau", location: "Bissau",
      serviceZones: [], goods: [], availability: "available", description: "", photoIds: [],
    });
    const producer = await signup(t, "producer", "+245955000602");
    // Audit M3 : pas d'avis sans mission livrée avec ce camion.
    expect(await t.query(api.trucks.canRate, { token: producer, truckId })).toBe(false);
    await expect(t.mutation(api.trucks.rate, { token: producer, truckId, vehicleQuality: 1, professionalism: 1, reliability: 1 })).rejects.toThrow(/rating_not_allowed/);
    await t.run(async (ctx) => {
      const producerId = (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", "245955000602")).unique())!._id;
      await ctx.db.insert("missions", {
        producerId, vehicleCategory: "camionnette", pickupZone: "bissau", pickupLocation: "Bissau", dropoffZone: "gabu", dropoffLocation: "Gabú",
        productType: "rice", quantitySacks: 10, neededFrom: "2027-01-01", comment: "", status: "delivered", events: [], truckId,
      });
    });
    expect(await t.query(api.trucks.canRate, { token: producer, truckId })).toBe(true);
    await t.mutation(api.trucks.rate, { token: producer, truckId, vehicleQuality: 5, professionalism: 3, reliability: 4 });
    const summary = await t.mutation(api.trucks.rate, { token: producer, truckId, vehicleQuality: 4, professionalism: 4, reliability: 4 });
    expect(summary).toEqual({ count: 1, vehicleQuality: 4, professionalism: 4, reliability: 4, overall: 4 });
    await expect(t.mutation(api.trucks.rate, { token: transporter, truckId, vehicleQuality: 5, professionalism: 5, reliability: 5 })).rejects.toThrow();
  });
});

describe("audit M10 : empreintes des PIN", () => {
  it("re-hashes an older hash at login, with the pepper when PIN_PEPPER is set", async () => {
    const t = convexTest(schema, modules);
    await signup(t, "producer", "+245955000380");
    const stored = () => t.run(async (ctx) => (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", "245955000380")).unique())!.passwordHash);
    expect(await stored()).toMatch(/^pbkdf2\$310000\$/);
    await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", "245955000380")).unique())!;
      const salt = "00112233445566778899aabbccddeeff";
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("582914"), "PBKDF2", false, ["deriveBits"]);
      const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(salt.match(/../g)!.map((pair) => parseInt(pair, 16))), iterations: 100_000 }, key, 256);
      const hex = [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      await ctx.db.patch("users", user._id, { passwordHash: `pbkdf2$100000$${salt}$${hex}` }); // empreinte d'avant l'audit
    });
    vi.stubEnv("PIN_PEPPER", "poivre-de-test");
    try {
      expect(await t.mutation(internal.auth.login, { phone: "+245955000380", pin: "582914" })).toMatchObject({ ok: true });
      expect(await stored()).toMatch(/^pbkdf2p\$310000\$/);
      expect(await t.mutation(internal.auth.login, { phone: "+245955000380", pin: "582914" })).toMatchObject({ ok: true });
      expect(await t.mutation(internal.auth.login, { phone: "+245955000380", pin: "582915" })).toEqual({ ok: false, error: "invalid_credentials" });
    } finally {
      vi.unstubAllEnvs();
    }
    // Sans le poivre, une empreinte poivrée ne peut plus être vérifiée : il ne faut jamais perdre PIN_PEPPER.
    expect(await t.mutation(internal.auth.login, { phone: "+245955000380", pin: "582914" })).toEqual({ ok: false, error: "invalid_credentials" });
  });
});
