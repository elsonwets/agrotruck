import { ConvexError, v, type ObjectType } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { listingClass, normalizePhone } from "../src/shared/domain";
import {
  canMoveDeal, commissionActivity, commissionAmount, dealClass, dealInputError, DEAL_STATUSES, DEAL_TEXT_LIMITS, isMarketplace, isOpenDeal, listedPrice, meterUnit, priceOfferError, rentalDays, type DealStatus,
} from "../src/shared/marketplace";
import { DEAL_IP_LIMIT, isLocked, recordAttempt, type AttemptLimit } from "./lib/attempts";
import { ensureProfiles } from "./lib/profiles";
import { newSessionToken, sha256 } from "./lib/security";
import { addMember, dealEvent, findThread } from "./lib/threads";
import { GUEST_LINK_DAYS } from "../src/shared/messages";
import { guestDeal } from "./messages";
import { getSessionUser, hasProfile, requireUser } from "./lib/session";
import { vDealStatus, vVehicleClass, vZone } from "./lib/validators";
import { visibleOwner } from "./trucks";

// Demandes de location / achat : le client écrit à AgroTrucks (sans compte), AgroTrucks rappelle les deux parties
// et prépare le contrat. Le client ne voit jamais le propriétaire ; le propriétaire ne voit jamais le client.

// Anti-abus par numéro et par annonce. Plus de verrou global : 120 envois de robot bloquaient toutes les demandes
// du site pendant 10 minutes (audit M1). Convex ne voit pas l'adresse IP : la limite par IP demanderait un relais
// serveur (voir le rapport d'audit).
export const DEAL_PHONE_LIMIT: AttemptLimit = { max: 5, windowMinutes: 60, lockMinutes: 60 };
export const DEAL_TRUCK_LIMIT: AttemptLimit = { max: 30, windowMinutes: 60, lockMinutes: 60 };

type CreateResult = { ok: true; guestToken?: string } | {
  ok: false;
  error: "rate_limited" | "not_found" | "invalid_name" | "invalid_phone" | "invalid_date" | "not_negotiable" | "invalid_offer" | "own_listing";
};

const clip = (value: string | undefined, max: number) => value?.trim().slice(0, max) ?? "";

export const createArgs = {
  truckId: v.id("trucks"),
  clientName: v.string(),
  clientPhone: v.string(),
  clientZone: v.optional(vZone),
  startDate: v.optional(v.string()),
  endDate: v.optional(v.string()),
  message: v.optional(v.string()),
  // Fourchette proposée (annonce « prix négociable ») : par jour pour la location, totale pour la vente
  offerMin: v.optional(v.number()),
  offerMax: v.optional(v.number()),
  token: v.optional(v.string()), // facultatif : relie la demande au compte connecté (profil Client)
  website: v.optional(v.string()), // piège à robots : champ caché, toujours vide pour un humain
};

