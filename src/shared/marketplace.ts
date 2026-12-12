// Location et vente encadrées par AgroTrucks : le propriétaire publie (photos, état, régions, prix) sans contact
// public ; le client envoie une demande à AgroTrucks, qui prépare le contrat et sert d'intermédiaire.
// Règles partagées par le navigateur et Convex.

import { listingClass, typesOfClass, type ListingMode, type VehicleClass, type VehicleType } from "./domain";

export type MarketplaceMode = Exclude<ListingMode, "transport">;
export const isMarketplace = (mode: ListingMode): mode is MarketplaceMode => mode !== "transport";

// Consignes de photos : de quoi juger l'état du véhicule à distance.
export const MIN_MARKETPLACE_PHOTOS = 3;
export const PHOTO_GUIDES = ["exterior", "cabin", "tyres", "meter"] as const;

export const CONDITIONS = ["excellent", "good", "fair", "needs_repair"] as const;
export type Condition = (typeof CONDITIONS)[number];

// Compteur : heures d'utilisation pour un engin, kilomètres pour un camion.
export const meterUnit = (vehicleClass: VehicleClass): "km" | "hours" => (vehicleClass === "machine" ? "hours" : "km");

export interface MarketplaceFields {
  listingMode: ListingMode;
  category: VehicleType;
  vehicleClass?: VehicleClass | null; // obligatoire en location / vente : « Camion » ou « Engin »
  photoIds: readonly unknown[];
  serviceZones: readonly string[];
  condition?: Condition;
  priceDay?: number;
  salePrice?: number;
}

export type MissingItem = "class" | "photos" | "condition" | "regions" | "price";

