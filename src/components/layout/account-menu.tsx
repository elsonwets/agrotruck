import { Link } from "@tanstack/react-router";
import { ChevronDown, LayoutDashboard, LogOut, UserRound } from "~/components/ui/icons";
import { useLang, useT } from "~/lib/i18n";
import { homePath, useSession } from "~/lib/session";
import { useDetailsMenu } from "./use-details-menu";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";
}

export function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-brand-800 font-semibold text-white ${size === "lg" ? "size-11 text-sm" : "size-8 text-xs"}`}>{initials(name)}</span>;
}

// Menu du compte connecté : espace, profil, déconnexion.
export function AccountMenu() {
  const { session, signOut, space } = useSession();
  const lang = useLang();
  const t = useT();
  const { detailsProps, summaryProps, close } = useDetailsMenu();
  if (!session) return null;
  const item = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-ink hover:bg-brand-50 focus-visible:bg-brand-50";

  return <details {...detailsProps} className="group relative">
    <summary {...summaryProps} className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-line bg-white py-1 pl-1 pr-2.5 hover:border-brand-200 [&::-webkit-details-marker]:hidden" aria-label={`${t.nav.account} — ${session.displayName}`}>
      <Avatar name={session.displayName} />
      <span className="hidden max-w-32 truncate text-sm font-semibold xl:inline">{session.displayName}</span>
      <ChevronDown className="size-4 text-muted" aria-hidden="true" />
    </summary>
    <div role="menu" aria-label={t.nav.account} className="absolute right-0 z-50 mt-2 w-60 rounded-[1.125rem] border border-line bg-white p-1.5 shadow-[var(--shadow-card)]">
      <p role="presentation" className="px-3 pb-2 pt-1.5 text-xs text-muted"><span className="block truncate text-sm font-semibold text-ink xl:hidden">{session.displayName}</span>{t.roles[space ?? session.role]}</p>
      <Link to={homePath[space ?? session.role]} params={{ lang }} role="menuitem" className={item}><LayoutDashboard className="size-4 text-brand-700" aria-hidden="true" />{t.nav.mySpace}</Link>
      <Link to="/$lang/profile" params={{ lang }} role="menuitem" className={item}><UserRound className="size-4 text-brand-700" aria-hidden="true" />{t.nav.profile}</Link>
      <div role="separator" className="my-1 h-px bg-line" />
      <button type="button" role="menuitem" onClick={() => { close(); void signOut(lang); }} className={`${item} text-[#a3201b] hover:bg-flag-50`}><LogOut className="size-4" aria-hidden="true" />{t.nav.logout}</button>
    </div>
  </details>;
}
