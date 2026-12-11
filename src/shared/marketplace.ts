// Location et vente encadrées par AgroTrucks : le propriétaire publie (photos, état, régions, prix) sans contact
// public ; le client envoie une demande à AgroTrucks, qui prépare le contrat et sert d'intermédiaire.
// Règles partagées par le navigateur et Convex.

import type { ListingMode, VehicleCategory } from "./domain";

export type MarketplaceMode = Exclude<ListingMode, "transport">;
export const isMarketplace = (mode: ListingMode): mode is MarketplaceMode => mode !== "transport";

// Consignes de photos : de quoi juger l'état du véhicule à distance.
export const MIN_MARKETPLACE_PHOTOS = 3;
export const PHOTO_GUIDES = ["exterior", "cabin", "tyres", "meter"] as const;

export const CONDITIONS = ["excellent", "good", "fair", "needs_repair"] as const;
export type Condition = (typeof CONDITIONS)[number];

// Compteur : heures moteur pour un tracteur, kilomètres pour le reste.
export const meterUnit = (category: VehicleCategory): "km" | "hours" => (category === "tracteur" ? "hours" : "km");

export interface MarketplaceFields {
  listingMode: ListingMode;
  photoIds: readonly unknown[];
  serviceZones: readonly string[];
  condition?: Condition;
  priceDay?: number;
  salePrice?: number;
}

export type MissingItem = "photos" | "condition" | "regions" | "price";

// Ce qui manque à une annonce de location / vente pour être complète (vide pour le transport).
export function missingForMarketplace(listing: MarketplaceFields): MissingItem[] {
  if (!isMarketplace(listing.listingMode)) return [];
  const missing: MissingItem[] = [];
  if (listing.photoIds.length < MIN_MARKETPLACE_PHOTOS) missing.push("photos");
  if (!listing.condition) missing.push("condition");
  if (!listing.serviceZones.length) missing.push("regions");
  const price = listing.listingMode === "rental" ? listing.priceDay : listing.salePrice;
  if (!price || price <= 0) missing.push("price");
  return missing;
}

// --- Demandes des clients ---

export const DEAL_STATUSES = ["new", "contacted", "contract_ready", "closed", "cancelled"] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

// nouvelle → contactée → contrat préparé → conclue ; annulable tant qu'elle n'est pas conclue ; une demande
// annulée peut être rouverte, un contrat préparé peut revenir à « contactée » (négociation reprise).
const DEAL_TRANSITIONS: Record<DealStatus, readonly DealStatus[]> = {
  new: ["contacted", "cancelled"],
  contacted: ["contract_ready", "cancelled"],
  contract_ready: ["closed", "contacted", "cancelled"],
  closed: [],
  cancelled: ["new"],
};

export const nextDealStatuses = (status: DealStatus): readonly DealStatus[] => DEAL_TRANSITIONS[status];
export const canMoveDeal = (from: DealStatus, to: DealStatus) => from === to || DEAL_TRANSITIONS[from].includes(to);
export const isOpenDeal = (status: DealStatus) => status !== "closed" && status !== "cancelled";

// Proposition de prix du client (annonce « prix négociable » seulement) : une fourchette, par jour pour la
// location ou totale pour la vente. Le propriétaire l'accepte ou la refuse ; AgroTrucks reste l'intermédiaire.
export const PRICE_OFFER_STATUSES = ["pending", "accepted", "refused"] as const;
export type PriceOfferStatus = (typeof PRICE_OFFER_STATUSES)[number];

export type PriceOfferError = "not_negotiable" | "invalid_offer";

export function priceOfferError(offer: { min?: number; max?: number }, listing: { negotiable: boolean; listedPrice: number | null }): PriceOfferError | null {
  if (offer.min === undefined && offer.max === undefined) return null;
  if (!listing.negotiable || !listing.listedPrice) return "not_negotiable";
  const { min, max } = offer;
  if (min === undefined || max === undefined || !Number.isFinite(min) || !Number.isFinite(max)) return "invalid_offer";
  if (min <= 0 || max <= 0 || min > max || max > listing.listedPrice) return "invalid_offer";
  return null;
}

// Prix affiché de l'annonce : par jour (location) ou total (vente).
export const listedPrice = (kind: MarketplaceMode, listing: { priceDay?: number | null; salePrice?: number | null }) =>
  (kind === "rental" ? listing.priceDay : listing.salePrice) ?? null;

export const DEAL_TEXT_LIMITS = { name: 80, phone: 25, message: 1000, notes: 3000 } as const;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface DealRequestInput {
  kind: MarketplaceMode;
  clientName: string;
  clientPhone: string;
  startDate?: string;
  endDate?: string;
}

export type DealInputError = "invalid_name" | "invalid_phone" | "invalid_date";

// Contrôle du formulaire de demande (le même côté navigateur et côté serveur).
export function dealInputError(input: DealRequestInput): DealInputError | null {
  if (!input.clientName.trim()) return "invalid_name";
  if (!/^\+?[\d\s-]{7,20}$/.test(input.clientPhone.trim())) return "invalid_phone";
  if (input.kind === "rental") {
    if (!input.startDate || !ISO_DAY.test(input.startDate)) return "invalid_date";
    if (input.endDate && (!ISO_DAY.test(input.endDate) || input.endDate < input.startDate)) return "invalid_date";
  }
  return null;
}

// Nombre de jours de location, bornes comprises (null si les dates manquent).
export function rentalDays(startDate?: string, endDate?: string): number | null {
  if (!startDate || !ISO_DAY.test(startDate)) return null;
  const end = endDate && ISO_DAY.test(endDate) ? endDate : startDate;
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000) + 1;
  return days > 0 ? days : null;
}
