import { describe, expect, it } from "vitest";
import { isWeakPin, needsPinUpgrade, newPinError } from "./pin";

describe("PIN (audit H2)", () => {
  it("requires 6 digits for a new PIN", () => {
    expect(newPinError("1234")).toBe("invalid_pin");
    expect(newPinError("12345a")).toBe("invalid_pin");
    expect(newPinError("5829147")).toBe("invalid_pin");
    expect(newPinError("582914")).toBeNull();
  });
  it("refuses trivial PINs", () => {
    for (const pin of ["000000", "999999", "123456", "654321", "890123", "121212", "123123", "112233", "147258"]) expect(isWeakPin(pin)).toBe(true);
    for (const pin of ["582914", "604817", "730291"]) expect(isWeakPin(pin)).toBe(false);
    expect(newPinError("123456")).toBe("weak_pin");
  });
  it("asks older or trivial PINs to be replaced at login", () => {
    expect(needsPinUpgrade("1234")).toBe(true);
    expect(needsPinUpgrade("111111")).toBe(true);
    expect(needsPinUpgrade("582914")).toBe(false);
  });
});
