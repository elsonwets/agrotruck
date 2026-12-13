/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// Bilans par utilisateur : calculs à partir de vrais contrats (mission livrée, location conclue), compte à plusieurs
// profils, période, et contrôles d'accès.

const modules = import.meta.glob("./**/*.ts");
type T = ReturnType<typeof convexTest>;

async function signup(t: T, role: "producer" | "transporter" | "owner", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: "582914", displayName: `${role} ${phone.slice(-3)}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

async function admin(t: T) {
  await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Badora" });
  const result = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
  if (!result.ok) throw new Error("admin login");
  return result.token;
}

const missionInput = {
  vehicleCategory: "camion" as const, pickupZone: "gabu" as const, pickupLocation: "Pirada",
  dropoffZone: "bissau" as const, dropoffLocation: "Porto", productType: "cashew" as const, quantitySacks: 200, neededFrom: "2026-10-10",
};

async function deliveredMission(t: T, client: string, carrier: string, price: number) {
  const missionId = await t.mutation(api.missions.create, { token: client, ...missionInput });
  const offerId = await t.mutation(api.offers.send, { token: carrier, missionId, price });
  await t.mutation(api.offers.choose, { token: client, offerId });
  await t.mutation(api.missions.act, { token: carrier, missionId, action: "loaded" });
  await t.mutation(api.missions.act, { token: carrier, missionId, action: "delivered" });
  return missionId;
}

async function closedRental(t: T, owner: string, adminToken: string, request: Record<string, unknown>, agreedPrice: number) {
  const photoIds = await t.run((ctx) => Promise.all([1, 2, 3].map((index) => ctx.storage.store(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, index])], { type: "image/jpeg" })))));
  for (const storageId of photoIds) await t.action(api.uploads.register, { token: owner, storageId });
  const truckId = await t.mutation(api.trucks.create, {
    token: owner, name: "Pelle", category: "pelle", vehicleClass: "machine", listingMode: "rental", capacityTons: 0, zone: "gabu", location: "Gabú",
    serviceZones: ["gabu"], goods: [], availability: "available", description: "", photoIds, condition: "good", priceDay: 100_000,
  });
  const created = await t.mutation(internal.deals.create, { truckId, clientName: "Client", startDate: "2027-01-10", ...request } as never);
  expect(created.ok).toBe(true);
  const { items } = await t.query(api.deals.adminList, { token: adminToken });
  const deal = items.find((item) => item.truckId === truckId)!;
  for (const status of ["contacted", "contract_ready", "closed"] as const) {
    await t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: deal._id, status, agreedPrice });
  }
  return deal._id as Id<"dealRequests">;
}

describe("bilans", () => {
  it("gives each profile its own figures: spent, gross, commission, net, and the balance of a multi-profile account", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const client = await signup(t, "producer", "+245955003000");
    const carrier = await signup(t, "transporter", "+245955003001", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const owner = await signup(t, "owner", "+245955003002");
    await deliveredMission(t, client, carrier, 200_000);
    await closedRental(t, owner, adminToken, { clientPhone: "+245955003000", token: client }, 400_000);
    // Le client devient aussi propriétaire et loue un engin à quelqu'un sans compte.
    await t.mutation(api.users.addProfile, { token: client, profile: "owner" });
    await closedRental(t, client, adminToken, { clientPhone: "+245966000000" }, 300_000);

    const mineClient = await t.query(api.statements.mine, { token: client });
    expect(mineClient.user.profiles).toEqual(["producer", "owner"]);
    expect(mineClient.client).toMatchObject({ count: 2, spent: 600_000 });
    expect(mineClient.client.byKind).toMatchObject({ transport: { count: 1, amount: 200_000 }, rental: { count: 1, amount: 400_000 } });
    expect(mineClient.owner).toMatchObject({ count: 1, gross: 300_000, commission: 21_000, net: 279_000 }); // 7 % location d'engins
    expect(mineClient.balance).toBe(279_000 - 600_000);

    const mineCarrier = await t.query(api.statements.mine, { token: carrier });
    expect(mineCarrier.transporter).toMatchObject({ count: 1, gross: 200_000, commission: 20_000, net: 180_000 });
    expect(mineCarrier.client.count).toBe(0);
    expect(mineCarrier.lines.every((line) => line.role === "transporter")).toBe(true); // jamais les lignes des autres

    const mineOwner = await t.query(api.statements.mine, { token: owner });
    expect(mineOwner.owner).toMatchObject({ count: 1, gross: 400_000, commission: 28_000, net: 372_000 });
    expect(mineOwner.owner.byActivity.rental_machine.count).toBe(1);
  });

  it("filters by period and keeps ongoing and cancelled contracts apart", async () => {
    const t = convexTest(schema, modules);
    const client = await signup(t, "producer", "+245955003010");
    const carrier = await signup(t, "transporter", "+245955003011", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const missionId = await deliveredMission(t, client, carrier, 150_000);
    // Livraison antidatée au 15 mars 2026 : hors de la période de décembre.
    await t.run(async (ctx) => {
      const mission = (await ctx.db.get("missions", missionId))!;
      await ctx.db.patch("missions", missionId, { events: mission.events.map((event) => ({ ...event, at: Date.parse("2026-03-15T10:00:00Z") })) });
    });
    const ongoingId = await t.mutation(api.missions.create, { token: client, ...missionInput });
    await t.mutation(api.offers.choose, { token: client, offerId: await t.mutation(api.offers.send, { token: carrier, missionId: ongoingId, price: 90_000 }) });

    const march = await t.query(api.statements.mine, { token: client, from: "2026-03-01", to: "2026-03-31" });
    expect(march.client).toMatchObject({ count: 1, spent: 150_000 });
    const all = await t.query(api.statements.mine, { token: client });
    expect(all.client.count).toBe(1);
    expect(all.ongoing).toEqual({ count: 1, amount: 90_000 });
    await expect(t.query(api.statements.mine, { token: client, from: "15/03/2026" })).rejects.toThrow(/invalid_date/);
  });

  it("lets only the admin see other users' statements and the summary of all users", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const client = await signup(t, "producer", "+245955003020");
    const carrier = await signup(t, "transporter", "+245955003021", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    await deliveredMission(t, client, carrier, 120_000);
    const carrierId = (await t.query(api.auth.session, { token: carrier }))!.userId;

    await expect(t.query(api.statements.forUser, { token: client, userId: carrierId })).rejects.toThrow(/forbidden/);
    await expect(t.query(api.statements.adminSummary, { token: carrier })).rejects.toThrow(/forbidden/);
    await expect(t.query(api.statements.mine, { token: adminToken })).rejects.toThrow(/forbidden/);
    await expect(t.query(api.statements.mine, { token: "nope" })).rejects.toThrow(/unauthenticated/);

    expect((await t.query(api.statements.forUser, { token: adminToken, userId: carrierId })).transporter.net).toBe(108_000);
    const summary = await t.query(api.statements.adminSummary, { token: adminToken });
    expect(summary.rows.map((row) => [row.phone, row.contracts, row.spent, row.received])).toEqual(expect.arrayContaining([
      ["+245955003020", 1, 120_000, 0],
      ["+245955003021", 1, 0, 108_000],
    ]));
    expect(summary.totals).toMatchObject({ contracts: 2, spent: 120_000, commission: 12_000, received: 108_000 });
  });

  it("flags closed contracts without an agreed price", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const owner = await signup(t, "owner", "+245955003030");
    const dealId = await closedRental(t, owner, adminToken, { clientPhone: "+245966000001" }, 250_000);
    await t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: dealId, agreedPrice: null, commission: null });
    const statement = await t.query(api.statements.mine, { token: owner });
    expect(statement.owner).toMatchObject({ count: 1, gross: 0, net: 0, missing: 1 });
    expect(statement.missing).toBe(1);
  });
});

describe("données de démonstration", () => {
  it("refuses to backdate contracts outside a local database", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(internal.devSeed.backdate, { missions: [], deals: [] })).rejects.toThrow(/forbidden/);
  });
});

describe("commission des missions", () => {
  it("records 10 % when the offer is chosen, lets only the admin change it, and uses it in statements", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const client = await signup(t, "producer", "+245955003040");
    const carrier = await signup(t, "transporter", "+245955003041", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const missionId = await deliveredMission(t, client, carrier, 200_000);
    expect((await t.run((ctx) => ctx.db.get("missions", missionId)))?.commission).toBe(20_000);

    await expect(t.mutation(api.missions.adminSetPrice, { token: carrier, missionId, commission: 0 })).rejects.toThrow(/forbidden/);
    await t.mutation(api.missions.adminSetPrice, { token: adminToken, missionId, agreedPrice: 200_000, commission: 15_000 });
    expect((await t.query(api.statements.mine, { token: carrier })).transporter).toMatchObject({ gross: 200_000, commission: 15_000, net: 185_000 });
    expect((await t.query(api.statements.adminSummary, { token: adminToken })).totals.commission).toBe(15_000);
    // Le transporteur retenu voit la commission (« vous recevez ») ; le client jamais.
    expect((await t.query(api.missions.get, { token: carrier, missionId }))?.commission).toBe(15_000);
    expect((await t.query(api.missions.get, { token: client, missionId }))?.commission).toBeUndefined();

    // Prix modifié sans commission saisie : elle est recalculée à 10 %.
    await t.mutation(api.missions.adminSetPrice, { token: adminToken, missionId, agreedPrice: 300_000 });
    expect((await t.run((ctx) => ctx.db.get("missions", missionId)))).toMatchObject({ agreedPrice: 300_000, commission: 30_000 });
    await expect(t.mutation(api.missions.adminSetPrice, { token: adminToken, missionId, commission: -1 })).rejects.toThrow(/invalid_price/);
  });

  it("backfills the commission of older missions without overwriting a recorded one", async () => {
    const t = convexTest(schema, modules);
    const client = await signup(t, "producer", "+245955003050");
    const carrier = await signup(t, "transporter", "+245955003051", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const oldId = await deliveredMission(t, client, carrier, 250_000);
    const keptId = await deliveredMission(t, client, carrier, 100_000);
    const pendingId = await t.mutation(api.missions.create, { token: client, ...missionInput });
    await t.run(async (ctx) => {
      await ctx.db.patch("missions", oldId, { commission: undefined }); // mission d'avant ce champ
      await ctx.db.patch("missions", keptId, { commission: 5_000 }); // déjà modifiée par l'admin
    });
    expect(await t.mutation(internal.migrations.backfillMissionCommission, {})).toEqual({ updated: 1, done: true });
    const [old, kept, pending] = await t.run((ctx) => Promise.all([oldId, keptId, pendingId].map((id) => ctx.db.get("missions", id))));
    expect(old?.commission).toBe(25_000);
    expect(kept?.commission).toBe(5_000);
    expect(pending?.commission).toBeUndefined(); // pas de prix convenu
    expect(await t.mutation(internal.migrations.backfillMissionCommission, {})).toEqual({ updated: 0, done: true });
  });
});
