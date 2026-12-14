/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

type T = ReturnType<typeof convexTest>;

const PIN = "582914";

async function signup(t: T, role: "producer" | "transporter" | "owner", phone: string, extra: Record<string, unknown> = {}) {
  const result = await t.mutation(internal.auth.signup, { role, phone, pin: PIN, displayName: `${role} ${phone.slice(-3)}`, ...extra });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

async function admin(t: T) {
  await t.mutation(internal.users.bootstrapAdmin, { phone: "+245900000001", pin: "604817", displayName: "Badora" });
  const result = await t.mutation(internal.auth.login, { phone: "+245900000001", pin: "604817" });
  if (!result.ok) throw new Error("admin login");
  return result.token;
}

async function listing(t: T) {
  const owner = await signup(t, "owner", "+245955001000", { companyName: "Locações Secretas" });
  const photoIds = await t.run((ctx) => Promise.all([1, 2, 3].map((index) => ctx.storage.store(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, index])], { type: "image/jpeg" })))));
  for (const storageId of photoIds) await t.action(api.uploads.register, { token: owner, storageId });
  const truckId = await t.mutation(api.trucks.create, {
    token: owner, name: "Tracteur", category: "tracteur", vehicleClass: "machine", listingMode: "rental", capacityTons: 4, zone: "gabu", location: "Gabú",
    serviceZones: ["gabu"], goods: [], availability: "available", description: "", photoIds, condition: "good", priceDay: 40_000, negotiable: true,
  });
  return { owner, truckId };
}

const guestRequest = { clientName: "Awa Djaló", clientPhone: "+245 966 222 333", startDate: "2027-03-01", message: "Pour le labour", offerMin: 30_000, offerMax: 35_000 };

