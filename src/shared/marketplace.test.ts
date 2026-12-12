import { describe, expect, it } from "vitest";
import { canMoveDeal, commissionActivity, commissionAmount, commissionTotals, dealClass, dealInputError, matchesCatalog, meterUnit, missingForMarketplace, nextDealStatuses, ownerPayout, ratePercent, rentalDays, type CatalogListing } from "./marketplace";
import { classOfType, listingClass, MACHINE_TYPES, TRUCK_TYPES, typesOfClass, VEHICLE_TYPES } from "./domain";

describe("missingForMarketplace", () => {
  const complete = { listingMode: "rental" as const, category: "camion" as const, vehicleClass: "truck" as const, photoIds: [1, 2, 3], serviceZones: ["gabu"], condition: "good" as const, priceDay: 30_000 };

  it("asks nothing of a transport listing", () => {
    expect(missingForMarketplace({ listingMode: "transport", category: "camion", photoIds: [], serviceZones: [] })).toEqual([]);
  });

  it("requires the category (truck or machinery) and a type of that category", () => {
    expect(missingForMarketplace({ ...complete, vehicleClass: undefined })).toEqual(["class"]);
    expect(missingForMarketplace({ ...complete, vehicleClass: null })).toEqual(["class"]);
    expect(missingForMarketplace({ ...complete, vehicleClass: "machine" })).toEqual(["class"]); // un camion n'est pas un engin
    expect(missingForMarketplace({ ...complete, vehicleClass: "truck", category: "pelle" })).toEqual(["class"]);
    expect(missingForMarketplace({ ...complete, vehicleClass: "machine", category: "pelle" })).toEqual([]);
    expect(missingForMarketplace({ ...complete, vehicleClass: "machine", category: "tracteur" })).toEqual([]);
  });

  it("lists what a rental or sale listing still needs", () => {
    expect(missingForMarketplace(complete)).toEqual([]);
    expect(missingForMarketplace({ ...complete, photoIds: [1, 2] })).toEqual(["photos"]);
    expect(missingForMarketplace({ ...complete, listingMode: "sale" })).toEqual(["price"]);
    expect(missingForMarketplace({ listingMode: "sale", category: "camion", photoIds: [], serviceZones: [] })).toEqual(["class", "photos", "condition", "regions", "price"]);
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

  it("uses operating hours for machinery, kilometres for trucks", () => {
    expect(meterUnit("machine")).toBe("hours");
    expect(meterUnit("truck")).toBe("km");
  });
});

describe("commissions", () => {
  it("applies the AgroTrucks grid: 10 % transport, 7 % rental, 2 % sale", () => {
    expect(commissionAmount("transport", 200_000)).toBe(20_000);
    expect(commissionAmount(commissionActivity("rental", "truck"), 425_000)).toBe(29_750);
    expect(commissionAmount(commissionActivity("rental", "machine"), 180_000)).toBe(12_600);
    expect(commissionAmount(commissionActivity("sale", "truck"), 15_000_000)).toBe(300_000);
    expect(commissionAmount(commissionActivity("sale", "machine"), 12_000_000)).toBe(240_000);
    expect(commissionAmount("transport", 0)).toBeNull();
    expect(commissionAmount("sale_truck", undefined)).toBeNull();
    expect(commissionAmount("transport", 123_455)).toBe(12_346); // arrondi au franc
  });

  it("follows the listing's category: truck or machinery", () => {
    expect(commissionActivity("rental", "machine")).toBe("rental_machine");
    expect(commissionActivity("sale", "machine")).toBe("sale_machine");
    expect(commissionActivity("rental", "truck")).toBe("rental_truck");
    expect(commissionActivity("sale", "truck")).toBe("sale_truck");
    expect(commissionActivity("sale", undefined)).toBe("sale_truck"); // inconnue : camion
    expect(commissionActivity("transport", "machine")).toBe("transport");
    // Demande : sa catégorie copiée, sinon celle déduite du type (anciennes demandes).
    expect(commissionActivity("rental", dealClass({ truckClass: "machine", truckCategory: "camion" }))).toBe("rental_machine");
    expect(commissionActivity("sale", dealClass({ truckCategory: "pelle" }))).toBe("sale_machine");
    expect(commissionActivity("sale", dealClass({ truckCategory: "camionnette" }))).toBe("sale_truck");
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
        { status: "contract_ready", kind: "rental", truckCategory: "tracteur", truckClass: "machine", agreedPrice: 180_000, commission: 15_000, createdAt: at },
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

describe("trucks and machinery", () => {
  it("keeps two separate lists of types, the tractor among machinery", () => {
    expect(TRUCK_TYPES.some((type) => (MACHINE_TYPES as readonly string[]).includes(type))).toBe(false);
    expect(typesOfClass("machine")).toContain("tracteur");
    expect(typesOfClass("truck")).not.toContain("tracteur");
    expect(new Set(VEHICLE_TYPES).size).toBe(VEHICLE_TYPES.length);
    for (const type of [...TRUCK_TYPES, ...MACHINE_TYPES]) expect(VEHICLE_TYPES).toContain(type);
  });

  it("deduces the category of old listings from their type, truck when in doubt", () => {
    expect(classOfType("tracteur")).toBe("machine");
    expect(classOfType("niveleuse")).toBe("machine");
    expect(classOfType("camion")).toBe("truck");
    expect(classOfType("moto_tricycle")).toBe("truck");
    expect(listingClass({ category: "camion" })).toBe("truck");
    expect(listingClass({ category: "camion", vehicleClass: "machine" })).toBe("machine"); // la catégorie enregistrée prime
  });
});

describe("public catalog filters", () => {
  const listing = (overrides: Partial<CatalogListing>): CatalogListing => ({
    listingMode: "rental", vehicleClass: "truck", category: "camion", zone: "bissau", serviceZones: ["bissau", "oio"], capacityTons: 8, meter: 120_000, ...overrides,
  });
  const truck = listing({});
  const excavator = listing({ vehicleClass: "machine", category: "pelle", capacityTons: 0, meter: 2_400 });
  const oldTractor = listing({ vehicleClass: undefined, category: "tracteur", meter: 900 }); // avant la migration
  const transport = listing({ listingMode: "transport", vehicleClass: undefined, category: "camion" });

  it("separates the Trucks and Machinery sections", () => {
    expect(matchesCatalog(truck, { listingMode: "rental", vehicleClass: "truck" })).toBe(true);
    expect(matchesCatalog(excavator, { listingMode: "rental", vehicleClass: "truck" })).toBe(false);
    expect(matchesCatalog(excavator, { listingMode: "rental", vehicleClass: "machine" })).toBe(true);
    expect(matchesCatalog(oldTractor, { listingMode: "rental", vehicleClass: "machine" })).toBe(true);
    expect(matchesCatalog(truck, { listingMode: "sale", vehicleClass: "truck" })).toBe(false);
    expect(matchesCatalog(transport, { vehicleClass: "truck" })).toBe(false); // le transport n'est dans aucune rubrique
  });

  it("filters trucks by payload and machinery by operating hours", () => {
    expect(matchesCatalog(truck, { vehicleClass: "truck", minCapacity: 5 })).toBe(true);
    expect(matchesCatalog(truck, { vehicleClass: "truck", minCapacity: 10 })).toBe(false);
    expect(matchesCatalog(excavator, { vehicleClass: "machine", minCapacity: 10 })).toBe(true); // pas de charge utile pour un engin
    expect(matchesCatalog(excavator, { vehicleClass: "machine", maxHours: 3_000 })).toBe(true);
    expect(matchesCatalog(excavator, { vehicleClass: "machine", maxHours: 1_000 })).toBe(false);
    expect(matchesCatalog(listing({ vehicleClass: "machine", category: "pelle", meter: undefined }), { vehicleClass: "machine", maxHours: 5_000 })).toBe(false);
    expect(matchesCatalog(truck, { vehicleClass: "truck", maxHours: 1_000 })).toBe(true); // pas d'heures pour un camion
  });

  it("filters by type and by region served", () => {
    expect(matchesCatalog(excavator, { category: "pelle" })).toBe(true);
    expect(matchesCatalog(excavator, { category: "chargeuse" })).toBe(false);
    expect(matchesCatalog(truck, { zone: "oio" })).toBe(true);
    expect(matchesCatalog(truck, { zone: "gabu" })).toBe(false);
  });
});

describe("owner space counters", () => {
  it("counts new requests and price offers waiting for the owner's answer", async () => {
    const { awaitsOwnerAnswer, ownerToHandle } = await import("./marketplace");
    expect(ownerToHandle({ status: "new" })).toBe(true);
    expect(ownerToHandle({ status: "contacted", offer: { status: "pending" } })).toBe(true);
    expect(ownerToHandle({ status: "contacted", offer: { status: "accepted" } })).toBe(false);
    expect(awaitsOwnerAnswer({ status: "cancelled", offer: { status: "pending" } })).toBe(false); // demande annulée : plus rien à répondre
    expect(ownerToHandle({ status: "closed", offer: null })).toBe(false);
  });
});
