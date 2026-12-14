/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { FunctionArgs } from "convex/server";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { COMMISSION_RATES } from "../src/shared/marketplace";

// Camions et engins séparés en location et en vente : catégorie obligatoire, rubriques publiques, commission
// selon la catégorie, migration des anciennes annonces et demandes.

const modules = import.meta.glob("./**/*.ts");

type T = ReturnType<typeof convexTest>;

async function signup(t: T, role: "producer" | "transporter" | "owner", phone: string) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: "582914", displayName: `${role} ${phone.slice(-3)}` });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

async function admin(t: T) {
  await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Badora" });
  const result = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
  if (!result.ok) throw new Error("admin login");
  return result.token;
}

// Vraies images (signature JPEG) inscrites par uploads.register, comme dans l'application (audit H4).
const photos = async (t: T, token: string, count = 3) => {
  const ids = await t.run(async (ctx) => Promise.all(Array.from({ length: count }, (_, index) => ctx.storage.store(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, index])], { type: "image/jpeg" })))));
  for (const storageId of ids) await t.action(api.uploads.register, { token, storageId });
  return ids;
};

const listing = (photoIds: Id<"_storage">[]) => ({
  name: "Annonce", category: "camion" as const, listingMode: "rental" as const, capacityTons: 8, zone: "bissau" as const, location: "Bissau",
  serviceZones: ["bissau" as const, "oio" as const], goods: [], availability: "available" as const, description: "", photoIds,
  condition: "good" as const, priceDay: 50_000,
});

describe("catégorie camion / engin", () => {
  it("is required for rental and sale, and the type must belong to it", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "owner", "+245955002000");
    const base = listing(await photos(t, owner));
    await expect(t.mutation(api.trucks.create, { token: owner, ...base })).rejects.toThrow(/incomplete_class/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine" })).rejects.toThrow(/incomplete_class/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "truck", category: "pelle" })).rejects.toThrow(/incomplete_class/);
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine", category: "pelle", name: "Pelle Caterpillar 320" });
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "truck", listingMode: "sale", priceDay: undefined, salePrice: 9_000_000 });
    const mine = await t.query(api.trucks.mine, { token: owner, scope: "marketplace" });
    expect(mine.map((truck) => [truck.category, truck.vehicleClass, truck.missing])).toEqual(
      expect.arrayContaining([["pelle", "machine", []], ["camion", "truck", []]]),
    );
  });

  it("leaves transport unchanged: transport types only, no category stored", async () => {
    const t = convexTest(schema, modules);
    const transporter = await signup(t, "transporter", "+245955002001");
    const base = { ...listing([]), listingMode: "transport" as const, condition: undefined, priceDay: undefined };
    await expect(t.mutation(api.trucks.create, { token: transporter, ...base, category: "pelle" })).rejects.toThrow(/invalid_vehicle_type/);
    const id = await t.mutation(api.trucks.create, { token: transporter, ...base, vehicleClass: "machine" });
    expect((await t.run((ctx) => ctx.db.get("trucks", id)))?.vehicleClass).toBeUndefined();
  });

  it("shows each listing only in its public section, with the section's own filters", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "owner", "+245955002002");
    const base = listing(await photos(t, owner));
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "truck", name: "Camion 8 t" });
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "truck", name: "Camionnette 1 t", category: "camionnette", capacityTons: 1 });
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine", name: "Tracteur 900 h", category: "tracteur", meter: 900 });
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine", name: "Pelle 6000 h", category: "pelle", meter: 6000 });
    await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine", name: "Pelle à vendre", category: "pelle", listingMode: "sale", priceDay: undefined, salePrice: 40_000_000 });
    const names = async (args: FunctionArgs<typeof api.trucks.list>) => (await t.query(api.trucks.list, args)).map((truck) => truck.name).sort();

    expect(await names({ listingMode: "rental", vehicleClass: "truck" })).toEqual(["Camion 8 t", "Camionnette 1 t"]);
    expect(await names({ listingMode: "rental", vehicleClass: "machine" })).toEqual(["Pelle 6000 h", "Tracteur 900 h"]);
    expect(await names({ listingMode: "sale", vehicleClass: "machine" })).toEqual(["Pelle à vendre"]);
    expect(await names({ listingMode: "sale", vehicleClass: "truck" })).toEqual([]);
    expect(await names({ listingMode: "rental", vehicleClass: "truck", minCapacity: 5 })).toEqual(["Camion 8 t"]);
    expect(await names({ listingMode: "rental", vehicleClass: "machine", maxHours: 1000 })).toEqual(["Tracteur 900 h"]);
    expect(await names({ listingMode: "rental", vehicleClass: "machine", category: "pelle" })).toEqual(["Pelle 6000 h"]);
    const [card] = await t.query(api.trucks.list, { listingMode: "rental", vehicleClass: "machine", category: "tracteur" });
    expect(card).toMatchObject({ vehicleClass: "machine", meter: 900 });
  });
});

