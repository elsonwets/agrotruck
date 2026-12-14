import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import {
  Bell, ChartColumn, CirclePlus, ClipboardList, Inbox, MessageSquare, ExternalLink, Handshake, KeyRound, LayoutDashboard, LogOut, Map as MapIcon, Menu, Package, Route, Search, Tags, Truck, UserRound, Users, X,
} from "~/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { homePath, spacesOf, useSession, type Space } from "~/lib/session";
import { PROFILES } from "~/shared/domain";
import { ownerToHandle } from "~/shared/marketplace";
import { Avatar } from "./account-menu";
import { Brand } from "./brand";
import { LanguageSwitcher } from "./language-switcher";

type Item = { to: string; label: string; icon: typeof Package; exact?: boolean; badge?: number; badgeLabel?: (count: number) => string };

const spaceIcon: Record<Space, typeof Package> = { producer: Package, transporter: Truck, owner: KeyRound, admin: LayoutDashboard };

// Navigation de chaque espace (profil d'activité ou administration).
function useItems(space: Space): Item[] {
  const t = useT();
  const { session, token } = useSession();
  // « Ma flotte » et « Conducteurs » : seulement pour un transporteur avec 2 véhicules de transport ou plus.
  const access = useQuery(api.fleet.access, space === "transporter" && token ? { token } : "skip");
  const unread = useQuery(api.messages.unread, token ? { token } : "skip");
  // Espace Propriétaire : compteur des demandes à traiter (nouvelles ou proposition de prix sans réponse).
  const ownerRequests = useQuery(api.deals.ownerSummary, space === "owner" && token ? { token } : "skip");
  const profile = { to: "/$lang/profile", label: t.nav.profile, icon: UserRound };
  const messages = { to: "/$lang/messages", label: t.messages.title, icon: MessageSquare, badge: unread?.[space] ?? 0 };
  // « Mon bilan » : commun aux profils (un seul bilan pour le compte, tous profils confondus).
  const statement = { to: "/$lang/statement", label: t.statement.navLabel, icon: ChartColumn };
  if (!session) return [];
  const items: Record<Space, Item[]> = {
    producer: [
      { to: "/$lang/producer", label: t.space.producerTabs.missions, icon: Package, exact: true },
      { to: "/$lang/producer/new", label: t.space.producerTabs.new, icon: CirclePlus },
      { to: "/$lang/producer/requests", label: t.space.producerTabs.requests, icon: Handshake },
      messages,
      statement,
      profile,
    ],
    transporter: [
      { to: "/$lang/transporter", label: t.space.transporterTabs.available, icon: Search, exact: true },
      { to: "/$lang/transporter/missions", label: t.space.transporterTabs.assigned, icon: Route },
      messages,
      { to: "/$lang/transporter/trucks", label: t.space.transporterTabs.trucks, icon: Truck },
      ...(access?.fleet ? [
        { to: "/$lang/transporter/fleet", label: t.space.transporterTabs.fleet, icon: MapIcon },
        { to: "/$lang/transporter/drivers", label: t.space.transporterTabs.drivers, icon: Users },
      ] : []),
      statement,
      profile,
    ],
    owner: [
      { to: "/$lang/owner", label: t.space.ownerTabs.home, icon: LayoutDashboard, exact: true },
      { to: "/$lang/owner/listings", label: t.space.ownerTabs.listings, icon: KeyRound },
      { to: "/$lang/owner/requests", label: t.space.ownerTabs.requests, icon: Inbox, badge: ownerRequests?.filter(ownerToHandle).length ?? 0, badgeLabel: (count: number) => `${count} — ${t.owner.statsToHandle}` },
      messages,
      { to: "/$lang/owner/listings/new", label: t.space.ownerTabs.add, icon: CirclePlus },
      statement,
      profile,
    ],
    admin: [
      { to: "/$lang/admin", label: t.space.adminTabs.dashboard, icon: LayoutDashboard, exact: true },
      { to: "/$lang/admin/missions", label: t.space.adminTabs.missions, icon: ClipboardList },
      { to: "/$lang/admin/deals", label: t.space.adminTabs.deals, icon: Handshake },
      messages,
      { to: "/$lang/admin/users", label: t.space.adminTabs.users, icon: Users },
      { to: "/$lang/admin/trucks", label: t.space.adminTabs.trucks, icon: Tags },
      { to: "/$lang/admin/statements", label: t.space.adminTabs.statements, icon: ChartColumn },
      profile,
    ],
  };
  return items[space];
}

