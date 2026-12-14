import { ShieldCheck } from "~/components/ui/icons";
import { Badge } from "~/components/ui/card";
import type { Dict } from "~/i18n";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import type { ListingMode } from "~/shared/domain";
import { ownerPayout, ratePercent, type CommissionActivity, type Condition, type DealStatus } from "~/shared/marketplace";

export const dealTone: Record<DealStatus, "harvest" | "brand" | "success" | "danger" | "neutral"> = {
  new: "harvest", contacted: "brand", contract_ready: "brand", closed: "success", cancelled: "neutral",
};

// Éléments communs des annonces de location / vente (catalogue, fiche, espace du propriétaire, admin).

export interface MarketPrices {
  listingMode: ListingMode;
  priceDay: number | null;
  priceWeek: number | null;
  priceMonth: number | null;
  salePrice: number | null;
  negotiable: boolean;
}

// Prix principal : « 45 000 FCFA / jour » ou « 9 500 000 FCFA ».
export function mainPrice(listing: MarketPrices, t: Dict): string | null {
  if (listing.listingMode === "rental") return listing.priceDay ? t.market.perDay(t.common.price(listing.priceDay)) : null;
  if (listing.listingMode === "sale") return listing.salePrice ? t.common.price(listing.salePrice) : null;
  return null;
}

// Tarifs secondaires (semaine, mois) ou mention « négociable ».
export function secondaryPrices(listing: MarketPrices, t: Dict): string[] {
  if (listing.listingMode === "rental") {
    return [
      listing.priceWeek ? t.market.perWeek(t.common.price(listing.priceWeek)) : null,
      listing.priceMonth ? t.market.perMonth(t.common.price(listing.priceMonth)) : null,
      listing.priceDay ? (listing.negotiable ? t.market.negotiable : t.market.fixedPrice) : null,
    ].filter((value): value is string => Boolean(value));
  }
  if (listing.listingMode === "sale" && listing.salePrice) return [listing.negotiable ? t.market.negotiable : t.market.fixedPrice];
  return [];
}

const conditionTone: Record<Condition, "success" | "brand" | "harvest" | "danger"> = {
  excellent: "success", good: "brand", fair: "harvest", needs_repair: "danger",
};

export function ConditionBadge({ condition, className }: { condition: Condition | null; className?: string }) {
  const t = useT();
  if (!condition) return null;
  return <Badge tone={conditionTone[condition]} className={className}>{t.market.conditionBadge(t.market.conditions[condition])}</Badge>;
}

// « Location / vente encadrée par AgroTrucks · contrat » : une ligne de texte avec son bouclier, pas une pastille.
export function AgroBadge({ short, className }: { short?: boolean; className?: string }) {
  const t = useT();
  return <p className={cn("flex items-center gap-2 text-sm font-semibold text-brand-800", className)}>
    <ShieldCheck className="size-5 shrink-0 text-brand-700" aria-hidden="true" />{short ? t.market.badgeShort : t.market.badge}
  </p>;
}

// Les 3 étapes de la location / vente encadrée, en tête des pages Location et Vente.
export function MarketplaceSteps() {
  const t = useT();
  return <div className="mt-8 rounded-[var(--radius-card)] border border-line bg-white p-5 sm:p-6">
    <AgroBadge className="text-base" />
    <ol className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
      {t.market.catalogSteps.map((step, index) => (
        <li key={step} className="flex items-center gap-3 text-sm font-semibold text-ink">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-harvest-100 text-sm font-bold text-harvest-700">{index + 1}</span>{step}
        </li>
      ))}
    </ol>
  </div>;
}

// Côté propriétaire / transporteur : prix demandé − commission AgroTrucks = ce qu'il reçoit (grille partagée).
// `commission` : valeur enregistrée sur le contrat (ex. mission dont l'admin a modifié la commission).
export function PayoutLine({ activity, price, commission, className }: { activity: CommissionActivity; price: number | null | undefined; commission?: number | null; className?: string }) {
  const t = useT();
  const split = ownerPayout(activity, price, commission);
  if (!split || !price) return null;
  const rate = commission === undefined || commission === null ? ratePercent(activity) : Math.round((commission / price) * 1000) / 10;
  return <div className={cn("rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-900", className)}>
    <p className="font-semibold">{t.market.payout(t.common.price(price), t.pricing.rate(rate), t.common.price(split.commission), t.common.price(split.net))}</p>
    <p className="text-xs text-brand-800">{t.market.payoutHint}</p>
  </div>;
}
