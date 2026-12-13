import { describe, expect, it } from "vitest";
import { isZone, zoneLabels, zones } from "./zones";

describe("zones", () => {
  it("lists the regions of Guinea-Bissau", () => {
    expect(zones).toHaveLength(9);
    expect(zoneLabels.gabu).toBe("Gabú");
  });

  it("recognises only known zone ids", () => {
    expect(isZone("bafata")).toBe(true);
    expect(isZone("Gabu")).toBe(false);
    expect(isZone(undefined)).toBe(false);
  });
});

describe("phone keys (audit B1)", () => {
  it("gives one key to the same Guinea-Bissau number written in different ways", async () => {
    const { normalizePhone, phoneKeys } = await import("./domain");
    for (const phone of ["+245 955 000 002", "00245 955 000 002", "955 000 002", "245955000002", "+245-955-000-002", "(00245) 955.000.002"]) {
      expect(normalizePhone(phone)).toBe("245955000002");
    }
    expect(normalizePhone("+33 6 12 34 56 78")).toBe("33612345678");
    expect(normalizePhone("0033 6 12 34 56 78")).toBe("33612345678");
    expect(phoneKeys("00245 955 000 002")).toEqual(["245955000002", "00245955000002"]);
    expect(phoneKeys("+245955000002")).toEqual(["245955000002"]);
  });
});
