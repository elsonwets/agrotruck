import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link2, ShieldCheck } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { ThreadView } from "~/components/messages/thread-view";
import { dealTone } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card, EmptyState } from "~/components/ui/card";
import { FormMessage } from "~/components/ui/form";
import { errorMessage } from "~/lib/errors";
import { VehicleIcon } from "~/components/vehicle-icon";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { homePath, useSession } from "~/lib/session";
import type { Lang } from "~/shared/domain";

// Suivi d'une demande de location / achat par son lien secret, sans compte : statut, proposition de prix et
// conversation avec AgroTrucks. Le jeton n'est jamais envoyé au rendu serveur (requêtes Convex côté navigateur).
export const Route = createFileRoute("/$lang/deal/$token")({
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).messages.guestTitle),
  ssr: false,
  component: GuestDeal,
});

function GuestDeal() {
  const lang = useLang();
  const t = useT();
  const { token } = Route.useParams();
  const { session, space, token: sessionToken } = useSession();
  const deal = useQuery(api.deals.guest, { guestToken: token });
  const claim = useMutation(api.deals.claim);
  const [claimError, setClaimError] = useState<string | null>(null);

  if (deal === undefined) return <p className="container-page py-16 text-center text-muted">{t.common.loading}</p>;
  if (deal === null) return <div className="container-page py-16"><EmptyState title={t.messages.guestExpired}
    action={<Link to="/$lang/signup" params={{ lang }} search={{ profile: "producer" }} className={buttonClass("primary")}>{t.messages.createAccount}</Link>} /></div>;

  return <div className="container-page grid gap-6 py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
    <div className="grid content-start gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-harvest-700">{t.messages.guestTitle}</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{deal.truckName}</h1>
        <p className="mt-1 text-muted">{t.messages.guestIntro}</p>
      </div>
      <Card className="flex gap-4 p-4">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700">
          {deal.photoUrl ? <img src={deal.photoUrl} alt="" width={128} height={128} loading="lazy" decoding="async" className="size-full object-cover" /> : <VehicleIcon category={deal.truckCategory} className="size-8" />}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap gap-1.5"><Badge tone="brand">{t.modes[deal.kind]}</Badge><Badge tone={dealTone[deal.status]}>{t.market.status[deal.status]}</Badge></div>
          {deal.startDate && <p className="mt-2 text-sm">{t.market.period} : {t.common.day(deal.startDate)}{deal.endDate ? ` → ${t.common.day(deal.endDate)}` : ""}</p>}
          {deal.offer && <p className="mt-1 text-sm">{t.client.yourOffer} : {t.owner.offerRange(t.common.price(deal.offer.min), t.common.price(deal.offer.max))} {t.owner.offerUnit[deal.kind]} — <strong>{t.client.offerStatus[deal.offer.status]}</strong></p>}
          {deal.agreedPrice !== null && <p className="mt-1 text-sm">{t.client.agreedPrice} : <strong>{t.common.price(deal.agreedPrice)}</strong></p>}
          {deal.slug && <Link to="/$lang/trucks/$slug" params={{ lang, slug: deal.slug }} className="mt-2 inline-block text-sm font-semibold text-brand-700 hover:underline">{t.market.showListing} →</Link>}
        </div>
      </Card>
      {deal.linked
        ? <p className="rounded-2xl bg-brand-50 p-4 text-sm text-brand-900">{t.messages.linked}{session && space && <> <Link to={homePath[space]} params={{ lang }} className="font-semibold underline">{t.messages.seeInSpace}</Link></>}</p>
        : session && sessionToken
          // Rattachement par le lien secret (preuve), jamais par le numéro (audit C3).
          ? <Card className="border-brand-200 p-4 sm:p-5">
              <p className="flex items-start gap-2 text-sm"><Link2 className="mt-0.5 size-5 shrink-0 text-brand-700" aria-hidden="true" />{t.messages.claimHint}</p>
              <Button className="mt-3 w-full" size="lg" onClick={() => {
                setClaimError(null);
                claim({ token: sessionToken, guestToken: token }).catch((error) => setClaimError(errorMessage(error, t)));
              }}>{t.messages.claim}</Button>
              {claimError && <FormMessage>{claimError}</FormMessage>}
            </Card>
          : <Card className="p-4">
            <p className="text-sm">{t.messages.createAccountHint}</p>
            <Link to="/$lang/signup" params={{ lang }} search={{ profile: "producer" }} className={buttonClass("secondary", "md", "mt-3 w-full")}>{t.messages.createAccount}</Link>
          </Card>}
    </div>
    <Card className="p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-5 text-brand-700" aria-hidden="true" />{t.messages.withAgro}</h2>
      <ThreadView target={{ dealId: deal._id, side: "client" }} guestToken={token} className="mt-3" height="max-h-[55dvh]" />
      <p className="mt-3 text-xs text-muted">{t.messages.inSiteNote}</p>
    </Card>
  </div>;
}
