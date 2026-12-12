import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { CircleAlert, Plus } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ThreadDetails } from "~/components/messages/thread-view";
import { SessionGate } from "~/components/session-gate";
import { ConditionBadge, dealTone, mainPrice, PayoutLine } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card, EmptyState, PageTitle, Tabs } from "~/components/ui/card";
import { FormMessage } from "~/components/ui/form";
import { VehicleIcon } from "~/components/vehicle-icon";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { VEHICLE_CLASSES, type VehicleClass } from "~/shared/domain";
import { commissionActivity, isOpenDeal } from "~/shared/marketplace";
import { zoneLabels } from "~/shared/zones";

export const Route = createFileRoute("/$lang/owner/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><OwnerHome /></SessionGate>,
});

// Espace Propriétaire : ses annonces de location / vente et les demandes qu'AgroTrucks lui amène (sans les
// coordonnées des clients), avec les propositions de prix à accepter ou refuser.
function OwnerHome() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const allListings = useQuery(api.trucks.mine, { token, scope: "marketplace" });
  const allRequests = useQuery(api.deals.ownerSummary, { token });
  // Filtre Camions / Engins : annonces et demandes de la catégorie choisie.
  const [filter, setFilter] = useState<"all" | VehicleClass>("all");
  const listings = filter === "all" ? allListings : allListings?.filter((truck) => truck.vehicleClass === filter);
  const requests = filter === "all" ? allRequests : allRequests?.filter((request) => request.truckClass === filter);
  const count = (value: "all" | VehicleClass) => (value === "all" ? allListings?.length : allListings?.filter((truck) => truck.vehicleClass === value).length) ?? "…";
  const filterOptions = [["all", `${t.catalog.allTab} (${count("all")})`] as const, ...VEHICLE_CLASSES.map((value) => [value, `${t.classes[value].label} (${count(value)})`] as const)];
  const add = <Link to="/$lang/owner/listings/new" params={{ lang }} className={buttonClass("primary", "lg")}><Plus aria-hidden="true" />{t.owner.addListing}</Link>;
  const incomplete = listings?.filter((truck) => truck.missing.length) ?? [];
  const open = requests?.filter((request) => isOpenDeal(request.status)) ?? [];
  const offers = requests?.filter((request) => request.offer?.status === "pending" && isOpenDeal(request.status)) ?? [];

  return <>
    <PageTitle title={t.owner.title} intro={t.owner.intro} actions={add} />

    <div className="mt-6 grid grid-cols-3 gap-3">
      {([[t.owner.statsListings, listings?.length], [t.owner.statsOpen, open.length], [t.owner.statsOffers, offers.length]] as const).map(([label, value]) => (
        <Card key={label} className="p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
          <p className="mt-2 text-2xl font-bold text-brand-800 sm:text-3xl">{listings === undefined ? "…" : value}</p>
        </Card>
      ))}
    </div>

    {incomplete.length > 0 && <p className="mt-4 flex gap-2 rounded-2xl border border-harvest-300 bg-harvest-100 p-4 text-sm font-semibold">
      <CircleAlert className="size-5 shrink-0 text-harvest-700" aria-hidden="true" />{t.market.completeBanner(incomplete.length)}
    </p>}

    <div className="mt-6"><Tabs label={t.catalog.tabsLabel} value={filter} options={filterOptions} onChange={setFilter} /></div>

    {offers.length > 0 && <section className="mt-8" aria-labelledby="offers-title">
      <h2 id="offers-title" className="text-lg font-semibold">{t.owner.offerTitle}</h2>
      <div className="mt-3 grid gap-3">{offers.map((request) => <RequestRow key={request._id} request={request} />)}</div>
    </section>}

    <section className="mt-8" aria-labelledby="listings-title">
      <h2 id="listings-title" className="sr-only">{t.owner.title}</h2>
      <div className="grid gap-3">
        {listings?.map((truck) => {
          const mine = requests?.filter((request) => request.truckId === truck._id) ?? [];
          const price = mainPrice({ ...truck, priceDay: truck.priceDay ?? null, priceWeek: truck.priceWeek ?? null, priceMonth: truck.priceMonth ?? null, salePrice: truck.salePrice ?? null, negotiable: truck.negotiable ?? false }, t);
          return <Card key={truck._id} className="grid gap-4 p-4 sm:grid-cols-[auto_1fr_auto] sm:items-center">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700">
              {truck.photoUrls[0] ? <img src={truck.photoUrls[0]} alt="" className="size-full object-cover" /> : <VehicleIcon category={truck.category} className="size-8" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="brand">{t.modes[truck.listingMode]}</Badge>
                {truck.vehicleClass && <Badge tone="outline">{t.classes[truck.vehicleClass].one}</Badge>}
                <ConditionBadge condition={truck.condition ?? null} />
                {truck.hidden ? <Badge tone="danger">{t.transporter.hidden}</Badge> : <Badge tone="success">{t.transporter.published}</Badge>}
              </div>
              <p className="mt-1.5 font-semibold">{truck.name}</p>
              <p className="text-sm text-muted">{t.categories[truck.category].label} · {zoneLabels[truck.zone]} · {price ?? t.market.priceOnRequest} · {t.market.photoCount(truck.photoIds.length)}</p>
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                <span className="font-semibold">{mine.length ? t.market.requests(mine.length) : t.market.noRequests}</span>
                {mine.slice(0, 6).map((request) => <Badge key={request._id} tone={dealTone[request.status]}>{t.market.status[request.status]}</Badge>)}
              </p>
              {truck.listingMode !== "transport" && <PayoutLine className="mt-2" activity={commissionActivity(truck.listingMode, truck.vehicleClass)}
                price={truck.listingMode === "sale" ? truck.salePrice : truck.priceDay} />}
              {truck.missing.length > 0 && <p className="mt-2 text-sm text-harvest-700"><strong>{t.market.completeTitle}</strong> — {t.market.completeText(truck.missing.map((item) => t.market.missing[item]).join(", "))}</p>}
            </div>
            <div className="flex flex-wrap gap-2 sm:flex-col">
              <Link to="/$lang/owner/listings/$truckId" params={{ lang, truckId: truck._id }} className={buttonClass(truck.missing.length ? "harvest" : "secondary", "sm")}>
                {truck.missing.length ? t.market.completeCta : t.common.edit}
              </Link>
              {!truck.hidden && <Link to="/$lang/trucks/$slug" params={{ lang, slug: truck.slug }} className={buttonClass("ghost", "sm")}>{t.transporter.viewListing}</Link>}
            </div>
          </Card>;
        })}
        {listings === undefined && <p className="text-muted">{t.common.loading}</p>}
        {listings?.length === 0 && <EmptyState title={t.owner.noListings} action={add} />}
      </div>
    </section>

    <section className="mt-10" aria-labelledby="requests-title">
      <h2 id="requests-title" className="text-lg font-semibold">{t.owner.requestsTitle}</h2>
      <p className="mt-1 text-sm text-muted">{t.owner.requestsIntro}</p>
      <div className="mt-3 grid gap-3">
        {requests?.map((request) => <RequestRow key={request._id} request={request} />)}
        {requests?.length === 0 && <p className="rounded-2xl border border-dashed border-line bg-white p-5 text-center text-muted">{t.owner.noRequests}</p>}
      </div>
    </section>
  </>;
}