// Choix de l'espace quand le compte a plusieurs profils, et « Ajouter une activité ».
function SpaceSwitcher({ onDone }: { onDone?: () => void }) {
  const lang = useLang();
  const t = useT();
  const navigate = useNavigate();
  const { session, space, setSpace } = useSession();
  if (!session || session.role === "admin") return null;
  const spaces = spacesOf(session);
  const missing = PROFILES.filter((profile) => !spaces.includes(profile));
  return <div className="grid gap-1">
    <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">{t.profiles.switchLabel}</p>
    {spaces.length > 1 && spaces.map((other) => {
      const Icon = spaceIcon[other];
      return <button key={other} type="button" aria-pressed={other === space}
        onClick={() => { setSpace(other); onDone?.(); void navigate({ to: homePath[other], params: { lang } }); }}
        className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold", other === space ? "bg-harvest-100 text-brand-900" : "text-ink hover:bg-brand-50")}>
        <Icon className="size-5 shrink-0 text-brand-700" aria-hidden="true" />{t.roles[other]}
      </button>;
    })}
    {spaces.length === 1 && <p className="flex min-h-11 items-center gap-3 px-3 text-sm font-semibold">{(() => { const Icon = spaceIcon[spaces[0]!]; return <Icon className="size-5 text-brand-700" aria-hidden="true" />; })()}{t.roles[spaces[0]!]}</p>}
    {missing.length > 0 && <Link to="/$lang/add-activity" params={{ lang }} onClick={onDone}
      className="flex min-h-11 items-center gap-3 rounded-xl border border-dashed border-brand-200 px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
      <CirclePlus className="size-5 shrink-0" aria-hidden="true" />{t.profiles.addActivity}
    </Link>}
  </div>;
}

function NavList({ items, onDone }: { items: Item[]; onDone?: () => void }) {
  const lang = useLang();
  const t = useT();
  return <ul className="grid gap-1">
    {items.map((item) => (
      <li key={item.to}>
        <Link to={item.to} params={{ lang }} onClick={onDone} activeOptions={{ exact: item.exact ?? false, includeSearch: false }}
          className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-brand-50 hover:text-ink"
          activeProps={{ className: "bg-brand-800 !text-white hover:!bg-brand-800", "aria-current": "page" }}>
          <item.icon className="size-5 shrink-0" aria-hidden="true" /><span className="flex-1">{item.label}</span>
          {item.badge ? <span className="grid min-w-6 place-items-center rounded-full bg-harvest-400 px-1.5 text-xs font-bold text-ink" aria-label={item.badgeLabel ? item.badgeLabel(item.badge) : t.messages.unread(item.badge)}>{item.badge}</span> : null}
        </Link>
      </li>
    ))}
  </ul>;
}

