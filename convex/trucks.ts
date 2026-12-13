import { ConvexError, v, type ObjectType } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { getSessionUser, hasProfile, requireUser } from "./lib/session";
import { safeName } from "./lib/names";
import { maskContacts } from "../src/shared/contacts";
import { isLocked, recordAttempt, type AttemptLimit } from "./lib/attempts";
import { attachPhotos, claimPhotos, deletePhoto } from "./uploads";
import { latestPosition, linksOfTruck, revokeLinks } from "./lib/fleet";
import { vAvailability, vCondition, vListingMode, vVehicleClass, vVehicleType, vZone } from "./lib/validators";
import { isVehicleCategory, listingClass } from "../src/shared/domain";
import { isMarketplace, matchesCatalog, missingForMarketplace } from "../src/shared/marketplace";

// Annonces de véhicules. Pas de validation : un transporteur publie directement ; l'admin peut masquer une annonce.
// Location / vente : AgroTrucks est l'intermédiaire. Ces annonces exigent photos, état, régions et prix, et
// leurs données publiques ne contiennent jamais le nom ni le téléphone du propriétaire (filtre fait ici).

const MAX_PHOTOS = 6;
const CATALOG_SIZE = 60;

const truckFields = {
  name: v.string(),
  category: vVehicleType,
  vehicleClass: v.optional(vVehicleClass), // location / vente : obligatoire (« Camion » ou « Engin »)
  listingMode: vListingMode,
  brand: v.optional(v.string()),
  model: v.optional(v.string()),
  capacityTons: v.number(),
  zone: vZone,
  location: v.string(),
  serviceZones: v.array(vZone),
  goods: v.array(v.string()),
  availability: vAvailability,
  description: v.string(),
  photoIds: v.array(v.id("_storage")),
  whatsapp: v.optional(v.string()),
  plate: v.optional(v.string()),
  condition: v.optional(vCondition),
  conditionNotes: v.optional(v.string()),
  year: v.optional(v.number()),
  meter: v.optional(v.number()),
  priceDay: v.optional(v.number()),
  priceWeek: v.optional(v.number()),
  priceMonth: v.optional(v.number()),
  salePrice: v.optional(v.number()),
  negotiable: v.optional(v.boolean()),
};

const MAX_PRICE = 10_000_000_000; // FCFA

// Prix en FCFA : entier positif, sinon absent.
function price(value: number | undefined): number | undefined {
  if (value === undefined || value === 0) return undefined;
  if (!Number.isFinite(value) || value < 0 || value > MAX_PRICE) throw new ConvexError({ code: "invalid_price" });
  return Math.round(value);
}

// Textes publics d'une annonce : numéros, liens et e-mails masqués (audit M7 ; aucun contact public).
const publicText = (value: string) => maskContacts(value).text;

