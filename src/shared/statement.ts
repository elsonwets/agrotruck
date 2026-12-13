// Bilan d'un utilisateur sur une période : contrats de transport, de location et de vente qu'il a eus, ce qu'il a
// dépensé (profil Client) et ce qu'il a reçu net de la commission AgroTrucks (Transporteur, Propriétaire).
// Règles partagées par Convex (calcul) et l'interface (périodes, tri) ; aucun accès aux données ici.

import { zoneLabels, type Zone } from "./zones";
import type { VehicleClass, VehicleType } from "./domain";
import { commissionActivity, commissionAmount, dealClass, type CommissionActivity, type DealStatus, type MarketplaceMode } from "./marketplace";

export type ContractKind = "transport" | MarketplaceMode;
export type StatementRole = "client" | "transporter" | "owner";
// Conclu (transport livré, location / vente conclue), en cours (offre retenue, demande en négociation), annulé.
export type ContractState = "done" | "ongoing" | "cancelled";

export interface ContractLine {
  id: string; // mission ou demande
  userId: string; // utilisateur concerné par cette ligne
  role: StatementRole;
  kind: ContractKind;
  state: ContractState;
  at: number; // date du contrat : livraison, conclusion, annulation, sinon début
  label: string; // trajet ou véhicule
  vehicleClass: VehicleClass | null;
  vehicleType: VehicleType | null;
  amount: number | null; // prix convenu (payé par le client, brut pour le prestataire)
  commission: number | null; // prestataire seulement
  net: number | null; // prestataire seulement
}

// --- Période (jours AAAA-MM-JJ, bornes comprises ; la Guinée-Bissau est à UTC+0) ---

export interface Period { from?: string; to?: string }
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDay = (value: unknown): value is string => typeof value === "string" && ISO_DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const DAY = 86_400_000;

export function inPeriod(at: number, period: Period): boolean {
  if (period.from && at < Date.parse(`${period.from}T00:00:00Z`)) return false;
  if (period.to && at >= Date.parse(`${period.to}T00:00:00Z`) + DAY) return false;
  return true;
}

