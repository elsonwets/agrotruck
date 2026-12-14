import { Link } from "@tanstack/react-router";
import { ArrowRight, Camera, MapPin } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import { Badge } from "~/components/ui/card";
import { VehicleCover, VehicleIcon } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { isMarketplace } from "~/shared/marketplace";
import { AgroBadge, ConditionBadge, mainPrice } from "./market-parts";
import { zoneLabels } from "~/shared/zones";

export type TruckCardData = FunctionReturnType<typeof api.trucks.list>[number];

const availabilityDot = { available: "bg-[#1f9d55]", in_transit: "bg-harvest-400", maintenance: "bg-flag-500" } as const;
const MAX_GOODS = 3;

// Carte d'annonce : on choisit un camion sur la charge, la base et les régions (transport), sur le prix, l'état,
// l'année et le compteur (location / vente). Ces chiffres sont posés en grand, pas cachés dans une ligne de texte.
export function TruckCard({ truck }: { truck: TruckCardData }) {
  const lang = useLang();
  const t = useT();
  const marketplace = isMarketplace(truck.listingMode);
  const machine = truck.vehicleClass === "machine";
  const price = marketplace ? mainPrice(truck, t) : null;
  const link = { to: "/$lang/trucks/$slug", params: { lang, slug: truck.slug } } as const;

  // Trois chiffres clés, toujours au même endroit.
  const facts: [string, string][] = marketplace
    ? [
        [t.market.year, truck.year ? String(truck.year) : "—"],
        [machine ? t.market.meter.hours : t.market.meter.km, truck.meter === null ? "—" : (machine ? t.market.meterValue.hours : t.market.meterValue.km)(truck.meter)],
        machine ? [t.truck.zone, zoneLabels[truck.zone]] : [t.truck.capacity, t.common.tonnes(truck.capacityTons)],
      ]
    : [
        [t.truck.zone, zoneLabels[truck.zone]],
        [t.truck.regionsLabel, t.truck.regionsCount(Math.max(1, truck.serviceZones.length))],
        [t.truck.rating, truck.rating ? `★ ${truck.rating.overall.toLocaleString(t.locale)} (${truck.rating.count})` : t.truck.isNew],
      ];
  const goods = marketplace ? [] : truck.goods;

  return <article className="group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] hover:border-brand-200 hover:shadow-[0_2px_4px_rgba(20,32,27,0.05),0_16px_32px_rgba(20,32,27,0.10)]">
    <Link {...link} className="relative block aspect-[4/3] overflow-hidden" tabIndex={-1} aria-hidden="true">
      {truck.photoUrl
        ? <img src={truck.photoUrl} alt="" loading="lazy" decoding="async" width={640} height={480} className="size-full object-cover" />
        : <VehicleCover category={truck.category} />}
      <span className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
        <Badge className="bg-white/95 text-brand-800">{t.modes[truck.listingMode]}</Badge>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-ink">
          <span className={cn("size-2 rounded-full", availabilityDot[truck.availability])} aria-hidden="true" />{t.availability[truck.availability]}
        </span>
      </span>
      {/* Le chiffre qui décide : le prix (location / vente) ou la charge utile (transport). */}
      <span className="absolute bottom-3 left-3 rounded-2xl bg-brand-900/90 px-3 py-1.5 text-white backdrop-blur-sm">
        {marketplace
          ? <span className="block text-base font-bold leading-tight">{price ?? t.market.priceOnRequest}</span>
          : <span className="block text-xl font-bold leading-tight">{t.common.tonnes(truck.capacityTons)}</span>}
      </span>
      {truck.photoCount > 1 && <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-semibold text-white">
        <Camera className="size-3.5" aria-hidden="true" />{t.market.photoCount(truck.photoCount)}
      </span>}
    </Link>

    <div className="flex flex-1 flex-col p-5">
      <div className="flex items-center justify-between gap-3">
        {/* Location / vente : catégorie (camion ou engin) puis type, ex. « Engin · Pelle hydraulique ». */}
        <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700">
          <VehicleIcon category={truck.category} className="size-4 shrink-0" />
          <span className="truncate">{truck.vehicleClass ? `${t.classes[truck.vehicleClass].one} · ${t.categories[truck.category].label}` : t.categories[truck.category].label}</span>
        </p>
      </div>

      <h3 className="mt-2 text-lg font-semibold leading-snug text-ink">
        {/* Toute la carte est cliquable (lien étiré), sans imbriquer de liens. */}
        <Link {...link} className="after:absolute after:inset-0 hover:text-brand-700">{truck.name}</Link>
      </h3>
      {truck.ownerName
        ? <p className="mt-0.5 flex items-center gap-1 text-sm text-muted"><MapPin className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{truck.ownerName} · {truck.location || zoneLabels[truck.zone]}</span></p>
        : <div className="mt-2 flex flex-wrap gap-1.5"><ConditionBadge condition={truck.condition} /><AgroBadge short className="py-1" /></div>}

      <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-2xl bg-canvas py-3 text-center">
        {facts.map(([label, value]) => <div key={label} className="min-w-0 px-2">
          <dt className="truncate text-[11px] font-medium text-muted">{label}</dt>
          <dd className="mt-0.5 truncate text-sm font-semibold text-ink">{value}</dd>
        </div>)}
      </dl>

      {goods.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={t.truck.goods}>
        {goods.slice(0, MAX_GOODS).map((good) => <li key={good} className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-ink">{good}</li>)}
        {goods.length > MAX_GOODS && <li className="rounded-full px-1.5 py-0.5 text-xs font-medium text-muted">{t.truck.moreGoods(goods.length - MAX_GOODS)}</li>}
      </ul>}

      <p className="mt-auto flex items-center justify-end gap-1 pt-4 text-sm font-semibold text-brand-700 group-hover:text-brand-900">
        {t.truck.details}<ArrowRight className="size-4" aria-hidden="true" />
      </p>
    </div>
  </article>;
}
