/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

// Relais serveur : secret partagé, limites par adresse IP, blocage par couple numéro + IP (audit M2).

const modules = import.meta.glob("./**/*.ts");
const SECRET = "s".repeat(48);
const gateway = (ip: string) => ({ secret: SECRET, ip });

beforeEach(() => { vi.stubEnv("AGROTRUCKS_SERVER_SECRET", SECRET); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("relais serveur", () => {
  it("refuses calls without the server secret, or when the deployment has none", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.gateway.login, { secret: "wrong".repeat(10), ip: "ip-hash-01", phone: "+245955004000", pin: "582914" })).rejects.toThrow(/forbidden/);
    await expect(t.mutation(api.gateway.login, { ...gateway("bad ip!"), phone: "+245955004000", pin: "582914" })).rejects.toThrow(/forbidden/);
    vi.stubEnv("AGROTRUCKS_SERVER_SECRET", "");
    await expect(t.mutation(api.gateway.login, { ...gateway("ip-hash-01"), phone: "+245955004000", pin: "582914" })).rejects.toThrow(/forbidden/);
  });

  it("signs up and logs in through the gateway, whatever the way the number is written", async () => {
    const t = convexTest(schema, modules);
    const created = await t.mutation(api.gateway.signup, { ...gateway("ip-hash-01"), role: "producer", phone: "00245 955 004 001", pin: "582914", displayName: "Awa" });
    expect(created.ok).toBe(true);
    expect(await t.mutation(api.gateway.login, { ...gateway("ip-hash-01"), phone: "+245955004001", pin: "582914" })).toMatchObject({ ok: true });
    expect(await t.mutation(api.gateway.login, { ...gateway("ip-hash-01"), phone: "955 004 001", pin: "582914" })).toMatchObject({ ok: true });
    expect(await t.mutation(api.gateway.signup, { ...gateway("ip-hash-02"), role: "producer", phone: "+245 955 004 001", pin: "582914", displayName: "Autre" })).toEqual({ ok: false, error: "phone_taken" });
  });

  it("does not let a stranger lock the account holder out (lock by number + IP)", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.auth.signup, { role: "producer", phone: "+245955004002", pin: "582914", displayName: "Victime" });
    for (let index = 0; index < 6; index++) await t.mutation(api.gateway.login, { ...gateway("attacker-ip"), phone: "+245955004002", pin: "000001" });
    expect(await t.mutation(api.gateway.login, { ...gateway("attacker-ip"), phone: "+245955004002", pin: "582914" })).toEqual({ ok: false, error: "locked" });
    // Le titulaire, depuis son téléphone, se connecte normalement.
    expect(await t.mutation(api.gateway.login, { ...gateway("owner-phone"), phone: "+245955004002", pin: "582914" })).toMatchObject({ ok: true });
  });

  it("locks an address that tries many numbers, and caps sign-ups and requests per address", async () => {
    const t = convexTest(schema, modules);
    for (let index = 0; index < 30; index++) await t.mutation(api.gateway.login, { ...gateway("robot-ip"), phone: `+24595500${String(index).padStart(4, "0")}`, pin: "000001" });
    await t.mutation(internal.auth.signup, { role: "producer", phone: "+245955004003", pin: "582914", displayName: "Awa" });
    expect(await t.mutation(api.gateway.login, { ...gateway("robot-ip"), phone: "+245955004003", pin: "582914" })).toEqual({ ok: false, error: "locked" });

    const results = [];
    for (let index = 0; index < 21; index++) {
      results.push(await t.mutation(api.gateway.signup, { ...gateway("signup-ip"), role: "producer", phone: `+24596600${String(index).padStart(4, "0")}`, pin: "582914", displayName: `Robot ${index}` }));
    }
    expect(results.slice(0, 20).every((result) => result.ok)).toBe(true);
    expect(results[20]).toEqual({ ok: false, error: "rate_limited" });

    const truckId = await t.run(async (ctx) => {
      const ownerId = (await ctx.db.query("users").first())!._id;
      return ctx.db.insert("trucks", {
        ownerId, slug: "x", name: "Pelle", category: "pelle", vehicleClass: "machine", listingMode: "rental", capacityTons: 0, zone: "gabu", location: "Gabú",
        serviceZones: ["gabu"], goods: [], availability: "available", description: "", photoIds: [], hidden: true, updatedAt: 0,
      });
    });
    const deals = [];
    for (let index = 0; index < 21; index++) {
      deals.push(await t.mutation(api.gateway.createDeal, { ...gateway("deal-ip-hash"), truckId, clientName: "Robot", clientPhone: `+24597700${String(index).padStart(4, "0")}`, startDate: "2027-01-10" }));
    }
    expect(deals[19]).toEqual({ ok: false, error: "not_found" }); // annonce masquée, mais l'essai compte
    expect(deals[20]).toEqual({ ok: false, error: "rate_limited" });
  });
});

describe("migration des numéros (audit B1)", () => {
  it("normalizes old keys, keeps both accounts when two numbers are the same phone, and lists them", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const ids = await t.run(async (ctx) => {
        const base = { passwordHash: "x", role: "producer" as const, displayName: "Ancien" };
        const international = await ctx.db.insert("users", { ...base, phone: "00245 955 005 001", phoneKey: "00245955005001" });
        const local = await ctx.db.insert("users", { ...base, phone: "955 005 002", phoneKey: "955005002" });
        const first = await ctx.db.insert("users", { ...base, phone: "+245 955 005 003", phoneKey: "245955005003" });
        const twin = await ctx.db.insert("users", { ...base, phone: "00245 955 005 003", phoneKey: "00245955005003" }); // même téléphone
        return { international, local, first, twin };
      });
      await t.mutation(internal.migrations.normalizePhoneKeys, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      const keys = await t.run((ctx) => Promise.all([ids.international, ids.local, ids.first, ids.twin].map(async (id) => (await ctx.db.get("users", id))!.phoneKey)));
      expect(keys).toEqual(["245955005001", "245955005002", "245955005003", "00245955005003"]); // le jumeau n'est pas touché
      const duplicates = await t.query(internal.migrations.findPhoneDuplicates, {});
      expect(duplicates).toEqual([expect.objectContaining({ key: "245955005003", accounts: expect.arrayContaining([expect.objectContaining({ userId: ids.twin })]) })]);
      // Connexion avec l'ancienne écriture comme la nouvelle.
      expect((await t.run((ctx) => ctx.db.get("users", ids.local)))?.phoneKey).toBe("245955005002");
    } finally {
      vi.useRealTimers();
    }
  });
});