describe("messagerie : location / vente", () => {
  it("gives the client and the owner each their own thread with AgroTrucks, never each other's", async () => {
    const t = convexTest(schema, modules);
    const { owner, truckId } = await listing(t);
    const adminToken = await admin(t);
    const client = await signup(t, "producer", "+245955001001");
    await t.mutation(internal.deals.create, { truckId, ...guestRequest, clientPhone: "+245955001001", token: client });
    const dealId = (await t.query(api.deals.mine, { token: client }))[0]._id;

    const clientThread = await t.query(api.messages.byTarget, { token: client, target: { dealId, side: "client" } });
    expect(clientThread?.messages.map((message) => message.event)).toEqual(["request", "offer_made"]);
    expect(await t.query(api.messages.byTarget, { token: client, target: { dealId, side: "owner" } })).toBeNull();
    const ownerThread = await t.query(api.messages.byTarget, { token: owner, target: { dealId, side: "owner" } });
    expect(ownerThread?.canWrite).toBe(true);
    expect(await t.query(api.messages.byTarget, { token: owner, target: { dealId, side: "client" } })).toBeNull();
    for (const secret of ["Awa", "955001001", "labour"]) expect(JSON.stringify(ownerThread)).not.toContain(secret);

    await t.mutation(api.messages.send, { token: client, target: { dealId, side: "client" }, body: "Le tracteur a-t-il une remorque ?" });
    await t.mutation(api.messages.send, { token: owner, target: { dealId, side: "owner" }, body: "Oui, remorque 4 t." });
    await expect(t.mutation(api.messages.send, { token: owner, target: { dealId, side: "client" }, body: "Mon numéro : 955001000" })).rejects.toThrow(/forbidden/);
    expect(await t.query(api.messages.unread, { token: adminToken })).toMatchObject({ admin: 6 });
    // L'admin voit les deux fils et répond au client.
    const adminClient = await t.query(api.messages.byTarget, { token: adminToken, target: { dealId, side: "client" } });
    expect(adminClient?.messages.at(-1)).toMatchObject({ author: "member", body: "Le tracteur a-t-il une remorque ?" });
    await t.mutation(api.messages.send, { token: adminToken, target: { dealId, side: "client" }, body: "Oui, avec remorque." });
    expect((await t.query(api.messages.unread, { token: client })).producer).toBe(3);
    await t.mutation(api.messages.markRead, { token: client, threadId: adminClient!.threadId! });
    expect((await t.query(api.messages.unread, { token: client })).producer).toBe(0);
    expect((await t.query(api.messages.inbox, { token: client, space: "producer" }))[0]).toMatchObject({ kind: "deal_client", unread: 0 });
    await expect(t.query(api.messages.inbox, { token: client, space: "owner" })).rejects.toThrow(/forbidden/);
  });

  it("lets a client without an account follow the request with a secret link, then attaches it to a new account", async () => {
    const t = convexTest(schema, modules);
    const { owner, truckId } = await listing(t);
    const adminToken = await admin(t);
    const created = await t.mutation(internal.deals.create, { truckId, ...guestRequest });
    if (!created.ok || !created.guestToken) throw new Error("no guest token");
    const { guestToken } = created;

    expect(await t.query(api.deals.guest, { guestToken })).toMatchObject({ status: "new", offer: { min: 30_000, max: 35_000, status: "pending" }, linked: false });
    expect(await t.query(api.deals.guest, { guestToken: "wrong" })).toBeNull();
    const dealId = (await t.query(api.deals.guest, { guestToken }))!._id;
    await t.mutation(api.messages.send, { guestToken, target: { dealId, side: "client" }, body: "Bonjour, je peux venir demain." });
    await expect(t.mutation(api.messages.send, { guestToken, target: { dealId, side: "owner" }, body: "Bonjour" })).rejects.toThrow(/forbidden/);
    await t.mutation(api.messages.send, { token: adminToken, target: { dealId, side: "client" }, body: "Très bien." });
    const thread = await t.query(api.messages.byTarget, { guestToken, target: { dealId, side: "client" } });
    expect(thread?.messages.filter((message) => message.mine).map((message) => message.body)).toEqual(["Bonjour, je peux venir demain."]);
    await t.mutation(api.deals.answerOffer, { token: owner, requestId: dealId, accept: true });
    expect((await t.query(api.messages.byTarget, { guestToken, target: { dealId, side: "client" } }))?.messages.at(-1)?.event).toBe("offer_accepted");

    // Compte créé avec le même numéro (profil Transporteur) : rien n'est rattaché sans le lien secret (audit C3).
    const token = await signup(t, "transporter", "+245966222333");
    expect((await t.query(api.auth.session, { token }))?.profiles).toEqual(["transporter"]);
    // Avec le lien : la demande et le fil rejoignent son espace Client.
    expect(await t.mutation(api.deals.claim, { token, guestToken })).toBe(dealId);
    expect((await t.query(api.auth.session, { token }))?.profiles).toEqual(["transporter", "producer"]);
    expect(await t.query(api.deals.mine, { token })).toHaveLength(1);
    const inbox = await t.query(api.messages.inbox, { token, space: "producer" });
    expect(inbox).toHaveLength(1);
    expect(inbox[0].unread).toBeGreaterThan(0);
    // Une fois rattachée, personne d'autre ne peut la prendre, même avec le lien.
    const other = await signup(t, "producer", "+245966222999");
    await expect(t.mutation(api.deals.claim, { token: other, guestToken })).rejects.toThrow(/forbidden/);

    // Le lien expire.
    await t.run(async (ctx) => ctx.db.patch("dealRequests", dealId, { guestExpiresAt: Date.now() - 1 }));
    expect(await t.query(api.deals.guest, { guestToken })).toBeNull();
    expect(await t.query(api.messages.byTarget, { guestToken, target: { dealId, side: "client" } })).toBeNull();
    await expect(t.mutation(api.deals.claim, { token: other, guestToken })).rejects.toThrow(/link_invalid/);
  });

  it("audit C3: an account cannot take a guest client's number to read their requests and threads", async () => {
    const t = convexTest(schema, modules);
    const { truckId } = await listing(t);
    const adminToken = await admin(t);
    const created = await t.mutation(internal.deals.create, { truckId, ...guestRequest });
    if (!created.ok || !created.guestToken) throw new Error("no guest token");
    const dealId = (await t.query(api.deals.guest, { guestToken: created.guestToken }))!._id;
    await t.mutation(api.messages.send, { token: adminToken, target: { dealId, side: "client" }, body: "Réponse privée" });

    const attacker = await signup(t, "producer", "+245966000777");
    await expect(t.mutation(api.users.updateProfile, { token: attacker, phone: guestRequest.clientPhone })).rejects.toThrow(/phone_change_admin/);
    // Un numéro inchangé reste accepté (anciennes versions de l'application).
    await t.mutation(api.users.updateProfile, { token: attacker, phone: "+245 966 000 777", displayName: "Nouveau nom" });
    expect(await t.query(api.deals.mine, { token: attacker })).toHaveLength(0);
    expect(await t.query(api.statements.mine, { token: attacker })).toMatchObject({ lines: [] });

    // Même un compte créé avec le vrai numéro du client ne voit rien sans le lien.
    const squatter = await signup(t, "producer", guestRequest.clientPhone);
    const relogin = await t.mutation(internal.auth.login, { phone: guestRequest.clientPhone, pin: PIN });
    if (!relogin.ok) throw new Error("login");
    for (const token of [squatter, relogin.token]) {
      expect(await t.query(api.deals.mine, { token })).toHaveLength(0);
      expect(await t.query(api.messages.inbox, { token, space: "producer" })).toHaveLength(0);
      expect(await t.query(api.messages.byTarget, { token, target: { dealId, side: "client" } })).toBeNull();
    }

    // Seul l'admin change un numéro ; les sessions du compte sont fermées.
    const userId = (await t.query(api.auth.session, { token: attacker }))!.userId;
    await expect(t.mutation(api.users.adminSetPhone, { token: attacker, userId, phone: "+245966000778" })).rejects.toThrow(/forbidden/);
    await expect(t.mutation(api.users.adminSetPhone, { token: adminToken, userId, phone: guestRequest.clientPhone })).rejects.toThrow(/phone_taken/);
    await t.mutation(api.users.adminSetPhone, { token: adminToken, userId, phone: "+245966000778" });
    expect(await t.query(api.auth.session, { token: attacker })).toBeNull();
    expect(await t.mutation(internal.auth.login, { phone: "+245966000778", pin: PIN })).toMatchObject({ ok: true });
  });

  it("does not double a message replayed after being offline, and limits spam", async () => {
    const t = convexTest(schema, modules);
    const { truckId } = await listing(t);
    const client = await signup(t, "producer", "+245955001002");
    await t.mutation(internal.deals.create, { truckId, ...guestRequest, clientPhone: "+245955001002", token: client });
    const dealId = (await t.query(api.deals.mine, { token: client }))[0]._id;
    const target = { dealId, side: "client" as const };
    const first = await t.mutation(api.messages.send, { token: client, target, body: "Bonjour", clientId: "abc" });
    expect(await t.mutation(api.messages.send, { token: client, target, body: "Bonjour", clientId: "abc" })).toBe(first);
    await expect(t.mutation(api.messages.send, { token: client, target, body: "   " })).rejects.toThrow(/empty_message/);
    for (let index = 0; index < 29; index++) await t.mutation(api.messages.send, { token: client, target, body: `m${index}` });
    await expect(t.mutation(api.messages.send, { token: client, target, body: "encore" })).rejects.toThrow(/rate_limited/);
  });
});

