import { describe, expect, it } from "vitest";
import { looksLikePhone, maskContacts, MASK } from "./contacts";

describe("looksLikePhone (noms)", () => {
  it("spots a phone number used as a name, whatever its format", () => {
    for (const name of ["+245 955 000 300", "955000300", "Djaló 95 500 03 00", "00245-955-000-300", "(955) 000.300"]) expect(looksLikePhone(name)).toBe(true);
  });
  it("accepts ordinary names, companies and short numbers", () => {
    for (const name of ["Fatumata Embaló", "Transportes Djaló", "Cooperativa 2024", "Camion 10 t", "Lote 12345", undefined]) expect(looksLikePhone(name)).toBe(false);
  });
});

describe("maskContacts (textes libres)", () => {
  it("hides phone numbers, WhatsApp links, URLs and e-mails", () => {
    const { text, masked } = maskContacts("Appelez le 955 123 456 ou +245 96 612 34 56, wa.me/245955123456, https://x.co/a, moi@exemple.com");
    expect(masked).toBe(true);
    expect(text).not.toMatch(/\d{3}/);
    expect(text).not.toMatch(/wa\.me|https|@/);
    expect(text.split(MASK)).toHaveLength(6);
  });
  it("keeps prices, quantities and dates readable", () => {
    const message = "150 000 FCFA pour 200 sacs le 2027-01-10, ou 120 000 000 FCFA la pelle ; 12 500 kg";
    expect(maskContacts(message)).toEqual({ text: message, masked: false });
  });
});
