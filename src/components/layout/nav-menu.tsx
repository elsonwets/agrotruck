import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDown } from "~/components/ui/icons";
import { classIcons, sectionPath } from "~/components/trucks/marketplace-page";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { VEHICLE_CLASSES } from "~/shared/domain";
import type { MarketplaceMode } from "~/shared/marketplace";
import { useDetailsMenu } from "./use-details-menu";

// Menu « Location » / « Vente » de l'en-tête (ordinateur) : rubriques Camions et Engins, puis toute la rubrique.
export function MarketplaceNavMenu({ mode, className }: { mode: MarketplaceMode; className: string }) {
  const lang = useLang();
  const t = useT();
  const { pathname } = useLocation();
  const { detailsProps, summaryProps } = useDetailsMenu();
  const active = new RegExp(`^/(fr|en|pt)/${mode}(/|$)`).test(pathname);
  const item = "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-brand-50 focus-visible:bg-brand-50";

  return <details {...detailsProps} className="group relative">
    <summary {...summaryProps} className={cn(className, "flex cursor-pointer list-none items-center gap-1 [&::-webkit-details-marker]:hidden", active && "bg-brand-50 text-ink")}>
      {t.nav[mode]}<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div role="menu" aria-label={t.nav[mode]} className="absolute left-0 z-50 mt-2 w-60 rounded-[1.125rem] border border-line bg-white p-1.5 shadow-[var(--shadow-card)]">
      {VEHICLE_CLASSES.map((vehicleClass) => {
        const Icon = classIcons[vehicleClass];
        return <Link key={vehicleClass} to={sectionPath(mode, vehicleClass)} params={{ lang }} role="menuitem" className={item}
          activeProps={{ className: "font-semibold text-brand-800", "aria-current": "page" }}>
          <Icon className="size-4 text-brand-700" aria-hidden="true" />{t.nav.sections[mode][vehicleClass]}
        </Link>;
      })}
      <Link to={sectionPath(mode)} params={{ lang }} role="menuitem" activeOptions={{ exact: true }} className={cn(item, "mt-1 border-t border-line text-muted")}
        activeProps={{ className: "font-semibold text-brand-800", "aria-current": "page" }}>
        {t.nav.seeAll[mode]}
      </Link>
    </div>
  </details>;
}
