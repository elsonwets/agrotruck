import { describe, expect, it } from "vitest";
import { canMoveDeal, dealInputError, meterUnit, missingForMarketplace, nextDealStatuses, rentalDays } from "./marketplace";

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
