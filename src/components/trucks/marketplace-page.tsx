import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Tractor, Truck } from "~/components/ui/icons";
import { buttonClass } from "~/components/ui/button";
import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { CLASS_SECTIONS, VEHICLE_CLASSES, type VehicleClass } from "~/shared/domain";
import type { MarketplaceMode } from "~/shared/marketplace";
import { Catalog, catalogQuery, type CatalogSearch } from "./catalog";
import { MarketplaceSteps } from "./market-parts";
import { TruckCard } from "./truck-card";

// Pages publiques de la location et de la vente : /rental (les deux rubriques), /rental/trucks, /rental/machinery,
// et de même pour /sale. Chaque rubrique a ses types et ses filtres (charge utile ou heures d'utilisation).

export const classIcons = { truck: Truck, machine: Tractor } as const satisfies Record<VehicleClass, unknown>;
// Dessins des rubriques : le camion pour les camions, le tracteur pour les engins.
export const classArt = { truck: "camion", machine: "tracteur" } as const satisfies Record<VehicleClass, ArtName>;

const OVERVIEW_SIZE = 3;

// Chemin d'une rubrique, pour les liens typés du routeur.
export const sectionPath = (mode: MarketplaceMode, vehicleClass?: VehicleClass) => {
  if (!vehicleClass) return mode === "rental" ? "/$lang/rental" as const : "/$lang/sale" as const;
  const section = CLASS_SECTIONS[vehicleClass];
  if (mode === "rental") return section === "trucks" ? "/$lang/rental/trucks" as const : "/$lang/rental/machinery" as const;
  return section === "trucks" ? "/$lang/sale/trucks" as const : "/$lang/sale/machinery" as const;
};

// Requêtes à pré-charger côté serveur pour une page.
export const marketplaceQueries = (mode: MarketplaceMode, vehicleClass: VehicleClass | undefined, search: CatalogSearch) =>
  vehicleClass
    ? [catalogQuery(search, { mode, vehicleClass })]
    : VEHICLE_CLASSES.map((value) => catalogQuery({}, { mode, vehicleClass: value }));

// Onglets « Tout · Camions · Engins » : des liens, chaque rubrique a son URL partageable.
function ClassTabs({ mode, current }: { mode: MarketplaceMode; current?: VehicleClass }) {
  const lang = useLang();
  const t = useT();
  const tabs = [[undefined, t.catalog.allTab], ...VEHICLE_CLASSES.map((value) => [value, t.classes[value].label] as const)] as const;
  return <nav aria-label={t.catalog.tabsLabel} className="scroll-row mt-8 inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-white p-1">
    {tabs.map(([value, label]) => {
      const active = value === current;
      const Icon = value ? classIcons[value] : null;
      return <Link key={label} to={sectionPath(mode, value)} params={{ lang }} aria-current={active ? "page" : undefined}
        className={cn("inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold sm:px-5",
          active ? "bg-brand-800 text-white" : "text-muted hover:bg-brand-50 hover:text-ink")}>
        {Icon && <Icon className="size-4" aria-hidden="true" />}{label}
      </Link>;
    })}
  </nav>;
}

// Aperçu d'une rubrique sur /rental ou /sale : quelques annonces et le lien vers toute la rubrique.
function SectionPreview({ mode, vehicleClass }: { mode: MarketplaceMode; vehicleClass: VehicleClass }) {
  const lang = useLang();
  const t = useT();
  const { data: trucks } = useSuspenseQuery(catalogQuery({}, { mode, vehicleClass }));
  const titleId = `section-${vehicleClass}`;
  // Une section à plat (titre + grille) : les cartes d'annonces ne sont pas posées dans une autre carte.
  return <section aria-labelledby={titleId} className="border-t border-line pt-8 first:border-t-0 first:pt-0">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex gap-4">
        <span className="dawn-tile grid size-16 shrink-0 place-items-center rounded-2xl"><VehicleArt name={classArt[vehicleClass]} className="size-14" /></span>
        <div>
          <h2 id={titleId} className="text-xl font-bold text-ink">{t.nav.sections[mode][vehicleClass]}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t.catalog.sectionText[mode][vehicleClass]}</p>
        </div>
      </div>
      <Link to={sectionPath(mode, vehicleClass)} params={{ lang }} className={buttonClass("secondary", "sm", "whitespace-nowrap")}>
        {t.catalog.seeSection[vehicleClass]} ({trucks.length})<ArrowRight aria-hidden="true" />
      </Link>
    </div>
    <div className="mt-5">
      {trucks.length
        ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{trucks.slice(0, OVERVIEW_SIZE).map((truck) => <TruckCard key={truck._id} truck={truck} />)}</div>
        : <p className="rounded-2xl border border-dashed border-line p-5 text-center text-muted">{t.catalog.sectionEmpty[vehicleClass]}</p>}
    </div>
  </section>;
}

export function MarketplacePage({ mode, vehicleClass, search }: { mode: MarketplaceMode; vehicleClass?: VehicleClass; search: CatalogSearch }) {
  const lang = useLang();
  const t = useT();
  return <div className="container-page py-12">
    <header className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
      <div className="max-w-3xl">
      <p className={cn("text-xs font-semibold uppercase tracking-wider", mode === "rental" ? "text-harvest-700" : "text-flag-500")}>
        {vehicleClass ? <Link to={sectionPath(mode)} params={{ lang }} className="hover:underline">{t.nav[mode]}</Link> : t.nav[mode]}
        {vehicleClass && <span aria-hidden="true"> · {t.classes[vehicleClass].label}</span>}
      </p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
        {vehicleClass ? t.nav.sections[mode][vehicleClass] : mode === "rental" ? t.catalog.rentalTitle : t.catalog.saleTitle}
      </h1>
      <p className="mt-3 text-lg text-muted">{vehicleClass ? t.catalog.sectionText[mode][vehicleClass] : mode === "rental" ? t.catalog.rentalText : t.catalog.saleText}</p>
      </div>
      <span className="dawn-tile hidden h-48 w-72 place-items-center rounded-[var(--radius-card)] md:grid">
        <VehicleArt name={vehicleClass ? classArt[vehicleClass] : mode === "rental" ? "camionnette" : "tracteur"} className="h-40 w-auto drop-shadow-[0_12px_14px_rgba(122,74,36,0.18)]" eager />
      </span>
    </header>
    <ClassTabs mode={mode} current={vehicleClass} />
    <MarketplaceSteps />
    {vehicleClass
      ? <div className="mt-10"><Catalog search={search} lock={{ mode, vehicleClass }} /></div>
      : <div className="mt-10 grid gap-10">{VEHICLE_CLASSES.map((value) => <SectionPreview key={value} mode={mode} vehicleClass={value} />)}</div>}
    <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-[var(--radius-card)] bg-brand-800 p-6 text-white sm:flex-row sm:items-center">
      <p className="text-lg font-semibold">{t.catalog.ownerCta}</p>
      <Link to="/$lang/signup" params={{ lang }} search={{ profile: "owner" }} className={buttonClass("harvest")}>{t.catalog.ownerCtaButton}</Link>
    </div>
  </div>;
}
