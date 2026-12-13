import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { ThreadDetails } from "~/components/messages/thread-view";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { Badge, Card, CardsSkeleton, EmptyState, PageTitle } from "~/components/ui/card";
import { dealTone } from "~/components/trucks/market-parts";
import { VehicleIcon } from "~/components/vehicle-icon";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { Handshake } from "lucide-react";


export const Route = createFileRoute("/$lang/producer/requests")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["producer"]}><ClientRequests /></SessionGate>,
});

// Espace Client : demandes de location / d'achat envoyées à AgroTrucks, leur statut et la réponse du propriétaire.
function ClientRequests() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const requests = useQuery(api.deals.mine, { token });
  const browse = <div className="flex flex-wrap justify-center gap-2">
    <Link to="/$lang/rental" params={{ lang }} className={buttonClass("primary")}>{t.client.browse}</Link>
    <Link to="/$lang/sale" params={{ lang }} className={buttonClass("secondary")}>{t.client.browseSale}</Link>
  </div>;

  return <>
    <PageTitle title={t.client.requestsTitle} intro={t.client.requestsIntro} />
    <div className="mt-6 grid gap-3">
      {requests?.map((request) => (
        <Card key={request._id} className="flex flex-wrap gap-4 p-4">
          <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700">
            {request.photoUrl ? <img src={request.photoUrl} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleIcon category={request.truckCategory} className="size-8" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand">{t.modes[request.kind]}</Badge>
              <Badge tone={dealTone[request.status]}>{t.market.status[request.status]}</Badge>
            </div>
            <p className="mt-1.5 font-semibold">
              {request.slug
                ? <Link to="/$lang/trucks/$slug" params={{ lang, slug: request.slug }} className="hover:text-brand-700">{request.truckName}</Link>
                : <>{request.truckName} <span className="text-sm font-normal text-muted">({t.client.listingGone})</span></>}
            </p>
            <p className="text-sm text-muted">
              {t.market.received(t.common.date(request.createdAt))}
              {request.startDate && ` · ${t.market.period} : ${t.common.day(request.startDate)}${request.endDate ? ` → ${t.common.day(request.endDate)}` : ""}`}
            </p>
            {request.offer && <p className="mt-2 text-sm">
              <span className="font-semibold">{t.client.yourOffer} :</span> {t.owner.offerRange(t.common.price(request.offer.min), t.common.price(request.offer.max))} {t.owner.offerUnit[request.kind]}
              {" — "}<span className={request.offer.status === "accepted" ? "font-semibold text-brand-700" : request.offer.status === "refused" ? "font-semibold text-[#a3201b]" : "text-muted"}>{t.client.offerStatus[request.offer.status]}</span>
            </p>}
            {request.agreedPrice !== null && <p className="mt-1 text-sm"><span className="font-semibold">{t.client.agreedPrice} :</span> {t.common.price(request.agreedPrice)}</p>}
          </div>
          <div className="w-full"><ThreadDetails title={t.messages.withAgro} target={{ dealId: request._id, side: "client" }} /></div>
        </Card>
      ))}
      {requests === undefined && <CardsSkeleton label={t.common.loading} />}
      {requests?.length === 0 && <EmptyState icon={Handshake} title={t.client.noRequests} action={browse} />}
    </div>
  </>;
}