// `ip` : empreinte de l'adresse IP, donnée par le relais serveur (convex/gateway.ts) ; absente en appel interne.
export async function createHandler(ctx: MutationCtx, args: ObjectType<typeof createArgs>, ip?: string): Promise<CreateResult> {
  // Robot : on fait comme si tout allait bien, sans rien enregistrer.
  if (args.website) return { ok: true };
  const now = Date.now();
  const phoneKey = normalizePhone(args.clientPhone);
  // Par adresse IP (relais serveur) : un robot qui change de numéro ne remplit plus la boîte de l'admin.
  if (ip) {
    if (await isLocked(ctx, `deal-ip:${ip}`, now)) return { ok: false, error: "rate_limited" };
    await recordAttempt(ctx, `deal-ip:${ip}`, DEAL_IP_LIMIT, now);
  }
  if (phoneKey && (await isLocked(ctx, `deal:${phoneKey}`, now))) return { ok: false, error: "rate_limited" };
  if (await isLocked(ctx, `deal-truck:${args.truckId}`, now)) return { ok: false, error: "rate_limited" };

  const truck = await ctx.db.get("trucks", args.truckId);
  if (!truck || truck.hidden || !isMarketplace(truck.listingMode) || !(await visibleOwner(ctx, truck))) return { ok: false, error: "not_found" };
  const kind = truck.listingMode;
  const input = {
    kind,
    clientName: clip(args.clientName, DEAL_TEXT_LIMITS.name),
    clientPhone: clip(args.clientPhone, DEAL_TEXT_LIMITS.phone),
    startDate: kind === "rental" ? args.startDate || undefined : undefined,
    endDate: kind === "rental" ? args.endDate || undefined : undefined,
  };
  const error = dealInputError(input);
  if (error) return { ok: false, error };
  const offer = { min: args.offerMin, max: args.offerMax };
  const offerError = priceOfferError(offer, { negotiable: truck.negotiable ?? false, listedPrice: listedPrice(kind, truck) });
  if (offerError) return { ok: false, error: offerError };
  const client = await getSessionUser(ctx, args.token);
  if (client && client._id === truck.ownerId) return { ok: false, error: "own_listing" };

  // Les demandes valides comptent : 5 par numéro et 30 par annonce, par heure.
  await recordAttempt(ctx, `deal-truck:${truck._id}`, DEAL_TRUCK_LIMIT, now);
  await recordAttempt(ctx, `deal:${phoneKey}`, DEAL_PHONE_LIMIT, now);

  // Compte connecté : la demande est rattachée à son profil Client (ajouté s'il ne l'avait pas encore).
  if (client && client.role !== "admin" && !hasProfile(client, "producer")) {
    await ctx.db.patch("users", client._id, { profiles: [...(await ensureProfiles(ctx, client)), "producer"] });
  }
  const hasOffer = offer.min !== undefined && offer.max !== undefined;
  // Lien de suivi secret (sans compte) : seule son empreinte est gardée ; un nouveau lien remplace l'ancien.
  const guestToken = newSessionToken();
  const fields = {
    ...input,
    clientPhoneKey: phoneKey,
    clientZone: args.clientZone,
    clientUserId: client?._id,
    message: clip(args.message, DEAL_TEXT_LIMITS.message),
    offerMin: hasOffer ? Math.round(offer.min!) : undefined,
    offerMax: hasOffer ? Math.round(offer.max!) : undefined,
    offerStatus: hasOffer ? "pending" as const : undefined,
    offerAnsweredAt: undefined,
    guestTokenHash: await sha256(guestToken),
    guestExpiresAt: now + GUEST_LINK_DAYS * 86_400_000,
    updatedAt: now,
  };
  const announce = async (id: Id<"dealRequests">) => {
    const deal = (await ctx.db.get("dealRequests", id))!;
    // Fil client : la demande complète ; fil propriétaire : dates et proposition seulement, jamais le client.
    await dealEvent(ctx, deal, "request", { kind, startDate: deal.startDate ?? null, endDate: deal.endDate ?? null, message: deal.message }, ["client"]);
    await dealEvent(ctx, deal, "request", { kind, startDate: deal.startDate ?? null, endDate: deal.endDate ?? null }, ["owner"]);
    if (hasOffer) await dealEvent(ctx, deal, "offer_made", { kind, min: deal.offerMin, max: deal.offerMax });
  };
  // Même véhicule, demande encore ouverte du MÊME compte connecté : mise à jour au lieu d'un doublon. Jamais sur la
  // seule foi du numéro : n'importe qui peut taper le numéro d'un autre (audit C2). Le lien secret et le compte
  // rattachés à une demande ne sont jamais remplacés ; sans preuve, une nouvelle demande est créée.
  if (client) {
    const mine = await ctx.db.query("dealRequests").withIndex("by_clientUserId", (q) => q.eq("clientUserId", client._id)).order("desc").take(200);
    const previous = mine.find((deal) => deal.truckId === truck._id && (deal.status === "new" || deal.status === "contacted"));
    if (previous) {
      const { guestTokenHash: _hash, guestExpiresAt: _expires, clientUserId: _user, ...update } = fields;
      await ctx.db.patch("dealRequests", previous._id, update);
      await announce(previous._id);
      return { ok: true };
    }
  }
  const id = await ctx.db.insert("dealRequests", {
    ...fields,
    truckId: truck._id,
    ownerId: truck.ownerId,
    truckName: truck.name,
    truckCategory: truck.category,
    truckClass: listingClass(truck), // la commission suit la catégorie de l'annonce (camion ou engin)
    status: "new",
    history: [{ status: "new", at: now }],
    notes: "",
  });
  await announce(id);
  return { ok: true, guestToken };
}

