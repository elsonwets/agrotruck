/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { imageKind } from "./uploads";

const modules = import.meta.glob("./**/*.ts");
type T = ReturnType<typeof convexTest>;

async function transporter(t: T, phone: string) {
  const result = await t.mutation(internal.auth.signup, { role: "transporter", phone, pin: "582914", displayName: `Transporteur ${phone.slice(-3)}`, vehicleCategories: ["camion"], workZones: ["gabu"] });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const store = (t: T, bytes: Uint8Array | string, type: string) => t.run((ctx) => ctx.storage.store(new Blob([bytes as BlobPart], { type })));
const truck = (photoIds: Id<"_storage">[]) => ({
  name: "Camion", category: "camion" as const, listingMode: "transport" as const, capacityTons: 10, zone: "gabu" as const, location: "Gabú",
  serviceZones: [], goods: [], availability: "available" as const, description: "", photoIds,
});

describe("audit H4 : photos des annonces", () => {
  it("recognises real images by their signature, not by the declared type", () => {
    expect(imageKind(JPEG)).toBe("jpeg");
    expect(imageKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(imageKind(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(imageKind(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>"))).toBeNull();
  });

  it("deletes an HTML or SVG file sent as a photo, and a file over 5 MB", async () => {
    const t = convexTest(schema, modules);
    const token = await transporter(t, "+245955004001");
    for (const [bytes, type] of [["<html><form>PIN <input></form></html>", "image/png"], ["<svg><script>alert(1)</script></svg>", "image/svg+xml"]] as const) {
      const storageId = await store(t, bytes, type);
      await expect(t.action(api.uploads.register, { token, storageId })).rejects.toThrow(/invalid_file/);
      expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
      await expect(t.mutation(api.trucks.create, { token, ...truck([storageId]) })).rejects.toThrow(/invalid_photo/);
    }
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(JPEG);
    await expect(t.action(api.uploads.register, { token, storageId: await store(t, big, "image/jpeg") })).rejects.toThrow(/invalid_file/);
  });

  it("refuses another account's photo, so it can no longer be referenced then deleted", async () => {
    const t = convexTest(schema, modules);
    const victim = await transporter(t, "+245955004002");
    const attacker = await transporter(t, "+245955004003");
    const photo = await store(t, JPEG, "image/jpeg");
    await t.action(api.uploads.register, { token: victim, storageId: photo });
    await t.mutation(api.trucks.create, { token: victim, ...truck([photo]) });
    await expect(t.action(api.uploads.register, { token: attacker, storageId: photo })).rejects.toThrow(/forbidden/);
    await expect(t.mutation(api.trucks.create, { token: attacker, ...truck([photo]) })).rejects.toThrow(/invalid_photo/);
    const own = await t.mutation(api.trucks.create, { token: attacker, ...truck([]) });
    await expect(t.mutation(api.trucks.update, { token: attacker, truckId: own, ...truck([photo]) })).rejects.toThrow(/invalid_photo/);
    await t.mutation(api.trucks.update, { token: attacker, truckId: own, ...truck([]) });
    expect(await t.run((ctx) => ctx.storage.getUrl(photo))).not.toBeNull();
  });

  it("limits uploads per account", async () => {
    const t = convexTest(schema, modules);
    const token = await transporter(t, "+245955004004");
    for (let index = 0; index < 40; index++) await t.mutation(api.trucks.generateUploadUrl, { token });
    await expect(t.mutation(api.trucks.generateUploadUrl, { token })).rejects.toThrow(/rate_limited/);
  });

  it("purges photos sent but never published after 24 hours", async () => {
    // Photo envoyée il y a 25 h et jamais publiée (convex-test date les documents avec l'horloge du test).
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() - 25 * 60 * 60 * 1000);
    const t = convexTest(schema, modules);
    const token = await transporter(t, "+245955004005");
    const abandoned = await store(t, JPEG, "image/jpeg");
    await t.action(api.uploads.register, { token, storageId: abandoned });
    vi.useRealTimers();
    const kept = await store(t, JPEG, "image/jpeg");
    const recent = await store(t, JPEG, "image/jpeg");
    for (const storageId of [kept, recent]) await t.action(api.uploads.register, { token, storageId });
    await t.mutation(api.trucks.create, { token, ...truck([kept]) });
    await t.mutation(internal.uploads.purgeUnattached, {});
    expect(await t.run((ctx) => ctx.storage.getUrl(abandoned))).toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(kept))).not.toBeNull();
    expect(await t.run((ctx) => ctx.storage.getUrl(recent))).not.toBeNull();
  });
});
