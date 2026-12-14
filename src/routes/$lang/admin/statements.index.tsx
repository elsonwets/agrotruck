import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ChevronRight, CircleAlert, Download, Search } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { periodOf, PeriodPicker, periodText, PrintButton, validateStatementSearch } from "~/components/statement/statement-view";
import { Button } from "~/components/ui/button";
import { Card, CardsSkeleton, PageTitle } from "~/components/ui/card";
import { Input, Select } from "~/components/ui/form";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { normalizePhone } from "~/shared/domain";
import { toCsv } from "~/shared/missions";

export const Route = createFileRoute("/$lang/admin/statements/")({
  validateSearch: validateStatementSearch,
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><AdminStatements /></SessionGate>,
});

type Rank = "received" | "spent" | "contracts";

// Admin : tous les utilisateurs qui ont eu un contrat sur la période, classés ; recherche, détail et export CSV.
function AdminStatements() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const period = periodOf(search);
  const data = useQuery(api.statements.adminSummary, { token, ...period });
  const [query, setQuery] = useState("");
  const [rank, setRank] = useState<Rank>("received");
  const needle = query.trim().toLowerCase();
  const digits = normalizePhone(query);
  const rows = (data?.rows ?? [])
    .filter((row) => !needle || `${row.displayName} ${row.companyName ?? ""}`.toLowerCase().includes(needle) || (digits.length > 2 && normalizePhone(row.phone).includes(digits)))
    .sort((a, b) => b[rank] - a[rank]);

  const exportCsv = () => {
    const lines = rows.map((row) => [row.displayName, row.companyName ?? "", row.phone, row.profiles.map((profile) => t.roles[profile]).join(" + "),
      row.contracts, row.ongoing, row.spent, row.gross, row.commission, row.received, row.balance, row.missing].map(String));
    const url = URL.createObjectURL(new Blob([toCsv([t.statement.csvHeader, ...lines])], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `agrotrucks-bilans-${period.from ?? "debut"}-${period.to ?? "aujourdhui"}.csv` });
    link.click();
    URL.revokeObjectURL(url);
  };

  return <>
    <div data-print-hidden><PageTitle title={t.statement.adminTitle} intro={t.statement.adminIntro} actions={<div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download aria-hidden="true" />{t.statement.exportCsv}</Button>
      <PrintButton />
    </div>} /></div>
    <p className="hidden text-xl font-bold print:block">{t.statement.adminTitle} — {periodText(t, period)}</p>
    <div className="mt-6"><PeriodPicker search={search} onChange={(next) => void navigate({ search: next, replace: true })} /></div>

    {data && <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        [t.statement.usersLabel, String(data.rows.length)],
        [t.statement.ranks.contracts, String(data.totals.contracts)],
        [t.statement.spent, t.common.price(data.totals.spent)],
        [t.statement.platformCommission, t.common.price(data.totals.commission)],
      ] as const).map(([label, value]) => (
        <Card key={label} className="p-4"><p className="text-xs font-semibold text-muted">{label}</p><p className="mt-1 text-xl font-bold tabular-nums text-brand-900 sm:text-2xl">{value}</p></Card>
      ))}
    </div>}

    <div data-print-hidden className="mt-6 grid gap-3 sm:flex sm:items-center">
      <label className="relative sm:w-80">
        <span className="sr-only">{t.statement.search}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.statement.search} className="pl-9" />
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold">{t.statement.rankBy}
        <Select value={rank} onChange={(event) => setRank(event.target.value as Rank)} className="w-auto">
          {(["received", "spent", "contracts"] as const).map((value) => <option key={value} value={value}>{t.statement.ranks[value]}</option>)}
        </Select>
      </label>
    </div>

    {data === undefined && <CardsSkeleton label={t.common.loading} className="mt-6" />}
    {data && !rows.length && <p className="mt-6 rounded-2xl border border-dashed border-line bg-white p-5 text-center text-muted">{t.statement.noUsers}</p>}
    {rows.length > 0 && <ul className="mt-4 grid gap-2">
      {rows.map((row, index) => (
        <li key={row._id}>
          <Link to="/$lang/admin/statements/$userId" params={{ lang, userId: row._id }} search={search}
            className="grid gap-3 rounded-2xl border border-line bg-white p-4 hover:border-brand-200 sm:grid-cols-[2rem_minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_1.25rem] sm:items-center print:break-inside-avoid">
            <span className="hidden text-sm font-bold text-muted sm:block">{index + 1}</span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{row.companyName || row.displayName}</span>
              <span className="block truncate text-sm text-muted">{[row.companyName && row.displayName, row.phone, row.profiles.map((profile) => t.roles[profile]).join(" + ")].filter(Boolean).join(" · ")}</span>
              {row.missing > 0 && <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-harvest-700"><CircleAlert className="size-3.5" aria-hidden="true" />{t.statement.missing(row.missing)}</span>}
            </span>
            {([
              [t.statement.ranks.contracts, String(row.contracts)],
              [t.statement.spent, t.common.price(row.spent)],
              [t.statement.received, t.common.price(row.received)],
              [t.statement.balance, `${row.balance > 0 ? "+" : ""}${t.common.price(row.balance)}`],
            ] as const).map(([label, value], column) => (
              <span key={label} className="flex items-baseline justify-between gap-2 text-sm sm:block">
                <span className="text-muted sm:block sm:text-xs">{label}</span>
                <span className={cn("font-semibold tabular-nums", column === 3 && row.balance < 0 && "text-[#a3201b]", rank === ["contracts", "spent", "received"][column] && "text-brand-800")}>{value}</span>
              </span>
            ))}
            <ChevronRight className="hidden size-5 text-muted sm:block" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>}
  </>;
}