// Ce qui manque à une annonce de location / vente pour être complète (vide pour le transport). La catégorie
// (camion ou engin) est obligatoire et le type doit lui appartenir (pas de « pelle » dans les camions).
export function missingForMarketplace(listing: MarketplaceFields): MissingItem[] {
  if (!isMarketplace(listing.listingMode)) return [];
  const missing: MissingItem[] = [];
  if (!listing.vehicleClass || !typesOfClass(listing.vehicleClass).includes(listing.category)) missing.push("class");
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

// --- Commissions AgroTrucks (seul endroit où vivent les taux) ---
// Inscription et publication gratuites ; AgroTrucks perçoit une commission seulement quand le contrat aboutit,
// calculée sur le montant du contrat conclu (prix du transport, de la location ou de la vente).

export const COMMISSION_ACTIVITIES = ["transport", "rental_truck", "rental_machine", "sale_truck", "sale_machine"] as const;
export type CommissionActivity = (typeof COMMISSION_ACTIVITIES)[number];

export const COMMISSION_RATES: Record<CommissionActivity, number> = {
  transport: 0.10,
  rental_truck: 0.07,
  rental_machine: 0.07,
  sale_truck: 0.02,
  sale_machine: 0.02,
};

// Location / vente : le taux suit la catégorie de l'annonce (camion ou engin) ; camion si elle est inconnue.
export function commissionActivity(kind: "transport" | MarketplaceMode, vehicleClass?: VehicleClass | null): CommissionActivity {
  if (kind === "transport") return "transport";
  const machine = vehicleClass === "machine";
  return kind === "rental" ? (machine ? "rental_machine" : "rental_truck") : (machine ? "sale_machine" : "sale_truck");
}

// Catégorie d'une demande : copiée de l'annonce à la demande, sinon déduite du type (anciennes demandes).
export const dealClass = (deal: { truckClass?: VehicleClass | null; truckCategory: VehicleType }): VehicleClass =>
  listingClass({ vehicleClass: deal.truckClass, category: deal.truckCategory });

// Montant de la commission en FCFA (entier, la monnaie n'a pas de centimes) ; null sans montant de contrat.
export function commissionAmount(activity: CommissionActivity, contractAmount: number | null | undefined): number | null {
  if (!contractAmount || contractAmount <= 0 || !Number.isFinite(contractAmount)) return null;
  return Math.round(contractAmount * COMMISSION_RATES[activity]);
}

// Taux affiché, ex. « 10 % » (fr) ou « 10% » (en, pt).
export const ratePercent = (activity: CommissionActivity) => Math.round(COMMISSION_RATES[activity] * 1000) / 10;

export interface CommissionTotals { estimated: number; concluded: number }

// Totaux pour le tableau de bord admin : « conclues » = mission livrée ou demande conclue ; « estimées » = contrat
// en cours (offre retenue, mission chargée, demande contactée ou contrat préparé) avec un prix convenu.
export function commissionTotals(
  missions: { status: string; agreedPrice?: number | null; createdAt: number }[],
  deals: { status: DealStatus; kind: MarketplaceMode; truckCategory: VehicleType; truckClass?: VehicleClass | null; agreedPrice?: number | null; commission?: number | null; createdAt: number }[],
  month?: string,
): CommissionTotals {
  const inMonth = (at: number) => !month || new Date(at).toISOString().startsWith(month);
  const totals: CommissionTotals = { estimated: 0, concluded: 0 };
  for (const mission of missions) {
    if (!inMonth(mission.createdAt)) continue;
    const amount = commissionAmount("transport", mission.agreedPrice) ?? 0;
    if (mission.status === "delivered") totals.concluded += amount;
    else if (mission.status === "assigned" || mission.status === "loaded") totals.estimated += amount;
  }
  for (const deal of deals) {
    if (!inMonth(deal.createdAt)) continue;
    const amount = deal.commission ?? commissionAmount(commissionActivity(deal.kind, dealClass(deal)), deal.agreedPrice) ?? 0;
    if (deal.status === "closed") totals.concluded += amount;
    else if (deal.status === "contacted" || deal.status === "contract_ready") totals.estimated += amount;
  }
  return totals;
}

// La commission est payée par le transporteur ou le propriétaire du véhicule : elle est déduite de son prix.
// Le client paie le prix affiché, sans frais en plus.
export function ownerPayout(activity: CommissionActivity, price: number | null | undefined): { commission: number; net: number } | null {
  const commission = commissionAmount(activity, price);
  return commission === null ? null : { commission, net: price! - commission };
}

// --- Catalogue public (filtres partagés par Convex et les tests) ---

// Choix proposés dans les filtres : charge utile minimale (camions), heures d'utilisation maximales (engins).
export const CAPACITY_STEPS = [1, 3, 5, 10, 20] as const;
export const HOURS_STEPS = [1000, 3000, 5000, 10000] as const;

export interface CatalogFilters {
  listingMode?: ListingMode;
  vehicleClass?: VehicleClass;
  category?: VehicleType;
  zone?: string;
  minCapacity?: number; // tonnes, camions seulement
  maxHours?: number; // heures d'utilisation, engins seulement
}

export interface CatalogListing {
  listingMode: ListingMode;
  vehicleClass?: VehicleClass | null;
  category: VehicleType;
  zone: string;
  serviceZones: readonly string[];
  capacityTons: number;
  meter?: number | null;
}

// Une rubrique « Camions » ou « Engins » ne montre que des annonces de location / vente de cette catégorie.
export function matchesCatalog(listing: CatalogListing, filters: CatalogFilters): boolean {
  if (filters.listingMode && listing.listingMode !== filters.listingMode) return false;
  const vehicleClass = isMarketplace(listing.listingMode) ? listingClass(listing) : null;
  if (filters.vehicleClass && vehicleClass !== filters.vehicleClass) return false;
  if (filters.category && listing.category !== filters.category) return false;
  if (filters.zone && listing.zone !== filters.zone && !listing.serviceZones.includes(filters.zone)) return false;
  if (filters.minCapacity && vehicleClass !== "machine" && listing.capacityTons < filters.minCapacity) return false;
  if (filters.maxHours && vehicleClass === "machine" && (listing.meter == null || listing.meter > filters.maxHours)) return false;
  return true;
}

// --- Espace Propriétaire ---

type OwnerRequest = { status: DealStatus; offer?: { status: PriceOfferStatus } | null };

// Proposition de prix du client qui attend la réponse du propriétaire.
export const awaitsOwnerAnswer = (request: OwnerRequest) => isOpenDeal(request.status) && request.offer?.status === "pending";

// « À traiter » (compteur de la barre latérale) : demande nouvelle, ou proposition de prix sans réponse.
export const ownerToHandle = (request: OwnerRequest) => request.status === "new" || awaitsOwnerAnswer(request);