// Interne : le site passe par le relais serveur (limites par IP, anti-robot).
export const create = internalMutation({ args: createArgs, handler: (ctx, args) => createHandler(ctx, args) });

// Suivi d'une demande par son lien secret (client sans compte) : statut, véhicule, proposition. Jamais le
// propriétaire. Le fil avec AgroTrucks se lit par messages.byTarget avec le même jeton.
export const guest = query({
  args: { guestToken: v.string() },
  handler: async (ctx, { guestToken }) => {
    const deal = await guestDeal(ctx, guestToken);
    if (!deal) return null;
    const truck = await ctx.db.get("trucks", deal.truckId);
    const visible = truck && !truck.hidden && isMarketplace(truck.listingMode);
    return {
      _id: deal._id,
      kind: deal.kind,
      status: deal.status,
      truckName: deal.truckName,
      truckCategory: deal.truckCategory,
      truckClass: dealClass(deal),
      slug: visible ? truck.slug : null,
      photoUrl: visible && truck.photoIds[0] ? await ctx.storage.getUrl(truck.photoIds[0]) : null,
      clientName: deal.clientName,
      startDate: deal.startDate ?? null,
      endDate: deal.endDate ?? null,
      offer: deal.offerMin !== undefined && deal.offerMax !== undefined ? { min: deal.offerMin, max: deal.offerMax, status: deal.offerStatus ?? "pending" } : null,
      agreedPrice: deal.status === "contract_ready" || deal.status === "closed" ? deal.agreedPrice ?? null : null,
      linked: Boolean(deal.clientUserId),
      expiresAt: deal.guestExpiresAt ?? 0,
    };
  },
});

// --- Administration (Badora) ---

const contactOf = (user: Doc<"users"> | null) =>
  user ? { name: user.displayName, company: user.companyName ?? null, phone: user.phone, disabled: user.disabled ?? false } : null;

async function adminView(ctx: QueryCtx, request: Doc<"dealRequests">) {
  const truck = await ctx.db.get("trucks", request.truckId);
  const owner = await ctx.db.get("users", request.ownerId);
  const photoUrl = truck?.photoIds[0] ? await ctx.storage.getUrl(truck.photoIds[0]) : null;
  return {
    ...request,
    truckClass: dealClass(request),
    owner: contactOf(owner),
    truck: truck
      ? {
          _id: truck._id,
          slug: truck.slug,
          name: truck.name,
          category: truck.category,
          listingMode: truck.listingMode,
          hidden: truck.hidden,
          brand: truck.brand ?? null,
          model: truck.model ?? null,
          plate: truck.plate ?? null,
          year: truck.year ?? null,
          meter: truck.meter ?? null,
          vehicleClass: listingClass(truck),
          meterUnit: meterUnit(listingClass(truck)),
          capacityTons: truck.capacityTons,
          zone: truck.zone,
          location: truck.location,
          serviceZones: truck.serviceZones,
          condition: truck.condition ?? null,
          conditionNotes: truck.conditionNotes ?? null,
          priceDay: truck.priceDay ?? null,
          priceWeek: truck.priceWeek ?? null,
          priceMonth: truck.priceMonth ?? null,
          salePrice: truck.salePrice ?? null,
          negotiable: truck.negotiable ?? false,
          photoUrl,
          photoCount: truck.photoIds.length,
        }
      : null,
  };
}