function clean(input: ObjectType<typeof truckFields>) {
  const name = publicText(input.name.trim().slice(0, 80));
  if (!name) throw new ConvexError({ code: "invalid_name" });
  if (!(input.capacityTons >= 0 && input.capacityTons <= 100)) throw new ConvexError({ code: "invalid_capacity" });
  if (input.photoIds.length > MAX_PHOTOS) throw new ConvexError({ code: "too_many_photos" });
  const year = input.year ? Math.round(input.year) : undefined;
  if (year !== undefined && (year < 1950 || year > new Date().getUTCFullYear() + 1)) throw new ConvexError({ code: "invalid_year" });
  if (input.meter !== undefined && !(input.meter >= 0 && input.meter <= 10_000_000)) throw new ConvexError({ code: "invalid_meter" });
  const marketplace = isMarketplace(input.listingMode);
  // Transport : types de transport seulement, pas de catégorie camion / engin (le transport ne change pas).
  if (!marketplace && !isVehicleCategory(input.category)) throw new ConvexError({ code: "invalid_vehicle_type" });
  const fields = {
    ...input,
    vehicleClass: marketplace ? input.vehicleClass : undefined,
    name,
    brand: publicText(input.brand?.trim().slice(0, 40) ?? "") || undefined,
    model: publicText(input.model?.trim().slice(0, 40) ?? "") || undefined,
    location: publicText(input.location.trim().slice(0, 120)),
    serviceZones: [...new Set(input.serviceZones)],
    goods: input.goods.map((good) => publicText(good.trim().slice(0, 40))).filter(Boolean).slice(0, 12),
    description: publicText(input.description.trim().slice(0, 1500)),
    // Location / vente : aucun contact public, AgroTrucks fait le lien. Le numéro WhatsApp n'est pas gardé.
    whatsapp: marketplace ? undefined : input.whatsapp?.trim().slice(0, 25) || undefined,
    plate: input.plate?.trim().toUpperCase().replace(/\s+/g, " ").slice(0, 15) || undefined,
    conditionNotes: publicText(input.conditionNotes?.trim().slice(0, 1000) ?? "") || undefined,
    year,
    meter: input.meter === undefined ? undefined : Math.round(input.meter),
    priceDay: price(input.priceDay),
    priceWeek: price(input.priceWeek),
    priceMonth: price(input.priceMonth),
    salePrice: price(input.salePrice),
    negotiable: marketplace ? input.negotiable ?? false : undefined,
  };
  const missing = missingForMarketplace(fields);
  if (missing.length) throw new ConvexError({ code: `incomplete_${missing[0]}`, missing });
  return fields;
}

