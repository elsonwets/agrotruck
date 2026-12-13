import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import { api } from "../../../convex/_generated/api";
import { buttonClass } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/card";
import { Select } from "~/components/ui/form";
import { useLang, useT } from "~/lib/i18n";
import { isVehicleCategory, isVehicleType, LISTING_MODES, typesOfClass, type ListingMode, type VehicleClass, type VehicleType } from "~/shared/domain";
import { CAPACITY_STEPS, HOURS_STEPS } from "~/shared/marketplace";
import { isZone, zones, type Zone } from "~/shared/zones";
import { CategoryPicker } from "./category-picker";
import { TruckCard } from "./truck-card";
import { SearchX } from "lucide-react";

export interface CatalogSearch { category?: VehicleType; zone?: Zone; mode?: ListingMode; minCapacity?: number; maxHours?: number }

// Rubrique figée par la page : mode (location / vente) et catégorie (camions / engins).
export interface CatalogLock { mode?: ListingMode; vehicleClass?: VehicleClass }

const step = <T extends number>(steps: readonly T[], value: unknown): T | undefined => steps.find((item) => item === Number(value));

// Paramètres d'URL du catalogue (partageables et lus au rendu serveur).
export function validateCatalogSearch(search: Record<string, unknown>): CatalogSearch {
  return {
    category: isVehicleType(search.category) ? search.category : undefined,
    zone: isZone(search.zone) ? search.zone : undefined,
    mode: LISTING_MODES.includes(search.mode as ListingMode) ? (search.mode as ListingMode) : undefined,
    minCapacity: step(CAPACITY_STEPS, search.minCapacity),
    maxHours: step(HOURS_STEPS, search.maxHours),
  };
}

export const catalogQuery = (search: CatalogSearch, lock: CatalogLock = {}) => {
  const vehicleClass = lock.vehicleClass;
  return convexQuery(api.trucks.list, {
    // Un type d'une autre catégorie (lien ancien ou modifié à la main) est ignoré.
    category: search.category && (!vehicleClass || typesOfClass(vehicleClass).includes(search.category)) ? search.category : undefined,
    zone: search.zone,
    listingMode: lock.mode ?? search.mode,
    vehicleClass,
    minCapacity: vehicleClass === "truck" ? search.minCapacity : undefined,
    maxHours: vehicleClass === "machine" ? search.maxHours : undefined,
  });
};

// `pageSize` : nombre d'annonces affichées d'abord (page légère sur réseau faible), puis « Voir plus ».
export function Catalog({ search, lock = {}, pageSize = 12 }: { search: CatalogSearch; lock?: CatalogLock; pageSize?: number }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const { data: trucks } = useSuspenseQuery(catalogQuery(search, lock));
  const update = (patch: Partial<CatalogSearch>) =>
    void navigate({ to: ".", search: (current: CatalogSearch) => ({ ...current, ...patch }), replace: true, resetScroll: false });
  const { vehicleClass } = lock;
  const [shown, setShown] = useState(pageSize);
  const marketMode = lock.mode === "rental" || lock.mode === "sale" ? lock.mode : undefined;

  return <div className="grid gap-10">
    {vehicleClass
      ? <CategoryPicker types={typesOfClass(vehicleClass)} value={search.category} onChange={(category) => update({ category })}
          title={t.catalog.typeTitle[vehicleClass]} />
      : <CategoryPicker value={search.category && isVehicleCategory(search.category) ? search.category : undefined} onChange={(category) => update({ category })} />}

    <section aria-labelledby="catalog-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="catalog-title" className="text-xl font-bold text-ink">{vehicleClass && marketMode ? t.nav.sections[marketMode][vehicleClass] : t.home.catalogTitle}</h2>
          <p className="mt-1 text-sm text-muted" aria-live="polite">{t.home.results(trucks.length)}</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-none sm:grid-flow-col">
          <label className="text-sm font-semibold">
            <span className="sr-only">{t.home.filterZone}</span>
            <Select value={search.zone ?? ""} onChange={(event) => update({ zone: (event.target.value || undefined) as Zone | undefined })} className="sm:w-52">
              <option value="">{t.home.allZones}</option>
              {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
            </Select>
          </label>
          {/* Filtres propres à la rubrique : charge utile (camions), heures d'utilisation (engins). */}
          {vehicleClass === "truck" && <label className="text-sm font-semibold">
            <span className="sr-only">{t.catalog.minCapacity}</span>
            <Select value={search.minCapacity ?? ""} onChange={(event) => update({ minCapacity: step(CAPACITY_STEPS, event.target.value) })} className="sm:w-48">
              <option value="">{t.catalog.anyCapacity}</option>
              {CAPACITY_STEPS.map((tons) => <option key={tons} value={tons}>{t.catalog.capacityOption(tons)}</option>)}
            </Select>
          </label>}
          {vehicleClass === "machine" && <label className="text-sm font-semibold">
            <span className="sr-only">{t.catalog.maxHours}</span>
            <Select value={search.maxHours ?? ""} onChange={(event) => update({ maxHours: step(HOURS_STEPS, event.target.value) })} className="sm:w-48">
              <option value="">{t.catalog.anyHours}</option>
              {HOURS_STEPS.map((hours) => <option key={hours} value={hours}>{t.catalog.hoursOption(hours)}</option>)}
            </Select>
          </label>}
          {!lock.mode && <label className="text-sm font-semibold">
            <span className="sr-only">{t.home.filterMode}</span>
            <Select value={search.mode ?? ""} onChange={(event) => update({ mode: (event.target.value || undefined) as ListingMode | undefined })} className="sm:w-48">
              <option value="">{t.home.allModes}</option>
              {LISTING_MODES.map((mode) => <option key={mode} value={mode}>{t.modes[mode]}</option>)}
            </Select>
          </label>}
        </div>
      </div>

      <div className="mt-6">
        {trucks.length
          ? <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{trucks.slice(0, shown).map((truck) => <TruckCard key={truck._id} truck={truck} />)}</div>
              {trucks.length > shown && <div className="mt-6 text-center">
                <button type="button" onClick={() => setShown(shown + pageSize)} className={buttonClass("secondary", "lg")}>{t.catalog.showMore(trucks.length - shown)}</button>
              </div>}
            </>
          : marketMode
          ? <EmptyState icon={SearchX} title={t.catalog.emptyTitle} text={t.catalog.emptyText}
              action={<Link to="/$lang/signup" params={{ lang }} search={{ profile: "owner" }} className={buttonClass("secondary")}>{t.catalog.ownerCtaButton}</Link>} />
          : <EmptyState icon={SearchX} title={t.home.emptyTitle} text={t.home.emptyText}
              action={<Link to="/$lang/producer/new" params={{ lang }} search={{ category: search.category && isVehicleCategory(search.category) ? search.category : undefined }} className={buttonClass("primary")}>{t.home.emptyCta}</Link>} />}
      </div>
    </section>
  </div>;
}
