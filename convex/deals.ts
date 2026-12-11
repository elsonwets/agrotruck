import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { normalizePhone } from "../src/shared/domain";
import {
  canMoveDeal, dealInputError, DEAL_STATUSES, DEAL_TEXT_LIMITS, isMarketplace, meterUnit, type DealStatus,
} from "../src/shared/marketplace";
import { isLocked, recordAttempt, type AttemptLimit } from "./lib/attempts";
import { getSessionUser, requireUser } from "./lib/session";
import { vDealStatus, vZone } from "./lib/validators";
import { visibleOwner } from "./trucks";

// Demandes de location / achat : le client écrit à AgroTrucks (sans compte), AgroTrucks rappelle les deux parties
// et prépare le contrat. Le client ne voit jamais le propriétaire ; le propriétaire ne voit jamais le client.

// Même logique anti-abus que la connexion et l'inscription : compteur par numéro + compteur global.
export const DEAL_PHONE_LIMIT: AttemptLimit = { max: 5, windowMinutes: 60, lockMinutes: 60 };
export const DEAL_GLOBAL_LIMIT: AttemptLimit = { max: 120, windowMinutes: 10, lockMinutes: 10 };

type CreateResult = { ok: true } | { ok: false; error: "rate_limited" | "not_found" | "invalid_name" | "invalid_phone" | "invalid_date" };

const clip = (value: string | undefined, max: number) => value?.trim().slice(0, max) ?? "";

export const create = mutation({
  args: {
    truckId: v.id("trucks"),
    clientName: v.string(),
    clientPhone: v.string(),
    clientZone: v.optional(vZone),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    message: v.optional(v.string()),
    token: v.optional(v.string()), // facultatif : relie la demande au compte connecté
    website: v.optional(v.string()), // piège à robots : champ caché, toujours vide pour un humain
  },
  handler: async (ctx, args): Promise<CreateResult> => {
    // Robot : on fait comme si tout allait bien, sans rien enregistrer.
    if (args.website) return { ok: true };
    const now = Date.now();
    const phoneKey = normalizePhone(args.clientPhone);
    if (await isLocked(ctx, "deal", now)) return { ok: false, error: "rate_limited" };
    if (phoneKey && (await isLocked(ctx, `deal:${phoneKey}`, now))) return { ok: false, error: "rate_limited" };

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

    // Les demandes valides comptent : 5 par numéro et par heure, 120 par 10 minutes pour tout le site.
    await recordAttempt(ctx, "deal", DEAL_GLOBAL_LIMIT, now);
    await recordAttempt(ctx, `deal:${phoneKey}`, DEAL_PHONE_LIMIT, now);

    const client = await getSessionUser(ctx, args.token);
    const fields = {
      ...input,
      clientPhoneKey: phoneKey,
      clientZone: args.clientZone,
      clientUserId: client?._id,
      message: clip(args.message, DEAL_TEXT_LIMITS.message),
      updatedAt: now,
    };
    // Même numéro, même véhicule, demande encore ouverte : on la met à jour au lieu d'en créer une deuxième.
    const previous = await ctx.db.query("dealRequests")
      .withIndex("by_clientPhoneKey_and_truckId", (q) => q.eq("clientPhoneKey", phoneKey).eq("truckId", truck._id))
      .order("desc").first();
    if (previous && (previous.status === "new" || previous.status === "contacted")) {
      await ctx.db.patch("dealRequests", previous._id, fields);
      return { ok: true };
    }
    await ctx.db.insert("dealRequests", {
      ...fields,
      truckId: truck._id,
      ownerId: truck.ownerId,
      truckName: truck.name,
      truckCategory: truck.category,
      status: "new",
      history: [{ status: "new", at: now }],
      notes: "",
    });
    return { ok: true };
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
          meterUnit: meterUnit(truck.category),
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
  args: { token: v.string(), status: v.optional(vDealStatus) },
  handler: async (ctx, { token, status }) => {
    await requireUser(ctx, token, ["admin"]);
    const all = await ctx.db.query("dealRequests").order("desc").take(1000);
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
    return null;
  },
});

// --- Espace du propriétaire : nombre et statut des demandes, jamais les coordonnées du client ---

export const ownerSummary = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token, ["transporter"]);
    const requests = await ctx.db.query("dealRequests").withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).order("desc").take(500);
    return requests.map((request) => ({
      _id: request._id,
      truckId: request.truckId,
      kind: request.kind,
      status: request.status,
      startDate: request.startDate ?? null,
      endDate: request.endDate ?? null,
      createdAt: request._creationTime,
    }));
  },
});
