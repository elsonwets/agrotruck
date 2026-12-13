import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { RequestCard } from "~/components/owner/parts";
import { SessionGate } from "~/components/session-gate";
import { CardsSkeleton, EmptyState, PageTitle, Tabs } from "~/components/ui/card";
import { Select } from "~/components/ui/form";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { awaitsOwnerAnswer, DEAL_STATUSES, type DealStatus } from "~/shared/marketplace";
import { Inbox } from "lucide-react";

// Filtres partageables : ?truck=<annonce>&status=<statut> (le badge d'une annonce mène ici, filtré sur elle).
export const Route = createFileRoute("/$lang/owner/requests")({
  validateSearch: (search: Record<string, unknown>): { truck?: string; status?: DealStatus } => ({
    truck: typeof search.truck === "string" && search.truck ? search.truck : undefined,
    status: DEAL_STATUSES.includes(search.status as DealStatus) ? (search.status as DealStatus) : undefined,
  }),
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><OwnerRequests /></SessionGate>,
});

// « Demandes reçues » : les demandes des clients, sans leurs coordonnées. Les propositions de prix qui attendent
// une réponse passent en premier.
function OwnerRequests() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { truck, status } = Route.useSearch();
  const navigate = Route.useNavigate();
  const requests = useQuery(api.deals.ownerSummary, { token });
  const listings = useQuery(api.trucks.mine, { token, scope: "marketplace" });
  const setSearch = (patch: { truck?: string; status?: DealStatus }) =>
    void navigate({ to: "/$lang/owner/requests", params: { lang }, search: { truck, status, ...patch }, replace: true });

  // Annonces qui ont des demandes (y compris une annonce supprimée depuis : son nom est gardé dans la demande).
  const listingOptions = [...new Map((requests ?? []).map((request) => [request.truckId as string, request.truckName])).entries()];
  const ofListing = (requests ?? []).filter((request) => !truck || request.truckId === truck);
  const counts = Object.fromEntries(DEAL_STATUSES.map((value) => [value, ofListing.filter((request) => request.status === value).length])) as Record<DealStatus, number>;
  const statusOptions = [["all", `${t.owner.allStatuses} (${ofListing.length})`] as const,
    ...DEAL_STATUSES.filter((value) => counts[value] > 0 || value === status).map((value) => [value, `${t.market.status[value]} (${counts[value]})`] as const)];
  const visible = ofListing.filter((request) => !status || request.status === status)
    .sort((a, b) => Number(awaitsOwnerAnswer(b)) - Number(awaitsOwnerAnswer(a)));
  const photoOf = (truckId: string) => listings?.find((item) => item._id === truckId)?.photoUrls[0];

  return <>
    <PageTitle title={t.space.ownerTabs.requests} intro={t.owner.requestsPageIntro} />
    {requests === undefined && <CardsSkeleton label={t.common.loading} className="mt-6" />}
    {requests?.length === 0 && <div className="mt-6"><EmptyState icon={Inbox} title={t.owner.noRequests} text={t.owner.noRequestsYet} /></div>}
    {!!requests?.length && <>
      <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap sm:items-center">
        <label className="text-sm font-semibold sm:w-72">
          <span className="sr-only">{t.owner.filterListing}</span>
          <Select value={truck ?? ""} onChange={(event) => setSearch({ truck: event.target.value || undefined })}>
            <option value="">{t.owner.allListings}</option>
            {listingOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </label>
        <Tabs label={t.owner.filterStatus} value={status ?? "all"} options={statusOptions} onChange={(value) => setSearch({ status: value === "all" ? undefined : value })} />
      </div>
      <div className="mt-4 grid gap-4">
        {visible.map((request) => <RequestCard key={request._id} request={request} photoUrl={photoOf(request.truckId)} />)}
        {visible.length === 0 && <p className="rounded-2xl border border-dashed border-line bg-white p-5 text-center text-muted">{t.owner.noRequestsFilter}</p>}
      </div>
    </>}
  </>;
}
