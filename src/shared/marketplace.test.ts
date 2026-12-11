import { describe, expect, it } from "vitest";
import { canMoveDeal, commissionActivity, commissionAmount, commissionTotals, dealInputError, meterUnit, missingForMarketplace, nextDealStatuses, ownerPayout, ratePercent, rentalDays } from "./marketplace";

describe("missingForMarketplace", () => {
  const complete = { listingMode: "rental" as const, photoIds: [1, 2, 3], serviceZones: ["gabu"], condition: "good" as const, priceDay: 30_000 };

  it("asks nothing of a transport listing", () => {
    expect(missingForMarketplace({ listingMode: "transport", photoIds: [], serviceZones: [] })).toEqual([]);
  });

  it("lists what a rental or sale listing still needs", () => {
    expect(missingForMarketplace(complete)).toEqual([]);
    expect(missingForMarketplace({ ...complete, photoIds: [1, 2] })).toEqual(["photos"]);
    expect(missingForMarketplace({ ...complete, listingMode: "sale" })).toEqual(["price"]);
    expect(missingForMarketplace({ listingMode: "sale", photoIds: [], serviceZones: [] })).toEqual(["photos", "condition", "regions", "price"]);
  });
});

describe("deal statuses", () => {
  it("follows new → contacted → contract ready → closed, cancellable until closed", () => {
    expect(nextDealStatuses("new")).toEqual(["contacted", "cancelled"]);
    expect(canMoveDeal("new", "closed")).toBe(false);
    expect(canMoveDeal("contract_ready", "closed")).toBe(true);
    expect(canMoveDeal("contract_ready", "contacted")).toBe(true);
    expect(canMoveDeal("closed", "cancelled")).toBe(false);
    expect(canMoveDeal("cancelled", "new")).toBe(true);
  });
});

describe("deal request input", () => {
  const rental = { kind: "rental" as const, clientName: "Awa", clientPhone: "+245 955 000 000", startDate: "2027-01-10", endDate: "2027-01-12" };

  it("checks the name, the phone and the rental dates", () => {
    expect(dealInputError(rental)).toBeNull();
    expect(dealInputError({ ...rental, clientName: " " })).toBe("invalid_name");
    expect(dealInputError({ ...rental, clientPhone: "abc" })).toBe("invalid_phone");
    expect(dealInputError({ ...rental, startDate: undefined })).toBe("invalid_date");
    expect(dealInputError({ ...rental, endDate: "2027-01-01" })).toBe("invalid_date");
    expect(dealInputError({ kind: "sale", clientName: "Awa", clientPhone: "955000000" })).toBeNull();
  });

  it("counts rental days, both ends included", () => {
    expect(rentalDays("2027-01-10", "2027-01-12")).toBe(3);
    expect(rentalDays("2027-01-10")).toBe(1);
    expect(rentalDays(undefined, "2027-01-12")).toBeNull();
  });

  it("uses engine hours for tractors", () => {
    expect(meterUnit("tracteur")).toBe("hours");
    expect(meterUnit("camion")).toBe("km");
  });
});

describe("commissions", () => {
  it("applies the AgroTrucks grid: 10 % transport, 7 % rental, 2 % sale", () => {
    expect(commissionAmount("transport", 200_000)).toBe(20_000);
    expect(commissionAmount(commissionActivity("rental", "camion"), 425_000)).toBe(29_750);
    expect(commissionAmount(commissionActivity("rental", "tracteur"), 180_000)).toBe(12_600);
    expect(commissionAmount(commissionActivity("sale", "camion"), 15_000_000)).toBe(300_000);
    expect(commissionAmount(commissionActivity("sale", "tracteur"), 12_000_000)).toBe(240_000);
    expect(commissionAmount("transport", 0)).toBeNull();
    expect(commissionAmount("sale_truck", undefined)).toBeNull();
    expect(commissionAmount("transport", 123_455)).toBe(12_346); // arrondi au franc
  });

  it("tells trucks from machines with the existing categories", () => {
    expect(commissionActivity("rental", "tracteur")).toBe("rental_machine");
    expect(commissionActivity("sale", "semi_remorque")).toBe("sale_truck");
    expect(commissionActivity("rental", "moto_tricycle")).toBe("rental_truck");
    expect(commissionActivity("transport", "tracteur")).toBe("transport");
    expect(ratePercent("transport")).toBe(10);
    expect(ratePercent("sale_machine")).toBe(2);
  });

  it("sums estimated and concluded commissions for the admin dashboard", () => {
    const at = Date.parse("2026-12-05T10:00:00Z");
    const totals = commissionTotals(
      [
        { status: "delivered", agreedPrice: 200_000, createdAt: at },
        { status: "loaded", agreedPrice: 100_000, createdAt: at },
        { status: "pending", agreedPrice: null, createdAt: at },
        { status: "delivered", agreedPrice: 500_000, createdAt: Date.parse("2026-11-05T10:00:00Z") },
      ],
      [
        { status: "closed", kind: "sale", truckCategory: "camion", agreedPrice: 15_000_000, createdAt: at },
        { status: "contract_ready", kind: "rental", truckCategory: "tracteur", agreedPrice: 180_000, commission: 15_000, createdAt: at },
        { status: "new", kind: "rental", truckCategory: "camion", agreedPrice: 100_000, createdAt: at },
      ],
      "2026-12",
    );
    expect(totals).toEqual({ concluded: 20_000 + 300_000, estimated: 10_000 + 15_000 });
  });
});

describe("ownerPayout", () => {
  it("deducts the commission from the owner's or transporter's price", () => {
    expect(ownerPayout("transport", 200_000)).toEqual({ commission: 20_000, net: 180_000 });
    expect(ownerPayout("sale_truck", 15_000_000)).toEqual({ commission: 300_000, net: 14_700_000 });
    expect(ownerPayout("rental_machine", null)).toBeNull();
  });
});
