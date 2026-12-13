import { describe, expect, it } from "vitest";
import { approxKm, publicTown } from "./places";

describe("public places (audit M4)", () => {
  it("keeps a town but never coordinates, contacts or addresses written as GPS", () => {
    expect(publicTown("Contuboel", "bafata")).toBe("Contuboel");
    expect(publicTown("  Pirada  ", "gabu")).toBe("Pirada");
    expect(publicTown("GPS 12.05123, -15.00012", "bafata")).toBe("Bafatá");
    expect(publicTown("12.05123, -15.00012", "gabu")).toBe("Gabú");
    expect(publicTown("Mansôa +245 955 000 002", "oio")).toBe("Oio");
    expect(publicTown("", "bissau")).toBe("Bissau (SAB)");
    expect(publicTown(undefined, "bissau")).toBe("Bissau (SAB)");
  });

  it("gives an approximate road distance between regions, nothing within a region", () => {
    const km = approxKm("bafata", "bissau")!;
    expect(km % 10).toBe(0);
    expect(km).toBeGreaterThan(100);
    expect(km).toBeLessThan(250);
    expect(approxKm("bissau", "bissau")).toBeNull();
  });
});
