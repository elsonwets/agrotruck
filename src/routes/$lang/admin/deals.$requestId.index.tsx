import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft, FileText } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ThreadView } from "~/components/messages/thread-view";
import { SessionGate } from "~/components/session-gate";
import { dealTone } from "~/components/trucks/market-parts";
import { buttonClass } from "~/components/ui/button";
import { Badge, Card, CardsSkeleton, EmptyState, PageTitle } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";

export const Route = createFileRoute("/$lang/admin/deals/$requestId/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><DealConversations /></SessionGate>,
});

// Une demande vue par l'admin : le fil avec le client et le fil avec le propriétaire, côte à côte. Ils ne se
// parlent jamais directement ; AgroTrucks fait le lien.
function DealConversations() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { requestId } = Route.useParams();
  const dealId = requestId as Id<"dealRequests">;
  const deal = useQuery(api.deals.adminGet, { token, requestId: dealId });
  if (deal === undefined) return <CardsSkeleton label={t.common.loading} />;
  if (!deal) return <EmptyState title={t.errors.not_found ?? ""} />;

  return <>
    <Link to="/$lang/admin/deals" params={{ lang }} className={buttonClass("ghost", "sm")}><ArrowLeft aria-hidden="true" />{t.contract.back}</Link>
    <div className="mt-3"><PageTitle title={deal.truckName} actions={
      <Link to="/$lang/admin/deals/$requestId/contract" params={{ lang, requestId }} className={buttonClass("secondary")}><FileText aria-hidden="true" />{t.market.contract}</Link>
    } /></div>
    <div className="mt-3 flex flex-wrap gap-1.5"><Badge tone="brand">{t.modes[deal.kind]}</Badge><Badge tone={dealTone[deal.status]}>{t.market.status[deal.status]}</Badge></div>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <Card className="p-4 sm:p-5">
        <h2 className="font-semibold">{t.messages.clientThread}</h2>
        <p className="text-sm text-muted">{deal.clientName} · {deal.clientPhone}</p>
        <ThreadView target={{ dealId, side: "client" }} className="mt-3" height="max-h-[55dvh]" />
      </Card>
      <Card className="p-4 sm:p-5">
        <h2 className="font-semibold">{t.messages.ownerThread}</h2>
        <p className="text-sm text-muted">{deal.owner ? `${deal.owner.company || deal.owner.name} · ${deal.owner.phone}` : "—"}</p>
        <ThreadView target={{ dealId, side: "owner" }} className="mt-3" height="max-h-[55dvh]" />
      </Card>
    </div>
  </>;
}
