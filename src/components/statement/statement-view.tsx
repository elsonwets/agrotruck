import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { CircleAlert, Printer, Scale } from "~/components/ui/icons";
import type { api } from "../../../convex/_generated/api";
import { Button } from "~/components/ui/button";
import { Badge, Card } from "~/components/ui/card";
import { Input, Select } from "~/components/ui/form";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import { useNow } from "~/lib/use-now";
import { isIsoDay, OWNER_ACTIVITIES, PERIOD_PRESETS, presetOf, presetPeriod, sortLines, type ContractLine, type Period, type PeriodPreset } from "~/shared/statement";

// Vue d'un bilan (« Mon bilan » et admin) : période, chiffres par profil, balance, détail des contrats, impression.
// Mobile d'abord : les grands montants en tête, le détail en cartes ; tableau à partir de la tablette et à l'impression.

export type StatementData = FunctionReturnType<typeof api.statements.mine>;

// Période dans l'URL (partageable) : ?from=…&to=…, ou ?all=1 pour tout ; sans rien, le mois en cours.
export interface StatementSearch { from?: string; to?: string; all?: boolean }

export function validateStatementSearch(search: Record<string, unknown>): StatementSearch {
  return {
    from: isIsoDay(search.from) ? search.from : undefined,
    to: isIsoDay(search.to) ? search.to : undefined,
    all: search.all === true || search.all === 1 || search.all === "1" || search.all === "true" ? true : undefined,
  };
}

export const periodOf = (search: StatementSearch): Period =>
  search.all ? {} : search.from || search.to ? { from: search.from, to: search.to } : presetPeriod("thisMonth");

const searchOf = (preset: PeriodPreset): StatementSearch => (preset === "all" ? { all: true } : presetPeriod(preset));

export function PeriodPicker({ search, onChange }: { search: StatementSearch; onChange: (search: StatementSearch) => void }) {
  const t = useT();
  const period = periodOf(search);
  const active = search.all ? "all" : presetOf(period);
  return <div data-print-hidden className="grid gap-3 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
    <p className="text-sm font-semibold">{t.statement.period}</p>
    <div className="flex flex-wrap gap-2">
      {PERIOD_PRESETS.map((preset) => (
        <button key={preset} type="button" aria-pressed={active === preset} onClick={() => onChange(searchOf(preset))}
          className={cn("min-h-10 rounded-full border px-4 text-sm font-semibold", active === preset ? "border-brand-800 bg-brand-800 text-white" : "border-line bg-white text-ink hover:border-brand-200")}>
          {t.statement.presets[preset]}
        </button>
      ))}
    </div>
    <div className="grid grid-cols-2 gap-3 sm:max-w-md">
      <label className="text-sm font-semibold">{t.statement.from}
        <Input type="date" className="mt-1" value={period.from ?? ""} onChange={(event) => onChange({ from: event.target.value || undefined, to: period.to, all: !event.target.value && !period.to ? true : undefined })} />
      </label>
      <label className="text-sm font-semibold">{t.statement.to}
        <Input type="date" className="mt-1" value={period.to ?? ""} min={period.from} onChange={(event) => onChange({ from: period.from, to: event.target.value || undefined, all: !event.target.value && !period.from ? true : undefined })} />
      </label>
    </div>
  </div>;
}

export function periodText(t: ReturnType<typeof useT>, period: Period) {
  const day = (iso?: string) => (iso ? t.common.day(iso) : null);
  return t.statement.periodText(day(period.from), day(period.to));
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return <div className={cn("flex items-baseline justify-between gap-3 py-1.5 text-sm", muted && "text-muted")}>
    <dt>{label}</dt><dd className={cn("text-right tabular-nums", strong && "font-semibold")}>{value}</dd>
  </div>;
}

function Section({ title, hint, big, bigLabel, tone = "brand", children }: { title: string; hint: string; big: string; bigLabel: string; tone?: "brand" | "harvest"; children: React.ReactNode }) {
  return <Card className="flex flex-col p-5 print:break-inside-avoid print:shadow-none">
    <p className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</p>
    <p className="text-sm text-muted">{hint}</p>
    <p className={cn("mt-3 text-3xl font-bold tabular-nums", tone === "brand" ? "text-brand-900" : "text-harvest-700")}>{big}</p>
    <p className="text-xs font-semibold text-muted">{bigLabel}</p>
    <dl className="mt-3 divide-y divide-line border-t border-line">{children}</dl>
  </Card>;
}

const SORTS = { dateDesc: ["date", "desc"], dateAsc: ["date", "asc"], amountDesc: ["amount", "desc"], amountAsc: ["amount", "asc"] } as const;
type SortKey = keyof typeof SORTS;
const stateTone = { done: "success", ongoing: "brand", cancelled: "neutral" } as const;

