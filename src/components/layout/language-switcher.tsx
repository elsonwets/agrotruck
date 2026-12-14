import { useLocation } from "@tanstack/react-router";
import { Check, Globe } from "~/components/ui/icons";
import { LANGS } from "~/shared/domain";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { useDetailsMenu } from "./use-details-menu";

// Même page dans une autre langue : on remplace seulement le premier segment de l'URL.
export function LanguageSwitcher({ align = "right" }: { align?: "left" | "right" }) {
  const lang = useLang();
  const t = useT();
  const { pathname, searchStr } = useLocation();
  const { detailsProps, summaryProps } = useDetailsMenu();
  const hrefFor = (other: string) => `/${other}${pathname.replace(/^\/(fr|en|pt)(?=\/|$)/, "")}${searchStr}`;

  return <details {...detailsProps} className="group relative">
    <summary {...summaryProps} className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink hover:border-brand-200 [&::-webkit-details-marker]:hidden" aria-label={t.nav.language}>
      <Globe className="hidden size-4 text-brand-700 min-[400px]:block" aria-hidden="true" />
      {lang.toUpperCase()}
    </summary>
    <div role="menu" aria-label={t.nav.language} className={`absolute ${align === "left" ? "left-0" : "right-0"} z-50 mt-2 w-44 rounded-[1.125rem] border border-line bg-white p-1.5 shadow-[var(--shadow-card)]`}>
      {LANGS.map((other) => (
        <a key={other} href={hrefFor(other)} role="menuitem" hrefLang={other} lang={other} aria-current={other === lang ? "true" : undefined}
          className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-ink hover:bg-brand-50 focus-visible:bg-brand-50">
          <span><strong className="mr-2 text-xs text-brand-700">{other.toUpperCase()}</strong>{dictFor(other).langName}</span>
          {other === lang && <Check className="size-4 text-brand-700" aria-hidden="true" />}
        </a>
      ))}
    </div>
  </details>;
}
