import { Link } from "@tanstack/react-router";
import { Camera, MapPin } from "~/components/ui/icons";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import { VehicleCover, VehicleIcon } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { isMarketplace } from "~/shared/marketplace";
import { mainPrice } from "./market-parts";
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
        [t.truck.rating, truck.rating ? `${truck.rating.overall.toLocaleString(t.locale)} / 5 (${truck.rating.count})` : t.truck.isNew],
      ];
  const goods = marketplace ? [] : truck.goods;
  const shownGoods = goods.slice(0, MAX_GOODS).join(", ") + (goods.length > MAX_GOODS ? ` ${t.truck.moreGoods(goods.length - MAX_GOODS)}` : "");
  // Sous le titre : qui et où (transport), ou l'état et où (location / vente).
  const subtitle = truck.ownerName
    ? `${truck.ownerName} · ${truck.location || zoneLabels[truck.zone]}`
    : [truck.condition && t.market.conditionBadge(t.market.conditions[truck.condition]), zoneLabels[truck.zone]].filter(Boolean).join(" · ");

  // Une seule surface : photo bord à bord, puis le texte. Pas de pastille qui répète la rubrique (« Transport »,
  // « Location ») ni « Disponible » sur chaque carte : on ne signale la disponibilité que quand elle manque.
  return <article className="group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] hover:border-brand-200 hover:shadow-[0_2px_4px_rgba(20,32,27,0.05),0_16px_32px_rgba(20,32,27,0.10)]">
    <Link {...link} className="relative block aspect-[4/3] overflow-hidden" tabIndex={-1} aria-hidden="true">
      {truck.photoUrl
        ? <img src={truck.photoUrl} alt="" loading="lazy" decoding="async" width={640} height={480} className="size-full object-cover" />
        : <VehicleCover category={truck.category} />}
      {truck.availability !== "available" && <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-ink">
        <span className={cn("size-2 rounded-full", availabilityDot[truck.availability])} aria-hidden="true" />{t.availability[truck.availability]}
      </span>}
      {/* Le chiffre qui décide : le prix (location / vente) ou la charge utile (transport). */}
      <span className="absolute bottom-3 left-3 rounded-full bg-brand-900/90 px-3.5 py-1.5 font-bold leading-tight text-white backdrop-blur-sm">
        {marketplace ? <span className="text-base">{price ?? t.market.priceOnRequest}</span> : <span className="text-xl">{t.common.tonnes(truck.capacityTons)}</span>}
      </span>
      {truck.photoCount > 1 && <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-semibold text-white">
        <Camera className="size-3.5" aria-hidden="true" />{t.market.photoCount(truck.photoCount)}
      </span>}
    </Link>

    <div className="flex flex-1 flex-col p-5">
      <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700">
        <VehicleIcon category={truck.category} className="size-4 shrink-0" /><span className="truncate">{t.categories[truck.category].label}</span>
      </p>
      <h3 className="mt-1.5 text-lg font-semibold leading-snug text-ink">
        {/* Toute la carte est cliquable (lien étiré), sans imbriquer de liens. */}
        <Link {...link} className="after:absolute after:inset-0 hover:text-brand-700">{truck.name}</Link>
      </h3>
      {subtitle && <p className="mt-0.5 flex items-center gap-1 text-sm text-muted"><MapPin className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{subtitle}</span></p>}

      {/* Chiffres clés à plat, séparés par un filet : pas de boîte dans la carte. */}
      <span className="min-h-4 flex-1" aria-hidden="true" />
      <dl className="grid grid-cols-3 divide-x divide-line border-t border-line pt-4">
        {facts.map(([label, value], index) => <div key={label} className={cn("min-w-0", index === 0 ? "pr-3" : "px-3")}>
          <dt className="truncate text-xs text-muted">{label}</dt>
          <dd className="mt-0.5 truncate text-sm font-semibold text-ink">{value}</dd>
        </div>)}
      </dl>
      {shownGoods && <p className="mt-3 truncate text-sm text-muted"><span className="font-medium text-ink">{t.truck.goods} :</span> {shownGoods}</p>}
    </div>
  </article>;
}
