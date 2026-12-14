import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "../../security-headers";

describe("en-têtes de sécurité (audit M8)", () => {
  it("allows only the site, its Convex deployment, OpenStreetMap tiles and Vercel's scripts", () => {
    const csp = contentSecurityPolicy("https://happy-otter-123.convex.cloud");
    expect(csp).toContain("connect-src 'self' https://happy-otter-123.convex.cloud wss://happy-otter-123.convex.cloud");
    expect(csp).toContain("img-src 'self' data: blob: https://happy-otter-123.convex.cloud https://tile.openstreetmap.org");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(contentSecurityPolicy("http://127.0.0.1:3260")).toContain("ws://127.0.0.1:3260");
    expect(contentSecurityPolicy(undefined)).toContain("wss://*.convex.cloud");
  });

  it("sets the other protective headers", () => {
    expect(securityHeaders(undefined)).toMatchObject({ "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" });
  });
});
