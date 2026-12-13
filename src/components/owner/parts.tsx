import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CircleAlert, ExternalLink, Inbox, Pencil } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ThreadDetails } from "~/components/messages/thread-view";
import { dealTone, mainPrice } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card } from "~/components/ui/card";
import { FormMessage } from "~/components/ui/form";
import { VehicleIcon } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { useToken } from "~/lib/session";
import { awaitsOwnerAnswer, commissionActivity, ownerPayout, ratePercent } from "~/shared/marketplace";
import { zoneLabels } from "~/shared/zones";

// Éléments de l'espace Propriétaire : carte d'annonce (page « Mes annonces ») et carte de demande (page
// « Demandes reçues »). Mobile d'abord : l'essentiel en gros (véhicule, prix, statut), le reste discret.

export type OwnerListing = FunctionReturnType<typeof api.trucks.mine>[number];
export type OwnerRequest = FunctionReturnType<typeof api.deals.ownerSummary>[number];

export function ListingCard({ truck, requests }: { truck: OwnerListing; requests: OwnerRequest[] }) {
  const lang = useLang();
  const t = useT();
  const mode = truck.listingMode === "sale" ? "sale" : "rental";
  const price = mainPrice({ ...truck, priceDay: truck.priceDay ?? null, priceWeek: truck.priceWeek ?? null, priceMonth: truck.priceMonth ?? null, salePrice: truck.salePrice ?? null, negotiable: truck.negotiable ?? false }, t);
  const activity = commissionActivity(mode, truck.vehicleClass);
  const payout = ownerPayout(activity, mode === "sale" ? truck.salePrice : truck.priceDay);
  const incomplete = truck.missing.length > 0;
  const status = truck.hidden ? { tone: "danger" as const, label: t.owner.hiddenByAdmin } : incomplete ? { tone: "harvest" as const, label: t.owner.toComplete } : { tone: "success" as const, label: t.owner.online };

  return <Card className="overflow-hidden">
    <div className="flex gap-4 p-4 sm:p-5">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700 sm:size-32">
        {truck.photoUrls[0] ? <img src={truck.photoUrls[0]} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleIcon category={truck.category} className="size-10" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          <Badge tone="brand">{t.modes[truck.listingMode]}</Badge>
          {truck.vehicleClass && <Badge tone="outline">{t.classes[truck.vehicleClass].one}</Badge>}
        </div>
        <h3 className="mt-2 text-base font-semibold leading-snug text-ink sm:text-lg">{truck.name}</h3>
        <p className="mt-0.5 text-sm text-muted">{t.categories[truck.category].label} · {zoneLabels[truck.zone]}</p>
        <p className="mt-2 text-lg font-bold text-brand-900">{price ?? t.market.priceOnRequest}</p>
        {payout && <p className="text-sm text-brand-800">{t.owner.payoutShort[mode](t.common.price(payout.net))}
          <span className="hidden text-xs text-muted sm:block">{t.owner.payoutRate(t.pricing.rate(ratePercent(activity)))}</span></p>}
      </div>
    </div>

    {incomplete && <div className="mx-4 mb-4 flex gap-2 rounded-xl bg-harvest-100 p-3 text-sm sm:mx-5">
      <CircleAlert className="size-5 shrink-0 text-harvest-700" aria-hidden="true" />
      <p>{t.market.completeText(truck.missing.map((item) => t.market.missing[item]).join(", "))}</p>
    </div>}

    <div className="flex items-center gap-2 border-t border-line bg-canvas/60 px-4 py-3 sm:px-5">
      <Link to="/$lang/owner/requests" params={{ lang }} search={{ truck: truck._id }}
        className={cn("inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold", requests.length ? "bg-brand-800 text-white hover:bg-brand-700" : "text-muted hover:bg-brand-50")}>
        <Inbox className="size-4" aria-hidden="true" />{requests.length ? t.owner.requestsBadge(requests.length) : t.owner.noRequestsBadge}
      </Link>
      <div className="ml-auto flex shrink-0 gap-1">
        {/* « Voir l'annonce » : icône seule quand la place manque (libellé gardé pour les lecteurs d'écran). */}
        {!truck.hidden && <Link to="/$lang/trucks/$slug" params={{ lang, slug: truck.slug }} className={buttonClass("ghost", "sm")} title={t.transporter.viewListing}>
          <ExternalLink aria-hidden="true" /><span className="sr-only xl:not-sr-only">{t.transporter.viewListing}</span>
        </Link>}
        <Link to="/$lang/owner/listings/$truckId" params={{ lang, truckId: truck._id }} className={buttonClass(incomplete ? "harvest" : "secondary", "sm")}>
          <Pencil aria-hidden="true" />{incomplete ? t.market.completeCta : t.common.edit}
        </Link>
      </div>
    </div>
  </Card>;
}

export function RequestCard({ request, photoUrl }: { request: OwnerRequest; photoUrl?: string }) {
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
  const waiting = awaitsOwnerAnswer(request);

  return <Card className={cn("p-4 sm:p-5", waiting && "border-harvest-300 ring-1 ring-harvest-300")}>
    <div className="flex items-start gap-3">
      <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700">
        {photoUrl ? <img src={photoUrl} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleIcon category={request.truckCategory} className="size-7" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug">{request.truckName}</h3>
          <Badge tone={dealTone[request.status]}>{t.market.status[request.status]}</Badge>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Badge tone="brand">{t.modes[request.kind]}</Badge>
          <Badge tone="outline">{t.classes[request.truckClass].one}</Badge>
        </div>
        <p className="mt-2 text-sm text-muted">
          {t.owner.received(t.common.date(request.createdAt))}
          {request.startDate && <> · {t.owner.period} : {t.common.day(request.startDate)}{request.endDate ? ` → ${t.common.day(request.endDate)}` : ""}</>}
        </p>
      </div>
    </div>

    {offer && <div className={cn("mt-4 rounded-xl p-3 sm:p-4", waiting ? "bg-harvest-100" : "bg-canvas")}>
      {waiting && <p className="text-xs font-semibold uppercase tracking-wider text-harvest-700">{t.owner.answerNeeded}</p>}
      <p className={cn("text-sm", waiting && "mt-1")}><span className="font-semibold">{t.owner.offerTitle} :</span> {t.owner.offerRange(t.common.price(offer.min), t.common.price(offer.max))} {t.owner.offerUnit[request.kind]}</p>
      {waiting
        ? <>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
              <Button disabled={busy} onClick={() => void respond(request._id, true)}>{t.owner.accept}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void respond(request._id, false)}>{t.owner.refuse}</Button>
            </div>
            <p className="mt-2 text-xs text-muted">{t.owner.offerHint}</p>
          </>
        : <p className="mt-1 text-sm text-muted">{t.owner.offerStatus[offer.status]}</p>}
      {error && <div className="mt-2"><FormMessage>{error}</FormMessage></div>}
    </div>}

    <div className="mt-3"><ThreadDetails title={t.owner.clientMessage} target={{ dealId: request._id, side: "owner" }} /></div>
  </Card>;
}