describe("messagerie : transport", () => {
  it("opens a thread per offer before the choice and a thread per mission after, readable by the admin", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const producer = await signup(t, "producer", "+245955001010");
    const good = await signup(t, "transporter", "+245955001011", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const other = await signup(t, "transporter", "+245955001012", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const missionId = await t.mutation(api.missions.create, {
      token: producer, vehicleCategory: "camion", pickupZone: "gabu", pickupLocation: "Pirada", dropoffZone: "bissau", dropoffLocation: "Porto",
      productType: "cashew", quantitySacks: 100, neededFrom: "2027-01-10",
    });
    const offerId = await t.mutation(api.offers.send, { token: good, missionId, price: 150_000 });
    await t.mutation(api.offers.send, { token: other, missionId, price: 140_000 });

    await t.mutation(api.messages.send, { token: producer, target: { offerId }, body: "Le camion est-il bâché ?" });
    await t.mutation(api.messages.send, { token: good, target: { offerId }, body: "Oui." });
    expect(await t.query(api.messages.byTarget, { token: other, target: { offerId } })).toBeNull();
    await expect(t.mutation(api.messages.send, { token: other, target: { offerId }, body: "Moi aussi" })).rejects.toThrow(/forbidden/);
    await expect(t.mutation(api.messages.send, { token: producer, target: { missionId }, body: "Avant le choix" })).rejects.toThrow(/not_found/);

    await t.mutation(api.offers.choose, { token: producer, offerId });
    await t.mutation(api.messages.send, { token: good, target: { missionId }, body: "Je charge à 8 h." });
    expect((await t.query(api.messages.unread, { token: producer })).producer).toBe(2);
    expect((await t.query(api.messages.inbox, { token: good, space: "transporter" })).map((row) => row.kind).sort()).toEqual(["mission", "offer"]);

    const forAdmin = await t.query(api.messages.byTarget, { token: adminToken, target: { missionId } });
    expect(forAdmin).toMatchObject({ canWrite: false });
    expect(forAdmin?.messages.map((message) => message.body)).toEqual(["Je charge à 8 h."]);
    await expect(t.mutation(api.messages.send, { token: adminToken, target: { missionId }, body: "Bonjour" })).rejects.toThrow(/forbidden/);
  });
});

describe("audit M7 : coordonnées masquées dans les textes libres", () => {
  it("hides phone numbers and links typed in messages, offers, missions and listings, and shows the original to the admin only", async () => {
    const t = convexTest(schema, modules);
    const adminToken = await admin(t);
    const producer = await signup(t, "producer", "+245955001020");
    const transporter = await signup(t, "transporter", "+245955001021", { vehicleCategories: ["camion"], workZones: ["gabu"] });
    const missionId = await t.mutation(api.missions.create, {
      token: producer, vehicleCategory: "camion", pickupZone: "gabu", pickupLocation: "Pirada, appelez 955 123 456", dropoffZone: "bissau", dropoffLocation: "Porto",
      productType: "cashew", quantitySacks: 100, neededFrom: "2027-01-10", comment: "WhatsApp wa.me/245955123456 — 150 000 FCFA max",
    });
    const offerId = await t.mutation(api.offers.send, { token: transporter, missionId, price: 150_000, message: "Mon numéro : +245 96 612 34 56" });
    await t.mutation(api.messages.send, { token: producer, target: { offerId }, body: "Écrivez-moi à moi@exemple.com ou au 955123456" });

    const mission = await t.query(api.missions.get, { token: transporter, missionId });
    // Le transporteur non retenu ne reçoit que la ville (audit M4) ; le lieu précis gardé est masqué (M7).
    expect(mission?.pickupLocation).toBe("Gabú");
    expect(mission?.comment).toBe("WhatsApp […] — 150 000 FCFA max");
    expect((await t.query(api.missions.get, { token: producer, missionId }))?.pickupLocation).toBe("Pirada, appelez […]");
    const [offer] = await t.query(api.offers.forMission, { token: producer, missionId });
    expect(offer.message).toBe("Mon numéro : […]");
    const seen = await t.query(api.messages.byTarget, { token: transporter, target: { offerId } });
    expect(seen?.messages[0]).toMatchObject({ body: "Écrivez-moi à […] ou au […]", masked: true, original: null });
    const byAdmin = await t.query(api.messages.byTarget, { token: adminToken, target: { offerId } });
    expect(byAdmin?.messages[0].original).toBe("Écrivez-moi à moi@exemple.com ou au 955123456");

    const truckId = await t.mutation(api.trucks.create, {
      token: transporter, name: "Camion 955 123 456", category: "camion", listingMode: "transport", capacityTons: 10, zone: "gabu", location: "Gabú",
      serviceZones: [], goods: [], availability: "available", description: "Appelez le +245 955 123 456 ou https://exemple.com", photoIds: [],
    });
    const published = JSON.stringify(await t.query(api.trucks.list, {}));
    expect(published).not.toMatch(/955|exemple/);
    expect(truckId).toBeTruthy();
  });

  it("masks the texts published before the fix with the migration", async () => {
    const t = convexTest(schema, modules);
    const producer = await signup(t, "producer", "+245955001030");
    const missionId = await t.mutation(api.missions.create, {
      token: producer, vehicleCategory: "camion", pickupZone: "gabu", pickupLocation: "Pirada", dropoffZone: "bissau", dropoffLocation: "Porto",
      productType: "cashew", quantitySacks: 100, neededFrom: "2027-01-10",
    });
    await t.run(async (ctx) => ctx.db.patch("missions", missionId, { comment: "Appelez le 955 123 456" }));
    await t.mutation(internal.migrations.maskExistingTexts, { table: "missions" });
    expect(await t.run(async (ctx) => (await ctx.db.get("missions", missionId))!.comment)).toBe("Appelez le […]");
  });
});