// Mise en page de l'espace connecté : pas d'en-tête public. Ordinateur : barre latérale + barre du haut légère ;
// mobile : barre du haut + navigation en bas (4 raccourcis + « Menu »).
export function SpaceShell({ space, children }: { space: Space; children: React.ReactNode }) {
  const lang = useLang();
  const t = useT();
  const { session, signOut, setSpace, space: current } = useSession();
  const items = useItems(space);
  const unreadTotal = items.find((item) => item.to === "/$lang/messages")?.badge ?? 0;
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { if (space !== current) setSpace(space); }, [space, current, setSpace]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- le menu mobile se ferme à chaque changement de page
  useEffect(() => setMenu(false), [pathname]);
  if (!session) return null;

  const viewSite = <Link to="/$lang" params={{ lang }} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-brand-50 hover:text-ink">
    <ExternalLink className="size-5 shrink-0" aria-hidden="true" />{t.space.viewSite}
  </Link>;
  const logout = <button type="button" onClick={() => void signOut(lang)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-[#a3201b] hover:bg-flag-50">
    <LogOut className="size-5 shrink-0" aria-hidden="true" />{t.nav.logout}
  </button>;

  return <div className="min-h-dvh bg-canvas lg:pl-64 print:bg-white print:pl-0">
    <aside data-print-hidden className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-white lg:flex">
      <div className="brand-stripe" />
      <div className="flex h-16 items-center px-5"><Brand /></div>
      <nav aria-label={t.nav.mySpace} className="flex-1 overflow-y-auto px-3 pb-4">
        <SpaceSwitcher />
        <div className="my-4 h-px bg-line" />
        <NavList items={items} />
      </nav>
      <div className="grid gap-1 border-t border-line p-3">{viewSite}{logout}</div>
    </aside>

    <div data-print-hidden className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur-sm">
      <div className="brand-stripe lg:hidden" />
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:h-16 lg:px-8">
        <div className="lg:hidden"><Brand /></div>
        <p className="hidden items-center gap-2 text-sm font-semibold text-muted lg:flex">
          {(() => { const Icon = spaceIcon[space]; return <Icon className="size-4 text-brand-700" aria-hidden="true" />; })()}{t.roles[space]}
        </p>
        <div className="flex items-center gap-2">
          <Link to="/$lang/messages" params={{ lang }} aria-label={`${t.messages.title}${unreadTotal ? ` — ${t.messages.unread(unreadTotal)}` : ""}`}
            className="relative grid size-10 place-items-center rounded-xl border border-line bg-white text-brand-700 hover:border-brand-200">
            <Bell className="size-5" aria-hidden="true" />
            {unreadTotal > 0 && <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-flag-500 px-1 text-[11px] font-bold text-white">{unreadTotal}</span>}
          </Link>
          <LanguageSwitcher />
          <Link to="/$lang/profile" params={{ lang }} className="flex min-h-10 items-center gap-2 rounded-xl border border-line bg-white py-1 pl-1 pr-1 sm:pr-3 hover:border-brand-200" aria-label={`${t.nav.profile} — ${session.displayName}`}>
            <Avatar name={session.displayName} />
            <span className="hidden max-w-36 truncate text-sm font-semibold sm:inline">{session.displayName}</span>
          </Link>
        </div>
      </div>
    </div>

    <div className="px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8"><div className="mx-auto max-w-6xl">{children}</div></div>

    <nav data-print-hidden aria-label={t.nav.mySpace} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-5">
        {items.filter((item) => item.to !== "/$lang/profile").slice(0, 4).map((item) => (
          <li key={item.to}>
            <Link to={item.to} params={{ lang }} activeOptions={{ exact: item.exact ?? false, includeSearch: false }}
              className="flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-center text-[11px] font-semibold leading-tight text-muted"
              activeProps={{ className: "!text-brand-800", "aria-current": "page" }}>
              <span className="relative"><item.icon className="size-5" aria-hidden="true" />
                {item.badge ? <span className="absolute -right-2.5 -top-1.5 grid min-w-4 place-items-center rounded-full bg-flag-500 px-1 text-[10px] font-bold text-white">{item.badge}</span> : null}</span>
              <span className="line-clamp-2">{item.label}</span>
            </Link>
          </li>
        ))}
        <li className="col-start-5">
          <button type="button" onClick={() => setMenu(true)} aria-expanded={menu} aria-controls="space-menu"
            className="flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
            <Menu className="size-5" aria-hidden="true" />{t.space.menu}
          </button>
        </li>
      </ul>
    </nav>

    {menu && <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t.space.menu}>
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label={t.nav.closeMenu} onClick={() => setMenu(false)} />
      <div id="space-menu" className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-semibold">{session.displayName}</p>
          <button type="button" onClick={() => setMenu(false)} aria-label={t.nav.closeMenu} className="grid size-10 place-items-center rounded-xl border border-line"><X className="size-5" aria-hidden="true" /></button>
        </div>
        <SpaceSwitcher onDone={() => setMenu(false)} />
        <div className="my-3 h-px bg-line" />
        <NavList items={items} onDone={() => setMenu(false)} />
        <div className="my-3 h-px bg-line" />
        {viewSite}{logout}
      </div>
    </div>}
  </div>;
}
