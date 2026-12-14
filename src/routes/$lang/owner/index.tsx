import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowRight, ChevronRight, Plus } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { FleetCard } from "~/components/owner/parts";
import { Card, CardsSkeleton, SpaceBanner } from "~/components/ui/card";
import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useSession, useToken } from "~/lib/session";
import { awaitsOwnerAnswer } from "~/shared/marketplace";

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
  const incomplete = listings?.filter((truck) => truck.missing.length) ?? [];
  const offers = requests?.filter(awaitsOwnerAnswer).length ?? 0;
  const fresh = requests?.filter((request) => request.status === "new").length ?? 0;
  const messages = unread?.owner ?? 0;

  const todo = [
    offers > 0 && { text: t.owner.todoOffers(offers), to: "/$lang/owner/requests" as const, art: "argent" as ArtName, urgent: true },
    fresh > 0 && { text: t.owner.todoNew(fresh), to: "/$lang/owner/requests" as const, art: "contrat" as ArtName },
    incomplete.length > 0 && { text: t.owner.todoIncomplete(incomplete.length), to: "/$lang/owner/listings" as const, art: "loupe" as ArtName, urgent: true },
    messages > 0 && { text: t.owner.todoMessages(messages), to: "/$lang/messages" as const, art: "telephone" as ArtName },
  ].filter((item) => item !== false);
  return <>
    <SpaceBanner image="owner" title={t.owner.dashboardTitle(session?.displayName ?? "")} intro={t.owner.dashboardIntro} actions={listings?.length ? add : undefined} />

    {loading && <CardsSkeleton label={t.common.loading} className="mt-6" />}

    {/* Aucune annonce : une seule chose à faire, publier. */}
    {listings?.length === 0 && <Card className="mt-6 flex flex-col items-start gap-4 p-6 sm:p-8">
      <span className="dawn-tile grid size-24 place-items-center rounded-in-6"><VehicleArt name="cles" className="size-20" /></span>
      <div>
        <h2 className="text-xl font-bold">{t.owner.firstListingTitle}</h2>
        <p className="mt-1 max-w-xl text-muted">{t.owner.firstListingText}</p>
      </div>
      {add}
    </Card>}

    {!loading && <>
      {/* À faire : une seule liste groupée (demandes, offres, annonces à compléter, messages), comme une liste
          réglages : rangées séparées par un filet dans un même bloc, au lieu de chiffres et de tâches qui se répètent. */}
      <section className="mt-8" aria-labelledby="todo-title">
        <h2 id="todo-title" className="text-lg font-semibold">{t.owner.todoTitle}</h2>
        <Card className="mt-3 overflow-hidden">
          {todo.length
            ? <ul className="divide-y divide-line">
                {todo.map((item) => (
                  <li key={item.text}>
                    <Link to={item.to} params={{ lang }} className="flex min-h-16 items-center gap-4 p-4 font-semibold hover:bg-brand-50/60">
                      <span className={cn("grid size-12 shrink-0 place-items-center rounded-in-4", item.urgent ? "bg-harvest-100" : "dawn-tile")}>
                        <VehicleArt name={item.art} className="size-10" />
                      </span>
                      <span className="flex-1">{item.text}</span>
                      {item.urgent && <span className="size-2.5 shrink-0 rounded-full bg-harvest-400" aria-hidden="true" />}
                      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            : <p className="flex items-center gap-4 p-4 text-muted"><span className="dawn-tile grid size-12 shrink-0 place-items-center rounded-in-4"><VehicleArt name="cles" className="size-10" /></span>{t.owner.todoNone}</p>}
        </Card>
      </section>

      {/* Ma flotte : chaque annonce en carte, pour passer de la vue d'ensemble à la fiche. */}
      {listings && listings.length > 0 && <section className="mt-10" aria-labelledby="fleet-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="fleet-title" className="text-lg font-semibold">{t.owner.fleetTitle} <span className="font-normal text-muted">({listings.length})</span></h2>
          <Link to="/$lang/owner/listings" params={{ lang }} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-900">{t.owner.fleetAll}<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </div>
        <ul className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {listings.slice(0, 6).map((truck) => <li key={truck._id}><FleetCard truck={truck} requests={(requests ?? []).filter((request) => request.truckId === truck._id)} /></li>)}
        </ul>
      </section>}
    </>}
  </>;
}