describe("commission selon la catégorie", () => {
  const original = { ...COMMISSION_RATES };
  afterEach(() => { Object.assign(COMMISSION_RATES, original); });

  it("computes the commission of a request with the machinery or truck rate of its listing", async () => {
    // Taux distincts pour le test (la grille actuelle a le même taux pour la location de camions et d'engins).
    Object.assign(COMMISSION_RATES, { rental_truck: 0.07, rental_machine: 0.05 });
    const t = convexTest(schema, modules);
    const owner = await signup(t, "owner", "+245955002003");
    const base = { ...listing(await photos(t, owner)), negotiable: true };
    const machineId = await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "machine", category: "chargeuse", name: "Chargeuse" });
    const truckId = await t.mutation(api.trucks.create, { token: owner, ...base, photoIds: await photos(t, owner), vehicleClass: "truck", name: "Camion" });
    const ask = { clientName: "Awa", startDate: "2027-02-01", endDate: "2027-02-02", offerMin: 40_000, offerMax: 50_000 };
    await t.mutation(internal.deals.create, { ...ask, truckId: machineId, clientPhone: "+245 966 000 001" });
    await t.mutation(internal.deals.create, { ...ask, truckId, clientPhone: "+245 966 000 002" });

    const requests = await t.query(api.deals.ownerSummary, { token: owner });
    expect(requests.map((request) => request.truckClass).sort()).toEqual(["machine", "truck"]);
    for (const request of requests) await t.mutation(api.deals.answerOffer, { token: owner, requestId: request._id, accept: true });

    const adminToken = await admin(t);
    const { items } = await t.query(api.deals.adminList, { token: adminToken });
    const byClass = Object.fromEntries(items.map((item) => [item.truckClass, item]));
    // 2 jours × 50 000 FCFA = 100 000 FCFA : 5 % pour l'engin, 7 % pour le camion.
    expect(byClass.machine).toMatchObject({ agreedPrice: 100_000, commission: 5_000 });
    expect(byClass.truck).toMatchObject({ agreedPrice: 100_000, commission: 7_000 });
    expect((await t.query(api.deals.adminList, { token: adminToken, vehicleClass: "machine" })).items).toHaveLength(1);
  });
});

describe("migration camions / engins", () => {
  it("gives old listings and requests a category deduced from the type, truck when in doubt, without losing data", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const owner = await signup(t, "owner", "+245955002004");
      const session = await t.query(api.auth.session, { token: owner });
      const ids = await t.run(async (ctx) => {
        const base = {
          ownerId: session!.userId, capacityTons: 5, zone: "gabu" as const, location: "Gabú", serviceZones: [], goods: [], availability: "available" as const,
          description: "", photoIds: [], hidden: false, updatedAt: 0, plate: "GB-1",
        };
        const tractor = await ctx.db.insert("trucks", { ...base, slug: "t", name: "Tracteur", category: "tracteur", listingMode: "rental" });
        const truck = await ctx.db.insert("trucks", { ...base, slug: "c", name: "Camion", category: "camion", listingMode: "sale" });
        const transport = await ctx.db.insert("trucks", { ...base, slug: "x", name: "Transport", category: "tracteur", listingMode: "transport" });
        const already = await ctx.db.insert("trucks", { ...base, slug: "a", name: "Déjà classé", category: "camion", listingMode: "rental", vehicleClass: "truck" });
        const deal = {
          ownerId: session!.userId, kind: "rental" as const, clientName: "Awa", clientPhone: "+1", clientPhoneKey: "1", message: "", status: "new" as const,
          history: [], notes: "", updatedAt: 0,
        };
        const tractorDeal = await ctx.db.insert("dealRequests", { ...deal, truckId: tractor, truckName: "Tracteur", truckCategory: "tracteur" });
        // Demande dont l'annonce a disparu : catégorie déduite du type copié dans la demande.
        await ctx.db.delete("trucks", already);
        const orphanDeal = await ctx.db.insert("dealRequests", { ...deal, truckId: already, truckName: "Pelle", truckCategory: "pelle" });
        return { tractor, truck, transport, tractorDeal, orphanDeal };
      });

      await t.mutation(internal.migrations.backfillVehicleClass, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      const after = await t.run(async (ctx) => ({
        tractor: await ctx.db.get("trucks", ids.tractor),
        truck: await ctx.db.get("trucks", ids.truck),
        transport: await ctx.db.get("trucks", ids.transport),
        tractorDeal: await ctx.db.get("dealRequests", ids.tractorDeal),
        orphanDeal: await ctx.db.get("dealRequests", ids.orphanDeal),
        trucks: await ctx.db.query("trucks").collect(),
      }));
      expect(after.tractor?.vehicleClass).toBe("machine");
      expect(after.truck?.vehicleClass).toBe("truck");
      expect(after.transport?.vehicleClass).toBeUndefined(); // le transport ne change pas
      expect(after.tractorDeal?.truckClass).toBe("machine");
      expect(after.orphanDeal?.truckClass).toBe("machine");
      expect(after.trucks).toHaveLength(3); // aucune annonce perdue
      expect(after.tractor).toMatchObject({ name: "Tracteur", plate: "GB-1", capacityTons: 5 }); // rien d'autre ne change

      // Relancée : plus rien à faire.
      expect(await t.mutation(internal.migrations.backfillVehicleClass, {})).toEqual({ table: "trucks", updated: 0, done: true });
    } finally {
      vi.useRealTimers();
    }
  });
});