function slugify(name: string): string {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 50) || "vehicule";
  const suffix = new Uint8Array(3);
  crypto.getRandomValues(suffix);
  return `${base}-${[...suffix].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function ratingSummary(truck: Doc<"trucks">) {
  const ratings = truck.ratings;
  if (!ratings?.count) return null;
  const average = (sum: number) => Number((sum / ratings.count).toFixed(1));
  const vehicleQuality = average(ratings.vehicleQuality), professionalism = average(ratings.professionalism), reliability = average(ratings.reliability);
  return { count: ratings.count, vehicleQuality, professionalism, reliability, overall: Number(((vehicleQuality + professionalism + reliability) / 3).toFixed(1)) };
}

async function photoUrls(ctx: QueryCtx, ids: Id<"_storage">[]) {
  return (await Promise.all(ids.map((id) => ctx.storage.getUrl(id)))).filter((url): url is string => Boolean(url));
}

// Prix et état publics d'une annonce de location / vente, et sa catégorie (camion ou engin).
function marketplaceSummary(truck: Doc<"trucks">) {
  return {
    vehicleClass: isMarketplace(truck.listingMode) ? listingClass(truck) : null,
    year: truck.year ?? null,
    meter: truck.meter ?? null,
    condition: truck.condition ?? null,
    priceDay: truck.priceDay ?? null,
    priceWeek: truck.priceWeek ?? null,
    priceMonth: truck.priceMonth ?? null,
    salePrice: truck.salePrice ?? null,
    negotiable: truck.negotiable ?? false,
  };
}

// Carte publique (catalogue) : pas de téléphone, seulement ce qu'il faut pour choisir. Location / vente : pas
// non plus le nom du propriétaire (ownerName = null), le client passe par AgroTrucks.
export async function card(ctx: QueryCtx, truck: Doc<"trucks">, owner: Doc<"users">) {
  const marketplace = isMarketplace(truck.listingMode);
  return {
    _id: truck._id,
    slug: truck.slug,
    name: truck.name,
    category: truck.category,
    listingMode: truck.listingMode,
    capacityTons: truck.capacityTons,
    zone: truck.zone,
    location: truck.location,
    serviceZones: truck.serviceZones,
    goods: truck.goods,
    availability: truck.availability,
    photoUrl: truck.photoIds[0] ? await ctx.storage.getUrl(truck.photoIds[0]) : null,
    ownerName: marketplace ? null : safeName(owner), // jamais un numéro (audit H1)
    rating: marketplace ? null : ratingSummary(truck),
    photoCount: truck.photoIds.length,
    ...marketplaceSummary(truck),
    updatedAt: truck.updatedAt,
  };
}

export async function visibleOwner(ctx: QueryCtx, truck: Doc<"trucks">) {
  const owner = await ctx.db.get("users", truck.ownerId);
  return owner && !owner.disabled ? owner : null;
}

// Catalogue public. Rubriques « Camions » / « Engins » de la location et de la vente : `vehicleClass`, avec la
// charge utile minimale (camions) ou les heures d'utilisation maximales (engins).
export const list = query({
  args: {
    listingMode: v.optional(vListingMode),
    vehicleClass: v.optional(vVehicleClass),
    category: v.optional(vVehicleType),
    zone: v.optional(vZone),
    minCapacity: v.optional(v.number()),
    maxHours: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { listingMode } = args;
    const trucks = listingMode
      ? await ctx.db.query("trucks").withIndex("by_hidden_and_listingMode", (q) => q.eq("hidden", false).eq("listingMode", listingMode)).order("desc").take(300)
      : await ctx.db.query("trucks").withIndex("by_hidden", (q) => q.eq("hidden", false)).order("desc").take(300);
    const matching = trucks.filter((truck) => matchesCatalog(truck, args));
    const cards = [];
    for (const truck of matching) {
      if (cards.length >= CATALOG_SIZE) break;
      const owner = await visibleOwner(ctx, truck);
      if (owner) cards.push(await card(ctx, truck, owner));
    }
    return cards;
  },
});

export const bySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const truck = await ctx.db.query("trucks").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();
    if (!truck || truck.hidden) return null;
    const owner = await visibleOwner(ctx, truck);
    if (!owner) return null;
    const details = {
      ...(await card(ctx, truck, owner)),
      brand: truck.brand,
      model: truck.model,
      description: truck.description,
      photoUrls: await photoUrls(ctx, truck.photoIds),
    };
    if (isMarketplace(truck.listingMode)) {
      // Jamais de contact du propriétaire : la demande passe par AgroTrucks (deals.create).
      return {
        ...details,
        kind: "marketplace" as const,
        conditionNotes: truck.conditionNotes ?? null,
        year: truck.year ?? null,
        meter: truck.meter ?? null,
      };
    }
    // Transport : plus de téléphone public, les échanges passent par la messagerie du site (offres et missions).
    return { ...details, kind: "transport" as const };
  },
});

// Pour le sitemap : annonces visibles, avec leur date de mise à jour.
export const sitemap = query({
  args: {},
  handler: async (ctx) => {
    const trucks = await ctx.db.query("trucks").withIndex("by_hidden", (q) => q.eq("hidden", false)).take(1000);
    return trucks.map((truck) => ({ slug: truck.slug, updatedAt: truck.updatedAt }));
  },
});

// --- Espace transporteur ---

// Le profil Transporteur gère les véhicules de transport, le profil Propriétaire les annonces de location / vente.
const profileForMode = (mode: Doc<"trucks">["listingMode"]) => (isMarketplace(mode) ? "owner" as const : "transporter" as const);

export const mine = query({
  args: { token: v.string(), scope: v.optional(v.union(v.literal("transport"), v.literal("marketplace"))) },
  handler: async (ctx, { token, scope = "transport" }) => {
    const user = await requireUser(ctx, token, [scope === "transport" ? "transporter" : "owner"]);
    const all = await ctx.db.query("trucks").withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).take(100);
    const trucks = all.filter((truck) => isMarketplace(truck.listingMode) === (scope === "marketplace"));
    return Promise.all(trucks.map(async (truck) => {
      // Anciennes annonces sans catégorie : elle est déduite du type (le formulaire la pré-remplit).
      const vehicleClass = isMarketplace(truck.listingMode) ? listingClass(truck) : undefined;
      return { ...truck, vehicleClass, photoUrls: await photoUrls(ctx, truck.photoIds), missing: missingForMarketplace({ ...truck, vehicleClass }) };
    }));
  },
});

// Envois limités par compte (audit H4) : 40 photos par heure. La photo doit ensuite passer par uploads.register.
export const UPLOAD_LIMIT: AttemptLimit = { max: 40, windowMinutes: 60, lockMinutes: 60 };

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token, ["transporter", "owner"]);
    const now = Date.now();
    if (await isLocked(ctx, `upload:${user._id}`, now)) throw new ConvexError({ code: "rate_limited" });
    await recordAttempt(ctx, `upload:${user._id}`, UPLOAD_LIMIT, now);
    return ctx.storage.generateUploadUrl();
  },
});

// Annonce du compte (ou admin), et profil requis pour le mode visé (ex. passer en location exige Propriétaire).
async function ownedTruck(ctx: MutationCtx, token: string, truckId: Id<"trucks">, nextMode?: Doc<"trucks">["listingMode"]) {
  const user = await requireUser(ctx, token, ["transporter", "owner", "admin"]);
  const truck = await ctx.db.get("trucks", truckId);
  if (!truck) throw new ConvexError({ code: "not_found" });
  if (user.role === "admin") return truck;
  if (truck.ownerId !== user._id) throw new ConvexError({ code: "forbidden" });
  if (!hasProfile(user, profileForMode(truck.listingMode)) || (nextMode && !hasProfile(user, profileForMode(nextMode)))) throw new ConvexError({ code: "forbidden" });
  return truck;
}

export const create = mutation({
  args: { token: v.string(), ...truckFields },
  handler: async (ctx, { token, ...input }) => {
    const user = await requireUser(ctx, token, [profileForMode(input.listingMode)]);
    const fields = clean(input);
    await claimPhotos(ctx, user._id, fields.photoIds, null); // ses propres photos vérifiées seulement (audit H4)
    const id = await ctx.db.insert("trucks", { ...fields, ownerId: user._id, slug: slugify(fields.name), hidden: false, updatedAt: Date.now() });
    await attachPhotos(ctx, id, fields.photoIds);
    // Véhicule de transport : son type s'ajoute aux types du transporteur, qui verra les missions correspondantes.
    const categories = new Set(user.vehicleCategories ?? []);
    if (fields.listingMode === "transport" && isVehicleCategory(fields.category) && !categories.has(fields.category)) await ctx.db.patch("users", user._id, { vehicleCategories: [...categories, fields.category] });
    return id;
  },
});

export const update = mutation({
  args: { token: v.string(), truckId: v.id("trucks"), ...truckFields },
  handler: async (ctx, { token, truckId, ...input }) => {
    const truck = await ownedTruck(ctx, token, truckId, input.listingMode);
    const fields = clean(input);
    await claimPhotos(ctx, truck.ownerId, fields.photoIds, truck); // jamais la photo d'un autre compte (audit H4)
    for (const photoId of truck.photoIds) if (!fields.photoIds.includes(photoId)) await deletePhoto(ctx, photoId);
    await ctx.db.patch("trucks", truckId, { ...fields, updatedAt: Date.now() });
    await attachPhotos(ctx, truckId, fields.photoIds);
    return null;
  },
});

export const setAvailability = mutation({
  args: { token: v.string(), truckId: v.id("trucks"), availability: vAvailability },
  handler: async (ctx, { token, truckId, availability }) => {
    await ownedTruck(ctx, token, truckId);
    await ctx.db.patch("trucks", truckId, { availability, updatedAt: Date.now() });
    return null;
  },
});

export const remove = mutation({
  args: { token: v.string(), truckId: v.id("trucks") },
  handler: async (ctx, { token, truckId }) => {
    const truck = await ownedTruck(ctx, token, truckId);
    for (const photoId of truck.photoIds) await deletePhoto(ctx, photoId);
    const reviews = await ctx.db.query("reviews").withIndex("by_truckId", (q) => q.eq("truckId", truckId)).take(1000);
    for (const review of reviews) await ctx.db.delete("reviews", review._id);
    // Suivi GPS : la position disparaît, le conducteur est détaché et les liens vers ce camion sont coupés.
    const position = await latestPosition(ctx, truckId);
    if (position) await ctx.db.delete("positions", position._id);
    if (truck.driverId) {
      const driver = await ctx.db.get("drivers", truck.driverId);
      if (driver) await ctx.db.patch("drivers", driver._id, { truckId: undefined, updatedAt: Date.now() });
    }
    await revokeLinks(ctx, await linksOfTruck(ctx, truckId));
    await ctx.db.delete("trucks", truckId);
    return null;
  },
});

// --- Administration ---

export const adminList = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireUser(ctx, token, ["admin"]);
    const trucks = await ctx.db.query("trucks").order("desc").take(500);
    return Promise.all(trucks.map(async (truck) => {
      const owner = await ctx.db.get("users", truck.ownerId);
      return {
        ...truck,
        vehicleClass: isMarketplace(truck.listingMode) ? listingClass(truck) : null,
        ownerName: owner ? owner.companyName || owner.displayName : "—",
        ownerDisabled: owner?.disabled ?? false,
      };
    }));
  },
});

export const setHidden = mutation({
  args: { token: v.string(), truckId: v.id("trucks"), hidden: v.boolean() },
  handler: async (ctx, { token, truckId, hidden }) => {
    await requireUser(ctx, token, ["admin"]);
    if (!(await ctx.db.get("trucks", truckId))) throw new ConvexError({ code: "not_found" });
    await ctx.db.patch("trucks", truckId, { hidden, updatedAt: Date.now() });
    return null;
  },
});

// Un avis n'est possible qu'après une mission livrée avec ce camion, pour ce client (audit M3 : avant, n'importe quel
// compte client, créé à la volée, notait n'importe quel camion).
async function hasDeliveredWith(ctx: QueryCtx, userId: Id<"users">, truckId: Id<"trucks">) {
  const missions = await ctx.db.query("missions").withIndex("by_producerId", (q) => q.eq("producerId", userId)).order("desc").take(500);
  return missions.some((mission) => mission.truckId === truckId && mission.status === "delivered");
}

export const canRate = query({
  args: { token: v.string(), truckId: v.id("trucks") },
  handler: async (ctx, { token, truckId }) => {
    const user = await getSessionUser(ctx, token);
    return Boolean(user && hasProfile(user, "producer") && (await hasDeliveredWith(ctx, user._id, truckId)));
  },
});

export const rate = mutation({
  args: {
    token: v.string(),
    truckId: v.id("trucks"),
    vehicleQuality: v.number(),
    professionalism: v.number(),
    reliability: v.number(),
  },
  handler: async (ctx, { token, truckId, ...scores }) => {
    const user = await requireUser(ctx, token, ["producer"]);
    if (Object.values(scores).some((score) => !Number.isInteger(score) || score < 1 || score > 5)) throw new ConvexError({ code: "invalid_rating" });
    const truck = await ctx.db.get("trucks", truckId);
    if (!truck || truck.hidden) throw new ConvexError({ code: "not_found" });
    if (!(await hasDeliveredWith(ctx, user._id, truckId))) throw new ConvexError({ code: "rating_not_allowed" });
    const previous = await ctx.db.query("reviews").withIndex("by_truckId_and_userId", (q) => q.eq("truckId", truckId).eq("userId", user._id)).unique();
    const totals = truck.ratings ?? { count: 0, vehicleQuality: 0, professionalism: 0, reliability: 0 };
    const next = {
      count: totals.count + (previous ? 0 : 1),
      vehicleQuality: totals.vehicleQuality - (previous?.vehicleQuality ?? 0) + scores.vehicleQuality,
      professionalism: totals.professionalism - (previous?.professionalism ?? 0) + scores.professionalism,
      reliability: totals.reliability - (previous?.reliability ?? 0) + scores.reliability,
    };
    if (previous) await ctx.db.patch("reviews", previous._id, { ...scores, updatedAt: Date.now() });
    else await ctx.db.insert("reviews", { truckId, userId: user._id, ...scores, updatedAt: Date.now() });
    await ctx.db.patch("trucks", truckId, { ratings: next });
    return ratingSummary({ ...truck, ratings: next });
  },
});
