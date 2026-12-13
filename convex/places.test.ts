/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

// Audit M4 : avant l'attribution, les transporteurs ne reçoivent que la ville ou localité de départ et d'arrivée,
// jamais le lieu précis (adresse, GPS). Le client, l'admin et le transporteur retenu le reçoivent.

const modules = import.meta.glob("./**/*.ts");
type T = ReturnType<typeof convexTest>;

async function signup(t: T, role: "producer" | "transporter", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: "582914", displayName: role === "producer" ? "Cliente Awa" : `Transporteur ${phone.slice(-1)}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

const EXACT_PICKUP = "Magasin Baldé, rue 4 (GPS 12.17345, -14.65512)";
const EXACT_DROPOFF = "Entrepôt 7, port de Bissau";
const mission = {
  vehicleCategory: "camion" as const, pickupZone: "bafata" as const, pickupTown: "Contuboel", pickupLocation: EXACT_PICKUP,
  dropoffZone: "bissau" as const, dropoffTown: "Bissau", dropoffLocation: EXACT_DROPOFF, productType: "cashew" as const, quantitySacks: 100, neededFrom: "2027-01-10",
};
const leaks = (value: unknown) => /Magasin|GPS|12\.17345|Entrepôt 7/.test(JSON.stringify(value));

describe("audit M4 : lieu exact des missions", () => {
  it("gives only the towns to transporters before attribution, and the exact place to the chosen one after", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Admin" });
    const admin = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
    if (!admin.ok) throw new Error(admin.error);
    const client = await signup(t, "producer", "+245955006000");
    const winner = await signup(t, "transporter", "+245955006001", { vehicleCategories: ["camion"], workZones: ["bafata"] });
    const loser = await signup(t, "transporter", "+245955006002", { vehicleCategories: ["camion"], workZones: ["bafata"] });
    const missionId = await t.mutation(api.missions.create, { token: client, ...mission });

    // Avant l'attribution : liste et fiche des transporteurs de la région.
    const [listed] = await t.query(api.missions.available, { token: loser });
    expect(listed).toMatchObject({ pickupLocation: "Contuboel", dropoffLocation: "Bissau", pickupTown: "Contuboel", locationHidden: true });
    expect(listed.approxKm).toBeGreaterThan(50);
    expect(leaks(listed)).toBe(false);
    expect(leaks(await t.query(api.missions.get, { token: winner, missionId }))).toBe(false);

    // Offres et question sur une offre : le fil porte les villes, pas le lieu précis.
    const offerId = await t.mutation(api.offers.send, { token: winner, missionId, price: 200_000 });
    const loserOffer = await t.mutation(api.offers.send, { token: loser, missionId, price: 190_000 });
    await t.mutation(api.messages.send, { token: loser, target: { offerId: loserOffer }, body: "Combien de sacs exactement ?" });
    const inbox = await t.query(api.messages.inbox, { token: loser, space: "transporter" });
    expect(inbox[0]?.title).toBe("Contuboel → Bissau");
    expect(leaks(inbox)).toBe(false);

    // Le client et l'admin voient le lieu précis.
    expect(await t.query(api.missions.get, { token: client, missionId })).toMatchObject({ pickupLocation: EXACT_PICKUP, dropoffLocation: EXACT_DROPOFF, locationHidden: false });
    expect((await t.query(api.missions.adminList, { token: admin.token }))[0]).toMatchObject({ pickupLocation: EXACT_PICKUP });

    // Attribution : le retenu reçoit le lieu précis ; le non-retenu jamais.
    await t.mutation(api.offers.choose, { token: client, offerId });
    expect(await t.query(api.missions.get, { token: winner, missionId })).toMatchObject({ pickupLocation: EXACT_PICKUP, dropoffLocation: EXACT_DROPOFF, locationHidden: false });
    expect((await t.query(api.missions.assigned, { token: winner }))[0]).toMatchObject({ pickupLocation: EXACT_PICKUP });
    const seenByLoser = await t.query(api.missions.get, { token: loser, missionId });
    expect(seenByLoser?.locationHidden).toBe(true);
    expect(leaks(seenByLoser)).toBe(false);
    expect(leaks(await t.query(api.messages.inbox, { token: loser, space: "transporter" }))).toBe(false);
  });

  it("never publishes coordinates as a town, and backfills old missions and thread titles with the region", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, modules);
      const client = await signup(t, "producer", "+245955006010");
      const carrier = await signup(t, "transporter", "+245955006011", { vehicleCategories: ["camion"], workZones: ["bafata"] });
      await t.mutation(api.missions.create, { token: client, ...mission, pickupTown: "GPS 12.17345, -14.65512" });
      expect((await t.query(api.missions.available, { token: carrier }))[0]).toMatchObject({ pickupLocation: "Bafatá", pickupTown: "Bafatá" });

      // Mission publiée avant le champ « ville » (lieu libre avec GPS) et fil titré avec ce lieu.
      const oldId = await t.run(async (ctx) => {
        const producerId = (await ctx.db.query("users").first())!._id;
        const id = await ctx.db.insert("missions", {
          producerId, vehicleCategory: "camion", pickupZone: "bafata", pickupLocation: EXACT_PICKUP, dropoffZone: "bissau", dropoffLocation: EXACT_DROPOFF,
          productType: "rice", quantityKg: 500, neededFrom: "2027-01-10", comment: "", status: "pending", events: [{ type: "created", at: 0 }],
        });
        await ctx.db.insert("threads", { kind: "mission", missionId: id, title: `${EXACT_PICKUP} → ${EXACT_DROPOFF}`, lastMessageAt: 0, lastPreview: "", adminUnread: 0 });
        return id;
      });
      expect(leaks(await t.query(api.missions.get, { token: carrier, missionId: oldId }))).toBe(false); // déjà filtré avant la migration
      await t.mutation(internal.migrations.backfillMissionTowns, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      const old = await t.run((ctx) => ctx.db.get("missions", oldId));
      expect(old).toMatchObject({ pickupTown: "Bafatá", dropoffTown: "Bissau (SAB)", pickupLocation: EXACT_PICKUP });
      const thread = await t.run((ctx) => ctx.db.query("threads").withIndex("by_missionId_and_kind", (q) => q.eq("missionId", oldId).eq("kind", "mission")).first());
      expect(thread?.title).toBe("Bafatá → Bissau (SAB)");
    } finally {
      vi.useRealTimers();
    }
  });
});
