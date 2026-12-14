import { Link, useLocation } from "@tanstack/react-router";
import { CircleQuestionMark } from "~/components/ui/icons";
import { useLang, useT } from "~/lib/i18n";
import { useDetailsMenu } from "./use-details-menu";

const helpLinks = [
  ["/$lang/how-it-works", "howItWorks"],
  ["/$lang/pricing", "pricing"],
  ["/$lang/about", "about"],
] as const;

// Bouton « ? » de l'en-tête : regroupe les pages d'information (fonctionnement, tarifs, à propos).
export function HelpMenu() {
  const lang = useLang();
  const t = useT();
  const { pathname } = useLocation();
  const { detailsProps, summaryProps } = useDetailsMenu();
  const onHelpPage = /^\/(fr|en|pt)\/(how-it-works|pricing|about)\/?$/.test(pathname);

  return <details {...detailsProps} className="group relative">
    <summary {...summaryProps} aria-label={t.nav.help} title={t.nav.help}
      className={`grid size-10 cursor-pointer list-none place-items-center rounded-xl border text-brand-700 sm:size-11 lg:size-10 hover:border-brand-200 group-open:border-brand-200 group-open:bg-brand-50 [&::-webkit-details-marker]:hidden ${onHelpPage ? "border-brand-200 bg-brand-50" : "border-line bg-white"}`}>
      <CircleQuestionMark className="size-5" aria-hidden="true" />
    </summary>
    <div role="menu" aria-label={t.nav.help} className="absolute right-0 z-50 mt-2 w-56 rounded-[1.125rem] border border-line bg-white p-1.5 shadow-[var(--shadow-card)]">
      {helpLinks.map(([to, key]) => (
        <Link key={to} to={to} params={{ lang }} role="menuitem" activeOptions={{ exact: true }}
          className="flex items-center rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-brand-50 focus-visible:bg-brand-50"
          activeProps={{ className: "font-semibold text-brand-800", "aria-current": "page" }}>
          {t.nav[key]}
        </Link>
      ))}
    </div>
  </details>;
}