export function StatementView({ data, period, title }: { data: StatementData; period: Period; title: string }) {
  const t = useT();
  // Prix absent : signalé seulement sur un contrat conclu (en cours, il peut ne pas être encore convenu).
  const price = (value: number | null, state: ContractLine["state"] = "done") => (value === null ? (state === "done" ? t.statement.missingAmount : "—") : t.common.price(value));
  const [sort, setSort] = useState<SortKey>("dateDesc");
  const now = useNow(60_000);
  const profiles = data.user.profiles;
  const showClient = profiles.includes("producer") || data.client.count > 0;
  const showTransporter = profiles.includes("transporter") || data.transporter.count > 0;
  const showOwner = profiles.includes("owner") || data.owner.count > 0;
  const showBalance = showClient && (showTransporter || showOwner);
  const lines = sortLines(data.lines, SORTS[sort][0], SORTS[sort][1]);
  const what = (line: ContractLine) => line.kind === "transport" ? t.statement.kinds.transport : `${t.statement.kinds[line.kind]} · ${line.vehicleClass ? t.classes[line.vehicleClass].one : ""}`;

  return <div className="grid gap-6">
    {/* En-tête du relevé imprimé (PDF) */}
    <div className="hidden print:block">
      <p className="text-2xl font-bold">{t.statement.printTitle} — {title}</p>
      <p>{[data.user.companyName, data.user.displayName, data.user.phone].filter(Boolean).join(" · ")}</p>
      <p>{t.statement.period} : {periodText(t, period)} · {t.statement.printedOn(t.common.dateTime(now))}</p>
    </div>

    {showBalance && <Card className={cn("grid gap-4 p-5 sm:grid-cols-3 sm:items-center print:shadow-none", data.balance >= 0 ? "border-brand-200 bg-brand-50" : "border-harvest-300 bg-harvest-100")}>
      <div className="flex items-center gap-3 sm:col-span-1">
        <span className="grid size-12 shrink-0 place-items-center rounded-in-5 bg-white text-brand-800"><Scale className="size-6" aria-hidden="true" /></span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.statement.balance}</p>
          <p className={cn("text-3xl font-bold tabular-nums", data.balance >= 0 ? "text-brand-900" : "text-[#a3201b]")}>{data.balance > 0 ? "+" : ""}{t.common.price(data.balance)}</p>
          <p className="text-xs text-muted">{t.statement.balanceHint}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-black/10 border-t border-black/10 pt-4 sm:col-span-2 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
        <div className="pr-3"><dt className="text-xs font-semibold text-muted">{t.statement.received}</dt><dd className="text-lg font-bold tabular-nums text-brand-900">{t.common.price(data.received)}</dd></div>
        <div className="pl-4"><dt className="text-xs font-semibold text-muted">{t.statement.spent}</dt><dd className="text-lg font-bold tabular-nums">{t.common.price(data.client.spent)}</dd></div>
      </dl>
    </Card>}

    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-3">
      {showClient && <Section title={t.statement.clientTitle} hint={t.statement.clientHint} big={t.common.price(data.client.spent)} bigLabel={`${t.statement.spent} · ${t.statement.contracts(data.client.count)}`} tone="harvest">
        {(["transport", "rental", "sale"] as const).map((kind) => (
          <Row key={kind} label={`${t.statement.clientKinds[kind]} (${data.client.byKind[kind].count})`} value={t.common.price(data.client.byKind[kind].amount)} />
        ))}
      </Section>}
      {showTransporter && <Section title={t.statement.transporterTitle} hint={t.statement.transporterHint} big={t.common.price(data.transporter.net)} bigLabel={`${t.statement.net} · ${t.statement.missions(data.transporter.count)}`}>
        <Row label={t.statement.gross} value={t.common.price(data.transporter.gross)} />
        <Row label={`${t.statement.commission} (${t.pricing.rate(10)})`} value={`− ${t.common.price(data.transporter.commission)}`} muted />
        <Row label={t.statement.net} value={t.common.price(data.transporter.net)} strong />
      </Section>}
      {showOwner && <Section title={t.statement.ownerTitle} hint={t.statement.ownerHint} big={t.common.price(data.owner.net)} bigLabel={`${t.statement.net} · ${t.statement.contracts(data.owner.count)}`}>
        {OWNER_ACTIVITIES.map((activity) => (
          <Row key={activity} label={`${t.pricing.activities[activity].label} (${data.owner.byActivity[activity].count})`} value={t.common.price(data.owner.byActivity[activity].gross)} />
        ))}
        <Row label={t.statement.commission} value={`− ${t.common.price(data.owner.commission)}`} muted />
        <Row label={t.statement.net} value={t.common.price(data.owner.net)} strong />
      </Section>}
    </div>

    {(data.missing > 0 || data.ongoing.count > 0 || data.cancelled.count > 0) && <div className="grid gap-2 text-sm">
      {data.missing > 0 && <p className="flex gap-2 rounded-xl bg-harvest-100 p-3 font-semibold"><CircleAlert className="size-5 shrink-0 text-harvest-700" aria-hidden="true" />{t.statement.missing(data.missing)}</p>}
      {data.ongoing.count > 0 && <p className="text-muted">{t.statement.ongoing(data.ongoing.count, t.common.price(data.ongoing.amount))}</p>}
      {data.cancelled.count > 0 && <p className="text-muted">{t.statement.cancelled(data.cancelled.count)}</p>}
    </div>}

    <section aria-labelledby="detail-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="detail-title" className="text-lg font-semibold">{t.statement.detailTitle} <span className="font-normal text-muted">({data.lines.length})</span></h2>
        {data.lines.length > 1 && <label data-print-hidden className="flex items-center gap-2 text-sm font-semibold">{t.statement.sortBy}
          <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className="w-auto">
            {(Object.keys(SORTS) as SortKey[]).map((key) => <option key={key} value={key}>{t.statement.sorts[key]}</option>)}
          </Select>
        </label>}
      </div>
      {!data.lines.length && <p className="mt-3 rounded-2xl border border-dashed border-line bg-white p-5 text-center text-muted">{t.statement.empty}</p>}

      {/* Mobile : une carte par contrat */}
      <ul className="mt-3 grid gap-2 md:hidden print:hidden">
        {lines.map((line) => (
          <li key={`${line.id}-${line.role}`} className="rounded-2xl border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold leading-snug">{line.label}</p>
              <p className={cn("shrink-0 font-bold tabular-nums", line.amount === null && line.state === "done" && "text-harvest-700")}>{price(line.amount, line.state)}</p>
            </div>
            <p className="mt-1 text-sm text-muted">{t.common.date(line.at)} · {what(line)} · {t.statement.roles[line.role]}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={stateTone[line.state]}>{t.statement.states[line.state]}</Badge>
              {line.commission !== null && <span className="text-muted">{t.statement.columns.commission} {t.common.price(line.commission)} · {t.statement.columns.net} {t.common.price(line.net ?? 0)}</span>}
            </div>
          </li>
        ))}
      </ul>

      {/* Tablette, ordinateur et impression : tableau */}
      {data.lines.length > 0 && <div className="mt-3 hidden overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white md:block print:block print:overflow-visible">
        <table className="w-full text-left text-sm print:text-[10px]">
          <thead className="bg-canvas text-xs font-semibold uppercase tracking-wider text-muted">
            <tr>{(["date", "type", "item", "role", "status", "amount", "commission", "net"] as const).map((column) => (
              <th key={column} scope="col" className={cn("px-3 py-2.5 print:px-1.5", ["amount", "commission", "net"].includes(column) && "text-right")}>{t.statement.columns[column]}</th>
            ))}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((line) => (
              <tr key={`${line.id}-${line.role}`} className="print:break-inside-avoid">
                <td className="whitespace-nowrap px-3 py-2.5 print:whitespace-normal print:px-1.5">{t.common.date(line.at)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 print:whitespace-normal print:px-1.5">{what(line)}</td>
                <td className="px-3 py-2.5 print:px-1.5 font-semibold">{line.label}</td>
                <td className="px-3 py-2.5 print:px-1.5">{t.statement.roles[line.role]}</td>
                <td className="px-3 py-2.5 print:px-1.5"><Badge tone={stateTone[line.state]}>{t.statement.states[line.state]}</Badge></td>
                <td className={cn("whitespace-nowrap px-3 py-2.5 print:whitespace-normal print:px-1.5 text-right tabular-nums", line.amount === null && line.state === "done" && "font-semibold text-harvest-700")}>{price(line.amount, line.state)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 print:whitespace-normal print:px-1.5 text-right tabular-nums text-muted">{line.commission === null ? "—" : t.common.price(line.commission)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 print:whitespace-normal print:px-1.5 text-right tabular-nums">{line.net === null ? "—" : t.common.price(line.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </section>
  </div>;
}

export function PrintButton() {
  const t = useT();
  return <Button variant="secondary" data-print-hidden onClick={() => window.print()}><Printer aria-hidden="true" />{t.statement.print}</Button>;
}
