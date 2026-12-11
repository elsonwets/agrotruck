/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

type T = ReturnType<typeof convexTest>;

const OWNER_PHONE = "+245955000800";
const OWNER_WHATSAPP = "+245966123456";
const OWNER_NAME = "Djaló Locações";

async function signup(t: T, role: "producer" | "transporter", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(api.auth.signup, { role, phone, pin: "1234", displayName: `${role} ${phone}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

async function admin(t: T) {
  await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "9999", displayName: "Badora" });
  const result = await t.mutation(api.auth.login, { phone: "+245900000001", pin: "9999" });
  if (!result.ok) throw new Error("admin login");
  return result.token;
}

const photos = (t: T, count: number) =>
  t.run(async (ctx) => Promise.all(Array.from({ length: count }, (_, index) => ctx.storage.store(new Blob([`photo ${index}`], { type: "image/jpeg" })))));

const rentalInput = (photoIds: Id<"_storage">[]) => ({
  name: "Tracteur Massey Ferguson 290", category: "tracteur" as const, listingMode: "rental" as const, capacityTons: 5, zone: "biombo" as const,
  location: "Quinhámel", serviceZones: ["biombo" as const, "bissau" as const], goods: [], availability: "available" as const,
  description: "Avec remorque.", photoIds, whatsapp: OWNER_WHATSAPP, condition: "good" as const, conditionNotes: "Pneus neufs", year: 2015, meter: 4200, priceDay: 45_000,
});

async function setup(t: T) {
  const owner = await signup(t, "transporter", OWNER_PHONE, { companyName: OWNER_NAME });
  const truckId = await t.mutation(api.trucks.create, { token: owner, ...rentalInput(await photos(t, 4)) });
  const slug = (await t.query(api.trucks.mine, { token: owner }))[0].slug;
  return { owner, truckId, slug };
}

const request = { clientName: "Fatumata Embaló", clientPhone: "+245 955 111 222", clientZone: "bissau" as const, startDate: "2027-01-10", endDate: "2027-01-14", message: "Pour la récolte de riz" };

describe("location / vente : annonce", () => {
  it("never returns the owner's name, phone or WhatsApp to the public", async () => {
    const t = convexTest(schema, modules);
    const { slug } = await setup(t);
    const catalogue = await t.query(api.trucks.list, { listingMode: "rental" });
    const detail = await t.query(api.trucks.bySlug, { slug });
    const live = await t.query(api.fleet.publicList, {});
    expect(catalogue).toHaveLength(1);
    expect(catalogue[0]).toMatchObject({ ownerName: null, condition: "good", priceDay: 45_000, photoCount: 4 });
    expect(detail).toMatchObject({ kind: "marketplace", ownerName: null, ownerPhone: null, whatsapp: null, year: 2015, meter: 4200 });
    expect(detail?.photoUrls).toHaveLength(4);
    expect(live).toHaveLength(0); // pas sur la page « en direct »
    const published = JSON.stringify([catalogue, detail, live]);
    for (const secret of [OWNER_NAME, "955000800", "966123456", "transporter +245"]) expect(published).not.toContain(secret);
  });

  it("requires photos, condition, regions and a price for rental and sale", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "transporter", OWNER_PHONE);
    const ids = await photos(t, 3);
    await expect(t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids.slice(0, 2)) })).rejects.toThrow(/incomplete_photos/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids), condition: undefined })).rejects.toThrow(/incomplete_condition/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids), serviceZones: [] })).rejects.toThrow(/incomplete_regions/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids), priceDay: undefined })).rejects.toThrow(/incomplete_price/);
    await expect(t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids), listingMode: "sale", priceDay: undefined })).rejects.toThrow(/incomplete_price/);
    await t.mutation(api.trucks.create, { token: owner, ...rentalInput(ids), listingMode: "sale", priceDay: undefined, salePrice: 9_500_000, negotiable: true });
    const [truck] = await t.query(api.trucks.mine, { token: owner });
    expect(truck).toMatchObject({ salePrice: 9_500_000, negotiable: true, missing: [] });
    expect(truck.whatsapp).toBeUndefined(); // jamais gardé pour la location / vente
  });

  it("keeps an older incomplete listing visible and asks its owner to complete it", async () => {
    const t = convexTest(schema, modules);
    const owner = await signup(t, "transporter", OWNER_PHONE);
    const session = await t.query(api.auth.session, { token: owner });
    await t.run(async (ctx) => {
      await ctx.db.insert("trucks", {
        ownerId: session!.userId, slug: "ancien-tracteur-aa11bb", name: "Ancien tracteur", category: "tracteur", listingMode: "rental", capacityTons: 4,
        zone: "gabu", location: "Gabú", serviceZones: [], goods: [], availability: "available", description: "", photoIds: [], hidden: false, updatedAt: Date.now(),
      });
    });
    expect(await t.query(api.trucks.list, { listingMode: "rental" })).toHaveLength(1);
    expect((await t.query(api.trucks.bySlug, { slug: "ancien-tracteur-aa11bb" }))?.ownerPhone).toBeNull();
    expect((await t.query(api.trucks.mine, { token: owner }))[0].missing).toEqual(["photos", "condition", "regions", "price"]);
  });
});

describe("location / vente : demandes", () => {
  it("creates a request without an account, and refuses transport listings", async () => {
    const t = convexTest(schema, modules);
    const { truckId, owner } = await setup(t);
    expect(await t.mutation(api.deals.create, { truckId, ...request })).toEqual({ ok: true });
    expect(await t.mutation(api.deals.create, { truckId, ...request, startDate: undefined })).toEqual({ ok: false, error: "invalid_date" });
    expect(await t.mutation(api.deals.create, { truckId, ...request, clientPhone: "12" })).toEqual({ ok: false, error: "invalid_phone" });
    const transportId = await t.mutation(api.trucks.create, {
      token: owner, name: "Camion", category: "camion", listingMode: "transport", capacityTons: 10, zone: "gabu", location: "Gabú",
      serviceZones: [], goods: [], availability: "available", description: "", photoIds: [],
    });
    expect(await t.mutation(api.deals.create, { truckId: transportId, ...request })).toEqual({ ok: false, error: "not_found" });

    const stored = await t.run((ctx) => ctx.db.query("dealRequests").collect());
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: "rental", status: "new", clientPhone: "+245 955 111 222", truckName: "Tracteur Massey Ferguson 290", notes: "" });
  });

  it("ignores bots, merges repeats and limits each phone number", async () => {
    const t = convexTest(schema, modules);
    const { truckId } = await setup(t);
    expect(await t.mutation(api.deals.create, { truckId, ...request, website: "http://spam" })).toEqual({ ok: true });
    expect(await t.run((ctx) => ctx.db.query("dealRequests").collect())).toHaveLength(0);
    for (let index = 0; index < 5; index++) {
      expect(await t.mutation(api.deals.create, { truckId, ...request, message: `essai ${index}` })).toEqual({ ok: true });
    }
    const stored = await t.run((ctx) => ctx.db.query("dealRequests").collect());
    expect(stored).toHaveLength(1); // même numéro, même véhicule : une seule demande ouverte
    expect(stored[0].message).toBe("essai 4");
    expect(await t.mutation(api.deals.create, { truckId, ...request })).toEqual({ ok: false, error: "rate_limited" });
  });

  it("lets the admin move a request through its statuses with notes, price and commission", async () => {
    const t = convexTest(schema, modules);
    const { truckId } = await setup(t);
    const adminToken = await admin(t);
    await t.mutation(api.deals.create, { truckId, ...request });
    const list = await t.query(api.deals.adminList, { token: adminToken });
    expect(list.counts.new).toBe(1);
    const [item] = list.items;
    expect(item.owner).toMatchObject({ name: `transporter ${OWNER_PHONE}`, company: OWNER_NAME, phone: OWNER_PHONE });
    expect(item.clientPhone).toBe("+245 955 111 222");
    expect(item.truck).toMatchObject({ condition: "good", priceDay: 45_000, meterUnit: "hours" });

    await expect(t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: item._id, status: "closed" })).rejects.toThrow(/invalid_transition/);
    await t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: item._id, status: "contacted", notes: "Client rappelé" });
    await t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: item._id, status: "contract_ready", agreedPrice: 200_000, commission: 20_000 });
    await t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: item._id, status: "closed" });
    const done = await t.query(api.deals.adminGet, { token: adminToken, requestId: item._id });
    expect(done).toMatchObject({ status: "closed", notes: "Client rappelé", agreedPrice: 200_000, commission: 20_000 });
    expect(done?.history.map((step) => step.status)).toEqual(["new", "contacted", "contract_ready", "closed"]);
    expect((await t.query(api.deals.adminList, { token: adminToken, status: "closed" })).items).toHaveLength(1);
    await expect(t.mutation(api.deals.adminUpdate, { token: adminToken, requestId: item._id, status: "cancelled" })).rejects.toThrow(/invalid_transition/);
  });

  it("refuses the admin views to everyone else, and shows the owner only counts and statuses", async () => {
    const t = convexTest(schema, modules);
    const { truckId, owner } = await setup(t);
    await admin(t);
    await t.mutation(api.deals.create, { truckId, ...request });
    const producer = await signup(t, "producer", "+245955000801");
    const requestId = (await t.run((ctx) => ctx.db.query("dealRequests").first()))!._id;
    for (const token of [owner, producer, "not-a-token"]) {
      await expect(t.query(api.deals.adminList, { token })).rejects.toThrow();
      await expect(t.query(api.deals.adminGet, { token, requestId })).rejects.toThrow();
      await expect(t.mutation(api.deals.adminUpdate, { token, requestId, status: "contacted" })).rejects.toThrow();
    }
    await expect(t.query(api.deals.ownerSummary, { token: producer })).rejects.toThrow();

    const summary = await t.query(api.deals.ownerSummary, { token: owner });
    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({ truckId, status: "new", kind: "rental", startDate: "2027-01-10" });
    const visible = JSON.stringify(summary);
    for (const secret of ["Fatumata", "955 111 222", "955111222", "récolte"]) expect(visible).not.toContain(secret);
  });
});
