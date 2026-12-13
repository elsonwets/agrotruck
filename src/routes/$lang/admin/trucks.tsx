import { Link, createFileRoute } from "@tanstack/react-router";
import { VEHICLE_CLASSES, type VehicleClass } from "~/shared/domain";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card, CardsSkeleton, EmptyState, PageTitle, Tabs } from "~/components/ui/card";
import { VehicleIcon } from "~/components/vehicle-icon";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { zoneLabels } from "~/shared/zones";

type Filter = "all" | "transport" | VehicleClass;
const FILTERS: readonly Filter[] = ["all", "transport", ...VEHICLE_CLASSES];

export const Route = createFileRoute("/$lang/admin/trucks")({
  // Filtre partageable : ?type=transport | truck | machine (location / vente).
  validateSearch: (search: Record<string, unknown>): { type?: Exclude<Filter, "all"> } => ({
    type: FILTERS.includes(search.type as Filter) && search.type !== "all" ? (search.type as Exclude<Filter, "all">) : undefined,
  }),
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><AdminTrucks /></SessionGate>,
});

// Plus de validation préalable : l'admin peut seulement masquer une annonce abusive.
function AdminTrucks() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const all = useQuery(api.trucks.adminList, { token });
  const setHidden = useMutation(api.trucks.setHidden);
  const filter: Filter = Route.useSearch().type ?? "all";
  const navigate = Route.useNavigate();
  const matches = (truck: NonNullable<typeof all>[number], value: Filter) =>
    value === "all" || (value === "transport" ? truck.listingMode === "transport" : truck.vehicleClass === value);
  const trucks = all?.filter((truck) => matches(truck, filter));
  const label = (value: Filter) => (value === "all" ? t.catalog.allTab : value === "transport" ? t.modes.transport : t.classes[value].label);
  const options = FILTERS.map((value) => [value, `${label(value)} (${all ? all.filter((truck) => matches(truck, value)).length : "…"})`] as const);

  return <>
    <PageTitle title={t.admin.trucksTitle} intro={all ? String(all.length) : undefined} />
    <div className="mt-6">
      <Tabs label={t.catalog.tabsLabel} value={filter} options={options}
        onChange={(value) => void navigate({ to: "/$lang/admin/trucks", params: { lang }, search: value === "all" ? {} : { type: value }, replace: true })} />
    </div>
    <div className="mt-5 grid gap-3">
      {trucks?.map((truck) => (
        <Card key={truck._id} className="flex flex-wrap items-center gap-4 p-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><VehicleIcon category={truck.category} className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold">{truck.name}
              <Badge tone="brand">{t.modes[truck.listingMode]}</Badge>
              {truck.vehicleClass && <Badge tone="outline">{t.classes[truck.vehicleClass].one}</Badge>}
            </p>
            <p className="text-sm text-muted">{truck.ownerName} · {t.categories[truck.category].label} · {zoneLabels[truck.zone]} · {t.availability[truck.availability]}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {truck.hidden ? <Badge tone="danger">{t.transporter.hidden}</Badge> : <Badge tone="success">{t.transporter.published}</Badge>}
            {truck.ownerDisabled && <Badge tone="danger">{t.admin.blocked}</Badge>}
            {!truck.hidden && <Link to="/$lang/trucks/$slug" params={{ lang, slug: truck.slug }} className={buttonClass("ghost", "sm")}>{t.transporter.viewListing}</Link>}
            <Button size="sm" variant={truck.hidden ? "primary" : "secondary"} onClick={() => void setHidden({ token, truckId: truck._id, hidden: !truck.hidden })}>
              {truck.hidden ? t.admin.show : t.admin.hide}
            </Button>
          </div>
        </Card>
      ))}
      {trucks === undefined && <CardsSkeleton label={t.common.loading} />}
      {trucks?.length === 0 && <EmptyState title={t.transporter.noTrucks} />}
    </div>
  </>;
}
