import { describe, expect, it } from "vitest";
import { commissionTotals, dealLines, inPeriod, missionLines, presetOf, presetPeriod, sortLines, summarize, type DealLike, type MissionLike } from "./statement";

const at = (iso: string) => Date.parse(`${iso}T12:00:00Z`);

const mission = (overrides: Partial<MissionLike>): MissionLike => ({
  _id: "m1", _creationTime: at("2026-10-01"), producerId: "client", transporterId: "carrier", status: "delivered",
  events: [{ type: "created", at: at("2026-10-01") }, { type: "assigned", at: at("2026-10-02") }, { type: "delivered", at: at("2026-10-05") }],
  agreedPrice: 200_000, pickupZone: "gabu", dropoffZone: "bissau", ...overrides,
});

const deal = (overrides: Partial<DealLike>): DealLike => ({
  _id: "d1", _creationTime: at("2026-11-01"), ownerId: "owner", kind: "rental", status: "closed",
  history: [{ status: "new", at: at("2026-11-01") }, { status: "contacted", at: at("2026-11-02") }, { status: "closed", at: at("2026-11-10") }],
  truckName: "Pelle", truckCategory: "pelle", truckClass: "machine", agreedPrice: 500_000, ...overrides,
});

describe("periods", () => {
  it("includes both ends of a period, in Guinea-Bissau time (UTC)", () => {
    expect(inPeriod(Date.parse("2026-12-01T00:00:00Z"), { from: "2026-12-01", to: "2026-12-31" })).toBe(true);
    expect(inPeriod(Date.parse("2026-12-31T23:59:59Z"), { from: "2026-12-01", to: "2026-12-31" })).toBe(true);
    expect(inPeriod(Date.parse("2027-01-01T00:00:00Z"), { from: "2026-12-01", to: "2026-12-31" })).toBe(false);
    expect(inPeriod(Date.parse("2026-11-30T23:59:59Z"), { from: "2026-12-01" })).toBe(false);
    expect(inPeriod(0, {})).toBe(true);
  });

  it("offers this month, last month, this year and everything", () => {
    const now = Date.parse("2026-01-15T10:00:00Z");
    expect(presetPeriod("thisMonth", now)).toEqual({ from: "2026-01-01", to: "2026-01-31" });
    expect(presetPeriod("lastMonth", now)).toEqual({ from: "2025-12-01", to: "2025-12-31" }); // change d'année
    expect(presetPeriod("thisYear", now)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(presetPeriod("all", now)).toEqual({});
    expect(presetOf({ from: "2026-01-01", to: "2026-12-31" }, now)).toBe("thisYear");
    expect(presetOf({ from: "2026-01-03" }, now)).toBeNull();
  });
});

describe("contracts", () => {
  it("turns a delivered mission into what the client paid and what the transporter received net of 10 %", () => {
    const [client, carrier] = missionLines(mission({}));
    expect(client).toMatchObject({ userId: "client", role: "client", state: "done", amount: 200_000, commission: null, at: at("2026-10-05"), label: "Gabú → Bissau (SAB)" });
    expect(carrier).toMatchObject({ userId: "carrier", role: "transporter", amount: 200_000, commission: 20_000, net: 180_000 });
  });

  it("ignores missions without a contract and dates ongoing and cancelled ones", () => {
    expect(missionLines(mission({ status: "pending", transporterId: undefined }))).toEqual([]);
    expect(missionLines(mission({ status: "cancelled", transporterId: undefined }))).toEqual([]);
    expect(missionLines(mission({ status: "loaded" }))[0]).toMatchObject({ state: "ongoing", at: at("2026-10-02") });
    const cancelled = mission({ status: "cancelled", events: [{ type: "assigned", at: at("2026-10-02") }, { type: "cancelled", at: at("2026-10-03") }] });
    expect(missionLines(cancelled)[0]).toMatchObject({ state: "cancelled", at: at("2026-10-03") });
  });

  it("uses the commission recorded by the admin for a deal, otherwise the grid of its category", () => {
    expect(dealLines(deal({}), "client")[1]).toMatchObject({ role: "owner", commission: 35_000, net: 465_000, vehicleClass: "machine", at: at("2026-11-10") });
    expect(dealLines(deal({ commission: 30_000 }), "client")[1]).toMatchObject({ commission: 30_000, net: 470_000 });
    expect(dealLines(deal({ kind: "sale", truckClass: "truck", truckCategory: "camion", agreedPrice: 10_000_000 }), null)).toEqual([
      expect.objectContaining({ role: "owner", commission: 200_000, net: 9_800_000 }), // pas de compte client : seulement le propriétaire
    ]);
  });

  it("does not count requests that never became a contract", () => {
    expect(dealLines(deal({ status: "new", history: [{ status: "new", at: 1 }] }), "client")).toEqual([]);
    expect(dealLines(deal({ status: "cancelled", history: [{ status: "new", at: 1 }, { status: "cancelled", at: 2 }] }), "client")).toEqual([]);
    expect(dealLines(deal({ status: "cancelled", history: [{ status: "new", at: 1 }, { status: "contacted", at: 2 }, { status: "cancelled", at: 3 }] }), "client")[0]).toMatchObject({ state: "cancelled" });
    expect(dealLines(deal({ status: "contract_ready" }), "client")[0]).toMatchObject({ state: "ongoing" });
  });
});

describe("summarize", () => {
  // Un compte à trois profils : il fait transporter (client), transporte (transporteur) et loue une pelle (propriétaire).
  const lines = [
    ...missionLines(mission({ _id: "a", producerId: "me", transporterId: "other", agreedPrice: 100_000 })),
    ...missionLines(mission({ _id: "b", producerId: "other", transporterId: "me", agreedPrice: 300_000 })),
    ...missionLines(mission({ _id: "c", producerId: "me", transporterId: "other", status: "assigned", agreedPrice: 50_000 })),
    ...dealLines(deal({ _id: "d", ownerId: "me" }), "other"),
    ...dealLines(deal({ _id: "e", ownerId: "other", kind: "sale", truckClass: "truck", truckCategory: "camion", agreedPrice: undefined }), "me"),
    ...missionLines(mission({ _id: "f", producerId: "me", transporterId: "other", events: [{ type: "delivered", at: at("2025-06-01") }] })),
  ].filter((line) => line.userId === "me");

  it("adds up spending, net receipts and the balance of an account with several profiles", () => {
    const statement = summarize(lines, { from: "2026-01-01", to: "2026-12-31" });
    expect(statement.client).toMatchObject({ count: 2, spent: 100_000, missing: 1 });
    expect(statement.client.byKind.transport).toEqual({ count: 1, amount: 100_000 });
    expect(statement.client.byKind.sale).toEqual({ count: 1, amount: 0 }); // achat sans prix convenu, signalé
    expect(statement.transporter).toMatchObject({ count: 1, gross: 300_000, commission: 30_000, net: 270_000 });
    expect(statement.owner).toMatchObject({ count: 1, gross: 500_000, commission: 35_000, net: 465_000 });
    expect(statement.owner.byActivity.rental_machine.count).toBe(1);
    expect(statement.received).toBe(270_000 + 465_000);
    expect(statement.balance).toBe(270_000 + 465_000 - 100_000);
    expect(statement.ongoing).toEqual({ count: 1, amount: 50_000 });
    expect(statement.missing).toBe(1);
    expect(statement.lines).toHaveLength(5); // la mission de 2025 est hors période
  });

  it("only counts the chosen period", () => {
    expect(summarize(lines, { from: "2025-01-01", to: "2025-12-31" }).client).toMatchObject({ count: 1, spent: 200_000 });
    expect(summarize(lines, {}).lines).toHaveLength(6);
  });

  it("sorts the detail by date or amount", () => {
    const sorted = sortLines(summarize(lines, {}).lines, "amount", "desc");
    expect(sorted.map((line) => line.amount)).toEqual([500_000, 300_000, 200_000, 100_000, 50_000, null]);
    expect(sortLines(lines, "date", "asc")[0]!.id).toBe("f");
  });
});

describe("recorded commission", () => {
  it("uses the transport commission recorded on the mission, 10 % otherwise", () => {
    expect(missionLines(mission({ commission: 15_000 }))[1]).toMatchObject({ commission: 15_000, net: 185_000 });
    expect(missionLines(mission({}))[1]).toMatchObject({ commission: 20_000, net: 180_000 });
  });

  it("sums the admin dashboard commissions of the month at the contracts' conclusion date", () => {
    const lines = [
      // Créée en octobre, livrée en décembre : comptée en décembre.
      ...missionLines(mission({ _id: "a", _creationTime: at("2026-10-01"), commission: 25_000, events: [{ type: "assigned", at: at("2026-10-02") }, { type: "delivered", at: at("2026-12-03") }] })),
      ...missionLines(mission({ _id: "b", status: "loaded", agreedPrice: 100_000, events: [{ type: "assigned", at: at("2026-12-05") }] })),
      ...dealLines(deal({ _id: "c", commission: 30_000, history: [{ status: "new", at: at("2026-11-20") }, { status: "contacted", at: at("2026-11-21") }, { status: "closed", at: at("2026-12-08") }] }), "client"),
      ...dealLines(deal({ _id: "d", status: "closed" }), null), // conclue en novembre
    ];
    expect(commissionTotals(lines, "2026-12")).toEqual({ concluded: 25_000 + 30_000, estimated: 10_000 });
    expect(commissionTotals(lines, "2026-11")).toEqual({ concluded: 35_000, estimated: 0 });
    expect(commissionTotals(lines, "2026-10")).toEqual({ concluded: 0, estimated: 0 });
  });
});