export const adminList = query({
  args: { token: v.string(), status: v.optional(vDealStatus), vehicleClass: v.optional(vVehicleClass) },
  handler: async (ctx, { token, status, vehicleClass }) => {
    await requireUser(ctx, token, ["admin"]);
    const recent = await ctx.db.query("dealRequests").order("desc").take(1000);
    // Filtre Camions / Engins : les compteurs par statut suivent la catégorie choisie.
    const all = vehicleClass ? recent.filter((request) => dealClass(request) === vehicleClass) : recent;
    const counts = Object.fromEntries(DEAL_STATUSES.map((value) => [value, 0])) as Record<DealStatus, number>;
    for (const request of all) counts[request.status]++;
    const visible = status ? all.filter((request) => request.status === status) : all;
    return { counts, total: all.length, items: await Promise.all(visible.slice(0, 300).map((request) => adminView(ctx, request))) };
  },
});

export const adminGet = query({
  args: { token: v.string(), requestId: v.id("dealRequests") },
  handler: async (ctx, { token, requestId }) => {
    await requireUser(ctx, token, ["admin"]);
    const request = await ctx.db.get("dealRequests", requestId);
    return request ? adminView(ctx, request) : null;
  },
});

const MAX_AMOUNT = 10_000_000_000;
const amount = (value: number | null) => {
  if (value === null) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) throw new ConvexError({ code: "invalid_price" });
  return Math.round(value);
};

// Le propriétaire de l'annonce accepte ou refuse la fourchette proposée (pas de contre-proposition pour l'instant).
// Acceptée : le prix convenu est pré-rempli pour le contrat (borne haute de la fourchette). Refusée : AgroTrucks
// recontacte le client.
export const answerOffer = mutation({
  args: { token: v.string(), requestId: v.id("dealRequests"), accept: v.boolean() },
  handler: async (ctx, { token, requestId, accept }) => {
    const user = await requireUser(ctx, token, ["owner"]);
    const request = await ctx.db.get("dealRequests", requestId);
    if (!request || request.ownerId !== user._id) throw new ConvexError({ code: "not_found" });
    if (request.offerStatus !== "pending" || request.offerMax === undefined || !isOpenDeal(request.status)) throw new ConvexError({ code: "offer_closed" });
    const now = Date.now();
    const days = request.kind === "rental" ? rentalDays(request.startDate, request.endDate) ?? 1 : 1;
    const agreedPrice = request.offerMax * days;
    await ctx.db.patch("dealRequests", requestId, {
      offerStatus: accept ? "accepted" : "refused",
      offerAnsweredAt: now,
      // Prix convenu et commission pré-calculée (grille AgroTrucks), modifiables ensuite par l'admin.
      ...(accept && request.agreedPrice === undefined ? {
        agreedPrice,
        ...(request.commission === undefined ? { commission: commissionAmount(commissionActivity(request.kind, dealClass(request)), agreedPrice) ?? undefined } : {}),
      } : {}),
      updatedAt: now,
    });
    await dealEvent(ctx, request, accept ? "offer_accepted" : "offer_refused", { kind: request.kind, min: request.offerMin, max: request.offerMax });
    return null;
  },
});

export const adminUpdate = mutation({
  args: {
    token: v.string(),
    requestId: v.id("dealRequests"),
    status: v.optional(vDealStatus),
    notes: v.optional(v.string()),
    agreedPrice: v.optional(v.union(v.number(), v.null())), // null = effacer
    commission: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, { token, requestId, status, notes, agreedPrice, commission }) => {
    await requireUser(ctx, token, ["admin"]);
    const request = await ctx.db.get("dealRequests", requestId);
    if (!request) throw new ConvexError({ code: "not_found" });
    const now = Date.now();
    const patch: Partial<Doc<"dealRequests">> = { updatedAt: now };
    if (status !== undefined && status !== request.status) {
      if (!canMoveDeal(request.status, status)) throw new ConvexError({ code: "invalid_transition" });
      patch.status = status;
      patch.history = [...request.history, { status, at: now }].slice(-20);
    }
    if (notes !== undefined) patch.notes = notes.trim().slice(0, DEAL_TEXT_LIMITS.notes);
    if (agreedPrice !== undefined) patch.agreedPrice = amount(agreedPrice);
    if (commission !== undefined) patch.commission = amount(commission);
    await ctx.db.patch("dealRequests", requestId, patch);
    if (patch.status) await dealEvent(ctx, request, "status", { status: patch.status });
    return null;
  },
});

