import { Check } from "lucide-react";
import { VehicleIcon } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import { VEHICLE_CATEGORIES, type VehicleType } from "~/shared/domain";

// « Choisissez le type de véhicule » : par défaut les 5 types du transport, le camion d'abord. En location / vente,
// les types de la catégorie choisie (camions ou engins). Défilement horizontal sur mobile.
export function CategoryPicker<T extends VehicleType>({ value, onChange, types = VEHICLE_CATEGORIES as readonly VehicleType[] as readonly T[], title, hint }: {
  value?: T;
  onChange: (value: T | undefined) => void;
  types?: readonly T[];
  title?: string;
  hint?: string;
}) {
  const t = useT();
  return <section aria-labelledby="category-title">
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 id="category-title" className="text-xl font-bold text-ink">{title ?? t.home.categoriesTitle}</h2>
        <p className="mt-1 text-sm text-muted">{hint ?? t.home.categoriesHint}</p>
      </div>
      {value && <button type="button" onClick={() => onChange(undefined)} className="text-sm font-semibold text-brand-700 hover:underline">{t.home.resetFilters}</button>}
    </div>
    <ul className={cn("scroll-row -mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:overflow-visible sm:px-0",
      types.length === 5 ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
      {types.map((category) => {
        const selected = value === category;
        return <li key={category} className="min-w-[9.5rem] snap-start sm:min-w-0"><button type="button" aria-pressed={selected} onClick={() => onChange(selected ? undefined : category)}
          className={cn("relative flex size-full flex-col items-start gap-3 rounded-2xl border bg-white p-4 text-left",
            selected ? "border-brand-800 ring-2 ring-brand-800" : "border-line hover:border-brand-200")}>
          <span className={cn("grid size-12 place-items-center rounded-xl", selected ? "bg-brand-800 text-white" : "bg-brand-50 text-brand-800")}>
            <VehicleIcon category={category} className="size-7" strokeWidth={1.7} />
          </span>
          <span>
            <span className="block font-semibold text-ink">{t.categories[category].label}</span>
            <span className="mt-0.5 block text-xs leading-snug text-muted">{t.categories[category].hint}</span>
          </span>
          {selected && <Check className="absolute right-3 top-3 size-5 text-brand-800" aria-hidden="true" />}
        </button></li>;
      })}
    </ul>
  </section>;
}
