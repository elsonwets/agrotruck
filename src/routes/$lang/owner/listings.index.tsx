import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { KeyRound, Plus } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { ListingCard } from "~/components/owner/parts";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { CardsSkeleton, EmptyState, PageTitle, Tabs } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { VEHICLE_CLASSES, type VehicleClass } from "~/shared/domain";

export const Route = createFileRoute("/$lang/owner/listings/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><OwnerListings /></SessionGate>,
});

// « Mes annonces » : seulement les annonces. Les demandes ont leur page ; chaque carte y mène par son badge.
function OwnerListings() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const listings = useQuery(api.trucks.mine, { token, scope: "marketplace" });
  const requests = useQuery(api.deals.ownerSummary, { token });
  const [filter, setFilter] = useState<"all" | VehicleClass>("all");
  const add = <Link to="/$lang/owner/listings/new" params={{ lang }} className={buttonClass("primary", "lg")}><Plus aria-hidden="true" />{t.space.ownerTabs.add}</Link>;
  const count = (value: "all" | VehicleClass) => listings?.filter((truck) => value === "all" || truck.vehicleClass === value).length ?? "…";
  const options = [["all", `${t.catalog.allTab} (${count("all")})`] as const, ...VEHICLE_CLASSES.map((value) => [value, `${t.classes[value].label} (${count(value)})`] as const)];
  const visible = listings?.filter((truck) => filter === "all" || truck.vehicleClass === filter);

  return <>
    <PageTitle title={t.owner.title} intro={t.owner.intro} actions={listings?.length ? add : undefined} />
    {listings === undefined && <CardsSkeleton label={t.common.loading} className="mt-6" />}
    {listings?.length === 0 && <div className="mt-6"><EmptyState icon={KeyRound} title={t.owner.firstListingTitle} text={t.owner.firstListingText} action={add} /></div>}
    {!!listings?.length && <>
      <div className="mt-6"><Tabs label={t.catalog.tabsLabel} value={filter} options={options} onChange={setFilter} /></div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {visible?.map((truck) => <ListingCard key={truck._id} truck={truck} requests={requests?.filter((request) => request.truckId === truck._id) ?? []} />)}
      </div>
      {visible?.length === 0 && <p className="mt-4 rounded-2xl border border-dashed border-line bg-white p-5 text-center text-muted">{t.owner.noListingsFilter}</p>}
    </>}
  </>;
}