// --- Espace du client : ses demandes de location / d'achat et leur statut (jamais le propriétaire) ---

export const mine = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token, ["producer"]);
    // Demandes rattachées au compte (faites connecté, ou rattachées avec leur lien secret). Jamais par le seul numéro,
    // qui n'est pas vérifié (audit C3).
    const requests = await ctx.db.query("dealRequests").withIndex("by_clientUserId", (q) => q.eq("clientUserId", user._id)).order("desc").take(200);
    return Promise.all(requests.map(async (request) => {
      const truck = await ctx.db.get("trucks", request.truckId);
      const visible = truck && !truck.hidden && isMarketplace(truck.listingMode);
      return {
        _id: request._id,
        kind: request.kind,
        status: request.status,
        truckName: request.truckName,
        truckCategory: request.truckCategory,
        truckClass: dealClass(request),
        slug: visible ? truck.slug : null,
        photoUrl: visible && truck.photoIds[0] ? await ctx.storage.getUrl(truck.photoIds[0]) : null,
        startDate: request.startDate ?? null,
        endDate: request.endDate ?? null,
        message: request.message,
        offer: request.offerMax !== undefined && request.offerMin !== undefined
          ? { min: request.offerMin, max: request.offerMax, status: request.offerStatus ?? "pending" }
          : null,
        agreedPrice: request.status === "contract_ready" || request.status === "closed" ? request.agreedPrice ?? null : null,
        createdAt: request._creationTime,
        updatedAt: request.updatedAt,
      };
    }));
  },
});

// Rattacher à son compte une demande faite sans compte : la preuve est le lien secret reçu à l'envoi (pas le numéro).
export const claim = mutation({
  args: { token: v.string(), guestToken: v.string() },
  handler: async (ctx, { token, guestToken }) => {
    const user = await requireUser(ctx, token);
    if (user.role === "admin") throw new ConvexError({ code: "forbidden" });
    const deal = await guestDeal(ctx, guestToken);
    if (!deal) throw new ConvexError({ code: "link_invalid" });
    if (deal.ownerId === user._id) throw new ConvexError({ code: "own_listing" });
    if (deal.clientUserId && deal.clientUserId !== user._id) throw new ConvexError({ code: "forbidden" });
    if (!deal.clientUserId) {
      await ctx.db.patch("dealRequests", deal._id, { clientUserId: user._id, updatedAt: Date.now() });
      const thread = await findThread(ctx, "deal_client", { dealId: deal._id });
      // Les messages d'AgroTrucks non lus par le lien restent non lus dans son espace.
      if (thread) await addMember(ctx, thread, user._id, "producer", thread.guestUnread ?? 0);
      if (!hasProfile(user, "producer")) await ctx.db.patch("users", user._id, { profiles: [...(await ensureProfiles(ctx, user)), "producer"] });
    }
    return deal._id;
  },
});

// --- Espace du propriétaire : nombre et statut des demandes, jamais les coordonnées du client ---

export const ownerSummary = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token, ["owner"]);
    const requests = await ctx.db.query("dealRequests").withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).order("desc").take(500);
    return requests.map((request) => ({
      _id: request._id,
      truckId: request.truckId,
      truckName: request.truckName,
      truckCategory: request.truckCategory,
      truckClass: dealClass(request),
      kind: request.kind,
      status: request.status,
      startDate: request.startDate ?? null,
      endDate: request.endDate ?? null,
      offer: request.offerMax !== undefined && request.offerMin !== undefined
        ? { min: request.offerMin, max: request.offerMax, status: request.offerStatus ?? "pending", answeredAt: request.offerAnsweredAt ?? null }
        : null,
      createdAt: request._creationTime,
    }));
  },
});
