import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { ChevronRight } from "~/components/ui/icons";
import { Card, PageTitle } from "~/components/ui/card";
import { VehicleArt } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";
import { Input } from "~/components/ui/form";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { missionStats } from "~/shared/missions";
import { ratePercent } from "~/shared/marketplace";
import { commissionTotals, dealLines, missionLines } from "~/shared/statement";

export const Route = createFileRoute("/$lang/admin/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><Dashboard /></SessionGate>,
});

const currentMonth = () => new Date().toISOString().slice(0, 7);

// Indicateurs du mois : chiffres simples + barres CSS (léger sur Android bas de gamme).
function Dashboard() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const missions = useQuery(api.missions.adminList, { token });
  const deals = useQuery(api.deals.adminList, { token });
  const [month, setMonth] = useState(currentMonth);
  const stats = missionStats(missions ?? [], month);
  const waiting = missions?.filter((mission) => mission.candidateIds !== undefined) ?? [];
  const orphans = waiting.filter((mission) => mission.candidateIds?.length === 0).length;
  // Commissions enregistrées, à la date de conclusion des contrats (livraison, demande conclue) : mêmes règles que les bilans.
  const commissions = commissionTotals([...(missions ?? []).flatMap((mission) => missionLines(mission)), ...(deals?.items ?? []).flatMap((deal) => dealLines(deal, null))], month);
  const maxRoute = Math.max(1, ...stats.topRoutes.map((route) => route.count));

  const tiles = [
    [t.admin.missions, stats.missions, "palette"],
    [t.admin.tonnes, stats.tonnes.toLocaleString(t.locale), "sac_cajou"],
    [t.admin.activeTransporters, stats.activeTransporters, "camion"],
    [t.admin.delivered, stats.delivered, "entrepot"],
  ] as const;

  return <>
    <PageTitle title={t.admin.dashboard} actions={
      <label className="text-sm font-semibold">{t.admin.month}
        <Input type="month" value={month} onChange={(event) => setMonth(event.target.value || currentMonth())} className="mt-1 min-h-10 w-48" />
      </label>
    } />
    {/* À faire : les deux files d'attente au même endroit, en rangées d'une seule liste. */}
    {(waiting.length > 0 || (deals && deals.counts.new > 0)) && <Card className="mt-6 overflow-hidden">
      <ul className="divide-y divide-line">
        {waiting.length > 0 && <li><Link to="/$lang/admin/missions" params={{ lang }} search={{ status: "pending" }} className="flex min-h-16 items-center gap-4 p-4 font-semibold hover:bg-brand-50/60">
          <span className="grid size-12 shrink-0 place-items-center rounded-in-4 bg-harvest-100"><VehicleArt name="palette" className="size-10" /></span>
          <span className="flex-1">{t.admin.waiting(waiting.length, orphans)}</span>
          <span className="inline-flex items-center gap-1 text-sm text-brand-800">{t.admin.assignCta}<ChevronRight className="size-5" aria-hidden="true" /></span>
        </Link></li>}
        {deals && deals.counts.new > 0 && <li><Link to="/$lang/admin/deals" params={{ lang }} search={{ status: "new" }} className="flex min-h-16 items-center gap-4 p-4 font-semibold hover:bg-brand-50/60">
          <span className="dawn-tile grid size-12 shrink-0 place-items-center rounded-in-4"><VehicleArt name="contrat" className="size-10" /></span>
          <span className="flex-1">{t.market.dashboardBanner(deals.counts.new)}</span>
          <span className="inline-flex items-center gap-1 text-sm text-brand-800">{t.market.dashboardCta}<ChevronRight className="size-5" aria-hidden="true" /></span>
        </Link></li>}
      </ul>
    </Card>}

    {/* Le mois en chiffres : activité et commissions dans un même bloc, séparés par des filets. */}
    <Card className="mt-6 overflow-hidden">
      <dl className="grid grid-cols-2 lg:grid-cols-4">
        {tiles.map(([label, value, art], index) => <div key={label} className={cn("flex items-center gap-3 p-4 sm:p-5", index % 2 === 1 && "border-l border-line", index >= 2 && "border-t border-line lg:border-t-0", index === 2 && "lg:border-l")}>
          <span className="dawn-tile hidden size-12 shrink-0 place-items-center rounded-in-4 sm:grid sm:rounded-in-5"><VehicleArt name={art} className="size-10" /></span>
          <div className="min-w-0">
            <dt className="truncate text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-bold text-brand-900 sm:text-3xl">{missions === undefined ? "…" : value}</dd>
          </div>
        </div>)}
      </dl>
      <dl className="grid grid-cols-2 border-t border-line bg-brand-50/50">
        {([[t.admin.commissionsEstimated, commissions.estimated], [t.admin.commissionsConcluded, commissions.concluded]] as const).map(([label, value], index) => (
          <div key={label} className={cn("p-4 sm:p-5", index === 1 && "border-l border-line")}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-xl font-bold text-brand-800 sm:text-2xl">{missions === undefined || deals === undefined ? "…" : t.common.price(value)}</dd>
          </div>
        ))}
      </dl>
    </Card>
    <p className="mt-2 text-xs text-muted">{t.admin.commissionsHint(t.pricing.rate(ratePercent("transport")))}</p>

    <Card className="mt-6 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{t.admin.topRoutes}</h2>
      {stats.topRoutes.length === 0 && <p className="mt-2 text-muted">{missions === undefined ? t.common.loading : t.admin.noMissionsMonth}</p>}
      <ul className="mt-4 grid gap-3">
        {stats.topRoutes.map(({ route, count }) => (
          <li key={route} className="grid gap-1.5 text-sm sm:grid-cols-[220px_1fr_auto] sm:items-center sm:gap-4">
            <span className="font-semibold">{route}</span>
            <span className="h-3 overflow-hidden rounded-full bg-brand-50"><span className="block h-full rounded-full bg-brand-700" style={{ width: `${(count / maxRoute) * 100}%` }} /></span>
            <span className="text-muted">{count}</span>
          </li>
        ))}
      </ul>
    </Card>
  </>;
}
