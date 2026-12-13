import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { matchesTransporter } from "../../src/shared/missions";
import { isVehicleCategory, type VehicleCategory } from "../../src/shared/domain";
import { hasProfile } from "./session";
import { approxKm } from "../../src/shared/places";
import { zoneLabels } from "../../src/shared/zones";
import { safeName } from "./names";

// Aides partagées par missions.ts et offers.ts.

export const contact = (user: Doc<"users"> | null, withPhone: boolean) =>
  user ? { name: safeName(user), ...(withPhone ? { phone: user.phone } : {}) } : null; // nom jamais égal au numéro (audit H1)

export async function truckCategories(ctx: QueryCtx, userId: Id<"users">): Promise<VehicleCategory[]> {
  const trucks = await ctx.db.query("trucks").withIndex("by_ownerId", (q) => q.eq("ownerId", userId)).take(100);
  return trucks.filter((truck) => !truck.hidden && truck.listingMode === "transport").map((truck) => truck.category).filter(isVehicleCategory);
}

export function profileOf(user: Doc<"users">) {
  return { id: user._id, role: hasProfile(user, "transporter") ? "transporter" as const : user.role, disabled: user.disabled, vehicleCategories: user.vehicleCategories, workZones: user.workZones };
}

// La mission est-elle proposée à ce transporteur (bon type de véhicule + bonne région, mission en attente) ?
export async function isOfferedTo(ctx: QueryCtx, mission: Doc<"missions">, user: Doc<"users">): Promise<boolean> {
  if (mission.producerId === user._id) return false;
  return matchesTransporter(mission, profileOf(user), await truckCategories(ctx, user._id));
}

export async function canSee(ctx: QueryCtx, mission: Doc<"missions">, user: Doc<"users">): Promise<boolean> {
  if (user.role === "admin") return true;
  if (mission.producerId === user._id || mission.transporterId === user._id) return true;
  if (!hasProfile(user, "transporter")) return false;
  // Un transporteur qui a fait une offre garde l'accès (pour voir si elle a été retenue).
  const offer = await ctx.db.query("offers").withIndex("by_missionId_and_transporterId", (q) => q.eq("missionId", mission._id).eq("transporterId", user._id)).unique();
  return Boolean(offer) || isOfferedTo(ctx, mission, user);
}

export async function truckSummary(ctx: QueryCtx, truckId: Id<"trucks"> | undefined) {
  const truck = truckId ? await ctx.db.get("trucks", truckId) : null;
  if (!truck) return null;
  const ratings = truck.ratings;
  return {
    _id: truck._id,
    slug: truck.slug,
    name: truck.name,
    category: truck.category,
    capacityTons: truck.capacityTons,
    hidden: truck.hidden,
    photoUrl: truck.photoIds[0] ? await ctx.storage.getUrl(truck.photoIds[0]) : null,
    rating: ratings?.count
      ? { count: ratings.count, overall: Number(((ratings.vehicleQuality + ratings.professionalism + ratings.reliability) / (3 * ratings.count)).toFixed(1)) }
      : null,
  };
}

const town = (mission: Doc<"missions">, end: "pickup" | "dropoff") =>
  end === "pickup" ? mission.pickupTown ?? zoneLabels[mission.pickupZone] : mission.dropoffTown ?? zoneLabels[mission.dropoffZone];

// Vue d'une mission selon qui la regarde :
// - le numéro du producteur n'est donné qu'au transporteur retenu ;
// - un transporteur voit sa propre offre ; le producteur et l'admin voient le nombre d'offres en attente.
export async function view(ctx: QueryCtx, mission: Doc<"missions">, viewer: Doc<"users">) {
  const isAssigned = mission.transporterId === viewer._id;
  const isOwner = mission.producerId === viewer._id;
  const isAdmin = viewer.role === "admin";
  const producer = await ctx.db.get("users", mission.producerId);
  const transporter = mission.transporterId ? await ctx.db.get("users", mission.transporterId) : null;
  const myOffer = hasProfile(viewer, "transporter")
    ? await ctx.db.query("offers").withIndex("by_missionId_and_transporterId", (q) => q.eq("missionId", mission._id).eq("transporterId", viewer._id)).unique()
    : null;
  const pendingOffers = isOwner || isAdmin
    ? (await ctx.db.query("offers").withIndex("by_missionId", (q) => q.eq("missionId", mission._id)).take(100)).filter((offer) => offer.status === "pending").length
    : undefined;
  // Liste blanche des champs (audit M5) : avant, tout le document partait, et un transporteur dont l'offre avait été
  // refusée voyait le prix retenu, le gagnant et les identifiants de chaque événement.
  const party = isOwner || isAssigned || isAdmin;
  return {
    _id: mission._id,
    _creationTime: mission._creationTime,
    status: mission.status,
    vehicleCategory: mission.vehicleCategory,
    pickupZone: mission.pickupZone,
    dropoffZone: mission.dropoffZone,
    // Lieu précis (audit M4) : seulement au client, à l'admin et au transporteur retenu (mission attribuée). Les autres
    // transporteurs reçoivent la ville ou localité à la place, et une distance approximative pour chiffrer leur offre.
    pickupLocation: party ? mission.pickupLocation : town(mission, "pickup"),
    dropoffLocation: party ? mission.dropoffLocation : town(mission, "dropoff"),
    pickupTown: town(mission, "pickup"),
    dropoffTown: town(mission, "dropoff"),
    locationHidden: !party,
    approxKm: approxKm(mission.pickupZone, mission.dropoffZone),
    productType: mission.productType,
    quantitySacks: mission.quantitySacks,
    quantityKg: mission.quantityKg,
    neededFrom: mission.neededFrom,
    comment: mission.comment,
    updatedAt: mission.updatedAt,
    producerId: mission.producerId,
    createdAt: mission._creationTime,
    transporterId: party ? mission.transporterId : undefined,
    agreedPrice: party ? mission.agreedPrice : undefined,
    events: party ? mission.events : mission.events.map(({ type, at }) => ({ type, at, userId: undefined as string | undefined, comment: undefined as string | undefined })),
    // Commission : entre AgroTrucks et le transporteur retenu, jamais montrée au client.
    commission: isAdmin || isAssigned ? mission.commission : undefined,
    // Numéros masqués : client et transporteur échangent par la messagerie interne ; seul l'admin les voit.
    producer: contact(producer, isAdmin),
    transporter: party ? contact(transporter, isAdmin) : null,
    truck: isOwner || isAssigned || isAdmin ? await truckSummary(ctx, mission.truckId) : null,
    myOffer: myOffer ? { _id: myOffer._id, price: myOffer.price, truckId: myOffer.truckId, message: myOffer.message, status: myOffer.status } : null,
    pendingOffers,
  };
}

// Une fois la mission attribuée (ou annulée), les offres encore en attente sont refusées.
export async function declinePendingOffers(ctx: MutationCtx, missionId: Id<"missions">, keep?: Id<"offers">) {
  const offers = await ctx.db.query("offers").withIndex("by_missionId", (q) => q.eq("missionId", missionId)).take(200);
  const now = Date.now();
  for (const offer of offers) {
    if (offer.status === "pending" && offer._id !== keep) await ctx.db.patch("offers", offer._id, { status: "declined", updatedAt: now });
  }
}
