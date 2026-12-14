import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CircleAlert, ExternalLink, Inbox, Pencil } from "~/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ThreadDetails } from "~/components/messages/thread-view";
import { dealTone, mainPrice } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card } from "~/components/ui/card";
import { FormMessage } from "~/components/ui/form";
import { VehicleArt } from "~/components/vehicle-icon";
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
  // Statut seulement s'il demande une action : « En ligne » sur chaque annonce ne dit rien.
  const status = truck.hidden ? { tone: "danger" as const, label: t.owner.hiddenByAdmin } : incomplete ? { tone: "harvest" as const, label: t.owner.toComplete } : null;

  return <Card className="flex flex-col overflow-hidden">
    <div className="flex flex-1 gap-4 p-4 sm:p-5">
      <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-in-4 dawn-tile sm:size-32 sm:rounded-in-5">
        {truck.photoUrls[0] ? <img src={truck.photoUrls[0]} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleArt name={truck.category} className="size-full p-1.5" />}
      </div>
      <div className="min-w-0 flex-1">
        {status && <div className="mb-2"><Badge tone={status.tone}>{status.label}</Badge></div>}
        <h3 className="text-base font-semibold leading-snug text-ink sm:text-lg">{truck.name}</h3>
        <p className="mt-0.5 text-sm text-muted">{t.categories[truck.category].label} · {t.modes[truck.listingMode]} · {zoneLabels[truck.zone]}</p>
        <p className="mt-2 text-lg font-bold text-brand-900">{price ?? t.market.priceOnRequest}</p>
        {payout && <p className="text-sm text-brand-800">{t.owner.payoutShort[mode](t.common.price(payout.net))}
          <span className="hidden text-xs text-muted sm:block">{t.owner.payoutRate(t.pricing.rate(ratePercent(activity)))}</span></p>}
      </div>
    </div>

    {incomplete && <div className="flex gap-2 border-t border-harvest-200 bg-harvest-50 px-4 py-3 text-sm sm:px-5">
      <CircleAlert className="size-5 shrink-0 text-harvest-700" aria-hidden="true" />
      <p>{t.market.completeText(truck.missing.map((item) => t.market.missing[item]).join(", "))}</p>
    </div>}

    <div className="flex items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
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

  return <Card className={cn("overflow-hidden p-4 sm:p-5", waiting && "border-harvest-300 ring-1 ring-harvest-300")}>
    <div className="flex items-start gap-3">
      <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-in-4 dawn-tile sm:rounded-in-5">
        {photoUrl ? <img src={photoUrl} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleArt name={request.truckCategory} className="size-full p-1" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold leading-snug">{request.truckName}</h3>
          <Badge tone={dealTone[request.status]}>{t.market.status[request.status]}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">
          {t.modes[request.kind]} · {t.owner.received(t.common.date(request.createdAt))}
          {request.startDate && <> · {t.owner.period} : {t.common.day(request.startDate)}{request.endDate ? ` → ${t.common.day(request.endDate)}` : ""}</>}
        </p>
      </div>
    </div>

    {/* L'offre du client : une bande pleine largeur dans la carte, pas un encart dans l'encart. */}
    {offer && <div className={cn("-mx-4 mt-4 border-t px-4 py-3 sm:-mx-5 sm:px-5 sm:py-4", waiting ? "border-harvest-200 bg-harvest-50" : "border-line")}>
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

    <div className="-mx-4 -mb-4 px-4 sm:-mx-5 sm:-mb-5 sm:px-5"><ThreadDetails title={t.owner.clientMessage} target={{ dealId: request._id, side: "owner" }} /></div>
  </Card>;
}

// Carte « flotte » de l'accueil propriétaire : le véhicule en grand, son prix, puis demandes et état à plat.
// Le statut ne s'affiche que s'il demande une action (à compléter, masquée) : « En ligne » partout ne dit rien.
const MARKET_FIELDS = 5; // catégorie, photos, état, régions, prix (voir missingForMarketplace)

export function FleetCard({ truck, requests }: { truck: OwnerListing; requests: OwnerRequest[] }) {
  const lang = useLang();
  const t = useT();
  const price = mainPrice({ ...truck, priceDay: truck.priceDay ?? null, priceWeek: truck.priceWeek ?? null, priceMonth: truck.priceMonth ?? null, salePrice: truck.salePrice ?? null, negotiable: truck.negotiable ?? false }, t);
  const incomplete = truck.missing.length > 0;
  const alert = truck.hidden ? { dot: "bg-flag-500", label: t.owner.hiddenByAdmin } : incomplete ? { dot: "bg-harvest-400", label: t.owner.toComplete } : null;
  const percent = Math.round(((MARKET_FIELDS - Math.min(MARKET_FIELDS, truck.missing.length)) / MARKET_FIELDS) * 100);
  const facts: [string, string][] = [
    [t.owner.fleetRequests, String(requests.length)],
    [t.owner.fleetCondition, truck.condition ? t.market.conditions[truck.condition] : "—"],
    [t.truck.zone, zoneLabels[truck.zone]],
  ];

  return <Link to="/$lang/owner/listings/$truckId" params={{ lang, truckId: truck._id }}
    className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)] hover:border-brand-200">
    <div className="relative aspect-[16/10] overflow-hidden">
      {truck.photoUrls[0]
        ? <img src={truck.photoUrls[0]} alt="" width={480} height={300} loading="lazy" decoding="async" className="size-full object-cover" />
        : <span className="dawn-tile grid size-full place-items-center"><VehicleArt name={truck.category} className="h-[80%] w-auto" /></span>}
      {alert && <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-ink">
        <span className={cn("size-2 rounded-full", alert.dot)} aria-hidden="true" />{alert.label}
      </span>}
    </div>
    <div className="flex flex-1 flex-col p-5">
      <p className="truncate text-xs font-semibold uppercase tracking-wide text-brand-700">{t.categories[truck.category].label} · {t.modes[truck.listingMode]}</p>
      <h3 className="mt-1 truncate font-semibold text-ink group-hover:text-brand-700">{truck.name}</h3>
      <p className="mt-1 text-lg font-bold text-brand-900">{price ?? t.market.priceOnRequest}</p>
      <span className="min-h-4 flex-1" aria-hidden="true" />
      <dl className="grid grid-cols-3 divide-x divide-line border-t border-line pt-3">
        {facts.map(([label, value], index) => <div key={label} className={cn("min-w-0", index === 0 ? "pr-3" : "px-3")}>
          <dt className="truncate text-xs text-muted">{label}</dt>
          <dd className={cn("truncate text-sm font-semibold", index === 0 && requests.length ? "text-brand-700" : "text-ink")}>{value}</dd>
        </div>)}
      </dl>
      {incomplete && <div className="mt-3">
        <p className="text-xs font-medium text-harvest-700">{t.owner.completeness(percent)}</p>
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <span className="block h-full rounded-full bg-harvest-400" style={{ width: `${percent}%` }} />
        </span>
      </div>}
    </div>
  </Link>;
}
