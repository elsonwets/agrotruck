/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

type T = ReturnType<typeof convexTest>;

async function signup(t: T, role: "producer" | "transporter" | "owner", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: "582914", displayName: `${role} ${phone.slice(-3)}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

// Vraies images (signature JPEG) inscrites par uploads.register, comme dans l'application (audit H4).
const photos = async (t: T, count: number, token: string) => {
  const ids = await t.run(async (ctx) => Promise.all(Array.from({ length: count }, (_, index) => ctx.storage.store(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, index])], { type: "image/jpeg" })))));
  for (const storageId of ids) await t.action(api.uploads.register, { token, storageId });
  return ids;
};

const listing = (photoIds: Id<"_storage">[], listingMode: "transport" | "rental" = "rental") => ({
  name: "Toyota Hilux", category: "camionnette" as const, listingMode, capacityTons: 1, zone: "bissau" as const, location: "Bissau",
  serviceZones: ["bissau" as const], goods: [], availability: "available" as const, description: "", photoIds,
  ...(listingMode === "rental" ? { vehicleClass: "truck" as const, condition: "good" as const, priceDay: 25_000 } : {}),
});

const missionInput = {
  vehicleCategory: "camionnette" as const, pickupZone: "bissau" as const, pickupLocation: "Bandim",
  dropoffZone: "bissau" as const, dropoffLocation: "Porto", productType: "rice" as const, quantityKg: 500, neededFrom: "2027-01-10",
};

describe("profils", () => {
  it("signs up an owner who manages rental listings only", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "owner", "+245955000900", { ownerZones: ["bissau", "biombo"] });
    expect(await t.query(api.auth.session, { token: owner })).toMatchObject({ role: "owner", profiles: ["owner"] });
    expect((await t.query(api.users.me, { token: owner })).ownerZones).toEqual(["bissau", "biombo"]);
    await t.mutation(api.trucks.create, { token: owner, ...listing(await photos(t, 3, owner)) });
    await expect(t.mutation(api.trucks.create, { token: owner, ...listing([], "transport") })).rejects.toThrow(/forbidden/);
    expect(await t.query(api.trucks.mine, { token: owner, scope: "marketplace" })).toHaveLength(1);
    await expect(t.query(api.trucks.mine, { token: owner })).rejects.toThrow(/forbidden/);
    await expect(t.query(api.missions.available, { token: owner })).rejects.toThrow(/forbidden/);
    await expect(t.mutation(api.missions.create, { token: owner, ...missionInput })).rejects.toThrow(/forbidden/);
    expect(await t.query(api.deals.ownerSummary, { token: owner })).toEqual([]);
  });

  it("adds an activity to an account: a transporter becomes owner and client too", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "transporter", "+245955000901", { vehicleCategories: ["camionnette"], workZones: ["bissau"] });
    const ids = await photos(t, 3, token);
    await expect(t.mutation(api.trucks.create, { token, ...listing(ids) })).rejects.toThrow(/forbidden/);
    await expect(t.query(api.deals.mine, { token })).rejects.toThrow(/forbidden/);

    const me = await t.mutation(api.users.addProfile, { token, profile: "owner", ownerZones: ["gabu"] });
    expect(me.profiles).toEqual(["transporter", "owner"]);
    await t.mutation(api.trucks.create, { token, ...listing(ids) });
    await t.mutation(api.trucks.create, { token, ...listing([], "transport") });
    expect(await t.query(api.trucks.mine, { token })).toHaveLength(1);
    expect(await t.query(api.trucks.mine, { token, scope: "marketplace" })).toHaveLength(1);

    await t.mutation(api.users.addProfile, { token, profile: "producer", mainZone: "bissau" });
    expect((await t.query(api.auth.session, { token }))?.profiles).toEqual(["transporter", "owner", "producer"]);
    // Client et transporteur sur le même compte, mais jamais d'offre sur sa propre mission.
    const missionId = await t.mutation(api.missions.create, { token, ...missionInput });
    expect(await t.query(api.missions.mine, { token })).toHaveLength(1);
    await expect(t.mutation(api.offers.send, { token, missionId, price: 50_000 })).rejects.toThrow(/not_offered/);
    expect(await t.query(api.missions.available, { token })).toEqual([]); // pas ses propres missions
  });

  it("keeps the rental listing's mode tied to the owner profile on update", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "transporter", "+245955000902");
    const truckId = await t.mutation(api.trucks.create, { token, ...listing([], "transport") });
    await expect(t.mutation(api.trucks.update, { token, truckId, ...listing(await photos(t, 3, token)) })).rejects.toThrow(/forbidden/);
  });

  it("shows a client their rental requests, also those sent before logging in and claimed with their link, without the owner", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "owner", "+245955000903", { companyName: "Locações Secretas" });
    const truckId = await t.mutation(api.trucks.create, { token: owner, ...listing(await photos(t, 3, owner)) });
    const sent = await t.mutation(internal.deals.create, { truckId, clientName: "Awa", clientPhone: "+245 955 000 904", startDate: "2027-02-01" });
    const client = await signup(t, "producer", "+245955000904");
    // Le numéro seul ne suffit pas (il n'est pas vérifié) : la demande est rattachée avec son lien secret.
    expect(await t.query(api.deals.mine, { token: client })).toHaveLength(0);
    if (!sent.ok || !sent.guestToken) throw new Error("no guest token");
    await t.mutation(api.deals.claim, { token: client, guestToken: sent.guestToken });
    const requests = await t.query(api.deals.mine, { token: client });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ status: "new", kind: "rental", truckName: "Toyota Hilux", startDate: "2027-02-01" });
    expect(JSON.stringify(requests)).not.toContain("Secretas");
    expect(JSON.stringify(requests)).not.toContain("955000903");
  });
});

describe("migration des anciens comptes", () => {
  it("gives existing accounts their profiles, with owner for transporters that have rental or sale listings", async () => {
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const base = { passwordHash: "x", displayName: "Ancien" };
      const producer = await ctx.db.insert("users", { ...base, phone: "+1", phoneKey: "1", role: "producer" });
      const transporter = await ctx.db.insert("users", { ...base, phone: "+2", phoneKey: "2", role: "transporter" });
      const seller = await ctx.db.insert("users", { ...base, phone: "+3", phoneKey: "3", role: "transporter" });
      const admin = await ctx.db.insert("users", { ...base, phone: "+4", phoneKey: "4", role: "admin" });
      const truck = {
        slug: "s", name: "Camion", category: "camion" as const, capacityTons: 5, zone: "gabu" as const, location: "Gabú", serviceZones: [],
        goods: [], availability: "available" as const, description: "", photoIds: [], hidden: false, updatedAt: 0,
      };
      await ctx.db.insert("trucks", { ...truck, ownerId: transporter, listingMode: "transport" });
      await ctx.db.insert("trucks", { ...truck, ownerId: seller, listingMode: "transport" });
      await ctx.db.insert("trucks", { ...truck, ownerId: seller, listingMode: "sale", slug: "s2" });
      return { producer, transporter, seller, admin };
    });
    expect(await t.mutation(internal.migrations.backfillProfiles, {})).toEqual({ updated: 3, done: true });
    const users = await t.run((ctx) => Promise.all([ids.producer, ids.transporter, ids.seller, ids.admin].map((id) => ctx.db.get("users", id))));
    expect(users.map((user) => user?.profiles)).toEqual([["producer"], ["transporter"], ["transporter", "owner"], undefined]);
    expect(await t.run((ctx) => ctx.db.query("trucks").collect())).toHaveLength(3); // aucune annonce perdue
    expect(await t.mutation(internal.migrations.backfillProfiles, {})).toEqual({ updated: 0, done: true });
  });

  it("writes the profiles of an older account at login", async () => {
    const t = convexTest(schema, modules);
    const token = await signup(t, "transporter", "+245955000905");
    await t.run(async (ctx) => {
      const user = await ctx.db.query("users").first();
      await ctx.db.patch("users", user!._id, { profiles: undefined });
      await ctx.db.insert("trucks", {
        ownerId: user!._id, slug: "v", name: "Tracteur", category: "tracteur", listingMode: "rental", capacityTons: 3, zone: "gabu", location: "Gabú",
        serviceZones: [], goods: [], availability: "available", description: "", photoIds: [], hidden: false, updatedAt: 0,
      });
    });
    expect((await t.query(api.auth.session, { token }))?.profiles).toEqual(["transporter"]);
    const login = await t.mutation(internal.auth.login, { phone: "+245955000905", pin: "582914" });
    expect(login).toMatchObject({ ok: true, profiles: ["transporter", "owner"] });
  });
});