type OwnerRequest = NonNullable<ReturnType<typeof useQuery<typeof api.deals.ownerSummary>>>[number];

function RequestRow({ request }: { request: OwnerRequest }) {
  const t = useT();
  const token = useToken();
  const answer = useMutation(api.deals.answerOffer);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const respond = async (requestId: Id<"dealRequests">, accept: boolean) => {
    setBusy(true);
    setError(null);
    try { await answer({ token, requestId, accept }); } catch (reason) { setError(errorMessage(reason, t)); } finally { setBusy(false); }
  };
  const { offer } = request;
  return <Card className="p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="flex flex-wrap items-center gap-1.5 font-semibold">{request.truckName}
          <Badge tone="outline">{t.classes[request.truckClass].one}</Badge><Badge tone="brand">{t.modes[request.kind]}</Badge>
        </p>
        <p className="text-sm text-muted">
          {t.owner.received(t.common.date(request.createdAt))}
          {request.startDate && ` · ${t.market.period} : ${t.common.day(request.startDate)}${request.endDate ? ` → ${t.common.day(request.endDate)}` : ""}`}
        </p>
      </div>
      <Badge tone={dealTone[request.status]}>{t.market.status[request.status]}</Badge>
    </div>
    {offer && <div className="mt-3 rounded-xl bg-canvas p-3">
      <p className="text-sm"><span className="font-semibold">{t.owner.offerTitle} :</span> {t.owner.offerRange(t.common.price(offer.min), t.common.price(offer.max))} {t.owner.offerUnit[request.kind]}</p>
      <p className="mt-1 text-sm text-muted">{t.owner.offerStatus[offer.status]}</p>
      {offer.status === "pending" && isOpenDeal(request.status) && <>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void respond(request._id, true)}>{t.owner.accept}</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void respond(request._id, false)}>{t.owner.refuse}</Button>
        </div>
        <p className="mt-2 text-xs text-muted">{t.owner.offerHint}</p>
      </>}
      {error && <div className="mt-2"><FormMessage>{error}</FormMessage></div>}
    </div>}
    <div className="mt-3"><ThreadDetails title={t.messages.withAgro} target={{ dealId: request._id, side: "owner" }} /></div>
  </Card>;
}
