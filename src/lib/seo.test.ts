import { describe, expect, it } from "vitest";
import { escapeHtml } from "@tanstack/router-core";
import { seo } from "./seo";

// Faille C1 de l'audit : le texte d'une annonce (nom, description) part dans le JSON-LD de la fiche véhicule.
describe("seo : JSON-LD", () => {
  const payload = "Camion.</script><script>alert(document.cookie)</script>";
  const head = seo({ lang: "fr", path: "/trucks/x", title: "x", description: "x", jsonLd: [{ "@type": "Vehicle", description: payload }] });

  it("never sends JSON-LD through raw route scripts", () => {
    expect("scripts" in head).toBe(false);
    expect(head.meta as unknown[]).toContainEqual({ "script:ld+json": { "@type": "Vehicle", description: payload } });
  });

  it("relies on TanStack's escaping, which neutralises </script>", () => {
    const rendered = escapeHtml(JSON.stringify({ description: payload }));
    expect(rendered).not.toMatch(/<\/script/i);
    expect(JSON.parse(rendered)).toEqual({ description: payload });
  });
});