export const PERIOD_PRESETS = ["thisMonth", "lastMonth", "thisYear", "all"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
const day = (date: Date) => date.toISOString().slice(0, 10);

export function presetPeriod(preset: PeriodPreset, now = Date.now()): Period {
  const today = new Date(now);
  const year = today.getUTCFullYear(), month = today.getUTCMonth();
  if (preset === "thisMonth") return { from: day(new Date(Date.UTC(year, month, 1))), to: day(new Date(Date.UTC(year, month + 1, 0))) };
  if (preset === "lastMonth") return { from: day(new Date(Date.UTC(year, month - 1, 1))), to: day(new Date(Date.UTC(year, month, 0))) };
  if (preset === "thisYear") return { from: `${year}-01-01`, to: `${year}-12-31` };
  return {};
}

export const presetOf = (period: Period, now = Date.now()): PeriodPreset | null =>
  PERIOD_PRESETS.find((preset) => { const other = presetPeriod(preset, now); return other.from === period.from && other.to === period.to; }) ?? null;

// --- Contrats → lignes ---

export interface MissionLike {
  _id: string;
  _creationTime: number;
  producerId: string;
  transporterId?: string;
  status: string;
  events: { type: string; at: number }[];
  agreedPrice?: number;
  commission?: number; // enregistrée (offre retenue, admin) ; sinon 10 % du prix convenu
  pickupZone: Zone;
  dropoffZone: Zone;
}

// Mission : une ligne pour le client (prix payé) et une pour le transporteur (brut − 10 % = net). Une mission sans
// transporteur (en attente, ou annulée avant toute offre retenue) n'est pas un contrat.
export function missionLines(mission: MissionLike): ContractLine[] {
  if (!mission.transporterId || mission.status === "pending") return [];
  const state: ContractState = mission.status === "delivered" ? "done" : mission.status === "cancelled" ? "cancelled" : "ongoing";
  const eventAt = (type: string) => mission.events.find((event) => event.type === type)?.at;
  const at = (state === "done" ? eventAt("delivered") : state === "cancelled" ? eventAt("cancelled") : eventAt("assigned")) ?? mission._creationTime;
  const amount = mission.agreedPrice ?? null;
  const commission = mission.commission ?? commissionAmount("transport", amount);
  const base = { id: mission._id, kind: "transport" as const, state, at, label: `${zoneLabels[mission.pickupZone]} → ${zoneLabels[mission.dropoffZone]}`, vehicleClass: null, vehicleType: null, amount };
  return [
    { ...base, userId: mission.producerId, role: "client", commission: null, net: null },
    { ...base, userId: mission.transporterId, role: "transporter", commission, net: amount !== null && commission !== null ? amount - commission : null },
  ];
}

export interface DealLike {
  _id: string;
  _creationTime: number;
  ownerId: string;
  kind: MarketplaceMode;
  status: DealStatus;
  history: { status: DealStatus; at: number }[];
  truckName: string;
  truckCategory: VehicleType;
  truckClass?: VehicleClass | null;
  agreedPrice?: number;
  commission?: number;
}

// Demande de location / vente : une ligne pour le client (s'il a un compte) et une pour le propriétaire. Une demande
// encore « nouvelle », ou annulée sans avoir été traitée, n'est pas un contrat. Commission : celle enregistrée par
// l'admin, sinon la grille (catégorie camion / engin).
export function dealLines(deal: DealLike, clientUserId: string | null): ContractLine[] {
  const treated = deal.history.some((step) => step.status !== "new" && step.status !== "cancelled");
  if (deal.status === "new" || (deal.status === "cancelled" && !treated)) return [];
  const state: ContractState = deal.status === "closed" ? "done" : deal.status === "cancelled" ? "cancelled" : "ongoing";
  const at = [...deal.history].reverse().find((step) => step.status === deal.status)?.at ?? deal._creationTime;
  const vehicleClass = dealClass(deal);
  const amount = deal.agreedPrice ?? null;
  const commission = deal.commission ?? commissionAmount(commissionActivity(deal.kind, vehicleClass), amount);
  const base = { id: deal._id, kind: deal.kind, state, at, label: deal.truckName, vehicleClass, vehicleType: deal.truckCategory, amount };
  return [
    ...(clientUserId ? [{ ...base, userId: clientUserId, role: "client" as const, commission: null, net: null }] : []),
    { ...base, userId: deal.ownerId, role: "owner", commission, net: amount !== null && commission !== null ? amount - commission : null },
  ];
}

// --- Bilan ---

type OwnerActivity = Exclude<CommissionActivity, "transport">;
export const OWNER_ACTIVITIES: readonly OwnerActivity[] = ["rental_truck", "rental_machine", "sale_truck", "sale_machine"];

interface Money { count: number; gross: number; commission: number; net: number }
const money = (): Money => ({ count: 0, gross: 0, commission: 0, net: 0 });

export interface Statement {
  client: { count: number; spent: number; byKind: Record<ContractKind, { count: number; amount: number }>; missing: number };
  transporter: Money & { missing: number };
  owner: Money & { byActivity: Record<OwnerActivity, Money>; missing: number };
  received: number; // net reçu (transporteur + propriétaire)
  balance: number; // reçu net − dépensé
  ongoing: { count: number; amount: number };
  cancelled: { count: number };
  missing: number; // contrats conclus sans prix convenu (non comptés dans les montants)
  lines: ContractLine[]; // tous les contrats de la période, les plus récents d'abord
}

const add = (target: Money, line: ContractLine) => {
  target.count++;
  target.gross += line.amount ?? 0;
  target.commission += line.commission ?? 0;
  target.net += line.net ?? 0;
};

// Seuls les contrats conclus comptent dans les montants ; en cours et annulés sont comptés à part.
export function summarize(all: ContractLine[], period: Period): Statement {
  const lines = all.filter((line) => inPeriod(line.at, period)).sort((a, b) => b.at - a.at);
  const result: Statement = {
    client: { count: 0, spent: 0, byKind: { transport: { count: 0, amount: 0 }, rental: { count: 0, amount: 0 }, sale: { count: 0, amount: 0 } }, missing: 0 },
    transporter: { ...money(), missing: 0 },
    owner: { ...money(), byActivity: { rental_truck: money(), rental_machine: money(), sale_truck: money(), sale_machine: money() }, missing: 0 },
    received: 0, balance: 0, ongoing: { count: 0, amount: 0 }, cancelled: { count: 0 }, missing: 0, lines,
  };
  for (const line of lines) {
    if (line.state === "cancelled") { result.cancelled.count++; continue; }
    if (line.state === "ongoing") { result.ongoing.count++; result.ongoing.amount += line.amount ?? 0; continue; }
    const missing = line.amount === null;
    if (missing) result.missing++;
    if (line.role === "client") {
      result.client.count++;
      result.client.byKind[line.kind].count++;
      result.client.byKind[line.kind].amount += line.amount ?? 0;
      result.client.spent += line.amount ?? 0;
      if (missing) result.client.missing++;
    } else if (line.role === "transporter") {
      add(result.transporter, line);
      if (missing) result.transporter.missing++;
    } else {
      add(result.owner, line);
      add(result.owner.byActivity[commissionActivity(line.kind as MarketplaceMode, line.vehicleClass) as OwnerActivity], line);
      if (missing) result.owner.missing++;
    }
  }
  result.received = result.transporter.net + result.owner.net;
  result.balance = result.received - result.client.spent;
  return result;
}

// Tableau de bord admin : commissions du mois, à la date de conclusion des contrats (livraison, demande conclue).
// « Conclues » = contrats conclus ; « estimées » = contrats en cours (offre retenue, demande en négociation).
export interface CommissionTotals { estimated: number; concluded: number }
export function commissionTotals(lines: ContractLine[], month?: string): CommissionTotals {
  const totals: CommissionTotals = { estimated: 0, concluded: 0 };
  for (const line of lines) {
    if (line.role === "client" || (month && !new Date(line.at).toISOString().startsWith(month))) continue;
    if (line.state === "done") totals.concluded += line.commission ?? 0;
    else if (line.state === "ongoing") totals.estimated += line.commission ?? 0;
  }
  return totals;
}

// Tri du détail : par date ou par montant.
export type StatementSort = "date" | "amount";
export function sortLines(lines: ContractLine[], sort: StatementSort, direction: "asc" | "desc"): ContractLine[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...lines].sort((a, b) => sign * (sort === "date" ? a.at - b.at : (a.amount ?? -1) - (b.amount ?? -1)));
}
