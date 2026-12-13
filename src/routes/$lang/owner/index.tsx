import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ChevronRight, CircleAlert, HandCoins, Inbox, KeyRound, MessageSquare, Plus, Receipt, UserRound } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { Card, CardsSkeleton, PageTitle } from "~/components/ui/card";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useSession, useToken } from "~/lib/session";
import { awaitsOwnerAnswer, ownerToHandle } from "~/shared/marketplace";

export const Route = createFileRoute("/$lang/owner/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><OwnerHome /></SessionGate>,
});

// Accueil de l'espace Propriétaire : quelques chiffres, ce qu'il y a à faire maintenant, des raccourcis.
// Les annonces et les demandes ont chacune leur page (une page = une tâche).
function OwnerHome() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { session } = useSession();
  const listings = useQuery(api.trucks.mine, { token, scope: "marketplace" });
  const requests = useQuery(api.deals.ownerSummary, { token });
  const unread = useQuery(api.messages.unread, { token });
  const loading = listings === undefined || requests === undefined;

  const add = <Link to="/$lang/owner/listings/new" params={{ lang }} className={buttonClass("primary", "lg")}><Plus aria-hidden="true" />{t.space.ownerTabs.add}</Link>;
  const online = listings?.filter((truck) => !truck.hidden && !truck.missing.length).length ?? 0;
  const incomplete = listings?.filter((truck) => truck.missing.length) ?? [];
  const toHandle = requests?.filter(ownerToHandle).length ?? 0;
  const offers = requests?.filter(awaitsOwnerAnswer).length ?? 0;
  const fresh = requests?.filter((request) => request.status === "new").length ?? 0;
  const messages = unread?.owner ?? 0;

  const stats = [
    { label: t.owner.statsOnline, value: online, to: "/$lang/owner/listings" as const, icon: KeyRound },
    { label: t.owner.statsToHandle, value: toHandle, to: "/$lang/owner/requests" as const, icon: Inbox, highlight: toHandle > 0 },
    { label: t.owner.statsMessages, value: messages, to: "/$lang/messages" as const, icon: MessageSquare, highlight: messages > 0 },
  ];
  const todo = [
    offers > 0 && { text: t.owner.todoOffers(offers), to: "/$lang/owner/requests" as const, icon: HandCoins, urgent: true },
    fresh > 0 && { text: t.owner.todoNew(fresh), to: "/$lang/owner/requests" as const, icon: Inbox },
    incomplete.length > 0 && { text: t.owner.todoIncomplete(incomplete.length), to: "/$lang/owner/listings" as const, icon: CircleAlert, urgent: true },
    messages > 0 && { text: t.owner.todoMessages(messages), to: "/$lang/messages" as const, icon: MessageSquare },
  ].filter((item) => item !== false);
  const shortcuts = [
    { label: t.space.ownerTabs.add, to: "/$lang/owner/listings/new" as const, icon: Plus },
    { label: t.space.ownerTabs.listings, to: "/$lang/owner/listings" as const, icon: KeyRound },
    { label: t.space.ownerTabs.requests, to: "/$lang/owner/requests" as const, icon: Inbox },
    { label: t.nav.pricing, to: "/$lang/pricing" as const, icon: Receipt },
    { label: t.nav.profile, to: "/$lang/profile" as const, icon: UserRound },
  ];

  return <>
    <PageTitle title={t.owner.dashboardTitle(session?.displayName ?? "")} intro={t.owner.dashboardIntro} actions={listings?.length ? add : undefined} />

    {loading && <CardsSkeleton label={t.common.loading} className="mt-6" />}

    {/* Aucune annonce : une seule chose à faire, publier. */}
    {listings?.length === 0 && <Card className="mt-6 flex flex-col items-start gap-4 p-6 sm:p-8">
      <span className="grid size-14 place-items-center rounded-2xl bg-harvest-100 text-harvest-700"><KeyRound className="size-7" aria-hidden="true" /></span>
      <div>
        <h2 className="text-xl font-bold">{t.owner.firstListingTitle}</h2>
        <p className="mt-1 max-w-xl text-muted">{t.owner.firstListingText}</p>
      </div>
      {add}
    </Card>}

    {!loading && <>
      <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-4">
        {stats.map((stat) => (
          <Link key={stat.label} to={stat.to} params={{ lang }}
            className={cn("rounded-[var(--radius-card)] border bg-white p-3 shadow-[var(--shadow-card)] hover:border-brand-200 sm:p-5", stat.highlight ? "border-harvest-300" : "border-line")}>
            <stat.icon className={cn("size-5", stat.highlight ? "text-harvest-700" : "text-brand-700")} aria-hidden="true" />
            <p className="mt-2 text-3xl font-bold text-brand-900">{stat.value}</p>
            <p className="mt-0.5 text-xs font-semibold leading-tight text-muted sm:text-sm">{stat.label}</p>
          </Link>
        ))}
      </div>

      <section className="mt-8" aria-labelledby="todo-title">
        <h2 id="todo-title" className="text-lg font-semibold">{t.owner.todoTitle}</h2>
        {todo.length
          ? <ul className="mt-3 grid gap-2">
              {todo.map((item) => (
                <li key={item.text}>
                  <Link to={item.to} params={{ lang }} className={cn("flex min-h-14 items-center gap-3 rounded-2xl border bg-white px-4 py-3 font-semibold hover:border-brand-200",
                    item.urgent ? "border-harvest-300" : "border-line")}>
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", item.urgent ? "bg-harvest-100 text-harvest-700" : "bg-brand-50 text-brand-700")}>
                      <item.icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="flex-1">{item.text}</span>
                    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          : <p className="mt-3 rounded-2xl border border-dashed border-line bg-white p-5 text-muted">{t.owner.todoNone}</p>}
      </section>

      <section className="mt-8" aria-labelledby="shortcuts-title">
        <h2 id="shortcuts-title" className="text-lg font-semibold">{t.owner.shortcutsTitle}</h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {shortcuts.map((item) => (
            <li key={item.label}>
              <Link to={item.to} params={{ lang }} className="flex h-full min-h-14 items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-semibold hover:border-brand-200 hover:bg-brand-50">
                <item.icon className="size-5 shrink-0 text-brand-700" aria-hidden="true" />{item.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>}
  </>;
}
