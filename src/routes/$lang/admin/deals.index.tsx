import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { FileText, MessageSquare } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { ConditionBadge, dealTone, mainPrice } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { Badge, Card, EmptyState, PageTitle, Tabs } from "~/components/ui/card";
import { Field, FormMessage, Input, Textarea } from "~/components/ui/form";
import { VehicleIcon } from "~/components/vehicle-icon";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { commissionActivity, commissionAmount, DEAL_STATUSES, nextDealStatuses, ratePercent, type DealStatus } from "~/shared/marketplace";
import { isVehicleClass, VEHICLE_CLASSES, type VehicleClass } from "~/shared/domain";
import { zoneLabels } from "~/shared/zones";

export const Route = createFileRoute("/$lang/admin/deals/")({
  validateSearch: (search: Record<string, unknown>): { status?: DealStatus; type?: VehicleClass } => ({
    status: DEAL_STATUSES.includes(search.status as DealStatus) ? (search.status as DealStatus) : undefined,
    type: isVehicleClass(search.type) ? search.type : undefined, // camions ou engins
  }),
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><AdminDeals /></SessionGate>,
});

type Deal = FunctionReturnType<typeof api.deals.adminList>["items"][number];

// Demandes location / vente : AgroTrucks rappelle le client et le propriétaire, note le prix convenu et sa
// commission, puis prépare le contrat. Les coordonnées des deux parties ne sont visibles qu'ici.
function AdminDeals() {
  const t = useT();
  const token = useToken();
  const lang = useLang();
  const { status, type } = Route.useSearch();
  const navigate = Route.useNavigate();
  const data = useQuery(api.deals.adminList, { token, status, vehicleClass: type });
  const classOptions = [["all", t.catalog.allTab] as const, ...VEHICLE_CLASSES.map((value) => [value, t.classes[value].label] as const)];
  const options = [["all", `${t.market.allStatuses} (${data?.total ?? "…"})`] as const, ...DEAL_STATUSES.map((value) => [value, `${t.market.status[value]} (${data?.counts[value] ?? "…"})`] as const)];

  return <>
    <PageTitle title={t.market.adminTitle} intro={t.market.adminIntro} />
    <div className="mt-6 flex flex-wrap gap-3">
      <Tabs label={t.catalog.tabsLabel} value={type ?? "all"} options={classOptions}
        onChange={(value) => void navigate({ to: "/$lang/admin/deals", params: { lang }, search: { status, type: value === "all" ? undefined : value }, replace: true })} />
      <Tabs label={t.admin.status} value={status ?? "all"} options={options}
        onChange={(value) => void navigate({ to: "/$lang/admin/deals", params: { lang }, search: { type, status: value === "all" ? undefined : value }, replace: true })} />
    </div>
    <div className="mt-5 grid gap-4">
      {data?.items.map((deal) => <DealCard key={deal._id} deal={deal} />)}
      {data === undefined && <p className="text-muted">{t.common.loading}</p>}
      {data?.items.length === 0 && <EmptyState title={t.market.noDeals} />}
    </div>
  </>;
}

function Party({ title, lines }: { title: string; lines: (string | null | undefined | false)[] }) {
  return <div className="rounded-xl bg-canvas p-3">
    <p className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</p>
    {lines.filter(Boolean).map((line, index) => <p key={index} className={index === 0 ? "font-semibold" : "text-sm"}>{line}</p>)}
  </div>;
}

function DealCard({ deal }: { deal: Deal }) {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const update = useMutation(api.deals.adminUpdate);
  // Commission pré-calculée selon la grille (location / vente, camion / engin) ; l'admin peut la modifier.
  const activity = commissionActivity(deal.kind, deal.truckClass);
  const suggest = (agreed: string) => commissionAmount(activity, agreed.trim() ? Number(agreed.replace(/\s/g, "")) : null);
  const [form, setForm] = useState({
    notes: deal.notes,
    agreedPrice: deal.agreedPrice?.toString() ?? "",
    commission: (deal.commission ?? suggest(deal.agreedPrice?.toString() ?? ""))?.toString() ?? "",
  });
  const [commissionEdited, setCommissionEdited] = useState(deal.commission !== undefined);
  const suggested = suggest(form.agreedPrice);
  const rate = t.pricing.rate(ratePercent(activity));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const truck = deal.truck;
  const amount = (value: string) => (value.trim() ? Number(value.replace(/\s/g, "")) : null);

  const save = async (status?: DealStatus) => {
    setBusy(true);
    setMessage(null);
    try {
      await update({ token, requestId: deal._id, status, notes: form.notes, agreedPrice: amount(form.agreedPrice), commission: amount(form.commission) });
      setMessage({ ok: true, text: t.market.saved });
    } catch (reason) {
      setMessage({ ok: false, text: errorMessage(reason, t) });
    } finally {
      setBusy(false);
    }
  };

  return <Card className="p-4 sm:p-5">
    <div className="flex flex-wrap items-start gap-4">
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-700">
        {truck?.photoUrl ? <img src={truck.photoUrl} alt="" className="size-full object-cover" /> : <VehicleIcon category={deal.truckCategory} className="size-7" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="brand">{t.modes[deal.kind]}</Badge>
          <Badge tone="outline">{t.classes[deal.truckClass].one}</Badge>
          <Badge tone={dealTone[deal.status]}>{t.market.status[deal.status]}</Badge>
          {truck && <ConditionBadge condition={truck.condition} />}
          {!truck && <Badge tone="danger">{t.market.vehicleGone}</Badge>}
          {truck?.hidden && <Badge tone="danger">{t.market.listingHidden}</Badge>}
        </div>
        <p className="mt-1.5 font-semibold">{deal.truckName}</p>
        <p className="text-sm text-muted">
          {t.market.received(t.common.dateTime(deal._creationTime))}
          {truck && ` · ${mainPrice(truck, t) ?? t.market.priceOnRequest}`}
          {deal.startDate && ` · ${t.market.period} : ${t.common.day(deal.startDate)}${deal.endDate ? ` → ${t.common.day(deal.endDate)}` : ""}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {truck && !truck.hidden && <Link to="/$lang/trucks/$slug" params={{ lang, slug: truck.slug }} className={buttonClass("ghost", "sm")}>{t.market.showListing}</Link>}
        <Link to="/$lang/admin/deals/$requestId" params={{ lang, requestId: deal._id }} className={buttonClass("primary", "sm")}><MessageSquare aria-hidden="true" />{t.messages.title}</Link>
        <Link to="/$lang/admin/deals/$requestId/contract" params={{ lang, requestId: deal._id }} className={buttonClass("secondary", "sm")}><FileText aria-hidden="true" />{t.market.contract}</Link>
      </div>
    </div>

    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <Party title={t.market.client} lines={[deal.clientName, deal.clientPhone, deal.clientZone && zoneLabels[deal.clientZone], deal.message && `« ${deal.message} »`]} />
      <Party title={t.market.owner} lines={deal.owner ? [deal.owner.company || deal.owner.name, deal.owner.company && deal.owner.name, deal.owner.phone, deal.owner.disabled && t.admin.blocked] : ["—"]} />
    </div>

    {deal.offerMin !== undefined && deal.offerMax !== undefined && <p className="mt-3 rounded-xl border border-harvest-300 bg-harvest-100 p-3 text-sm">
      <span className="font-semibold">{t.owner.offerTitle} :</span> {t.owner.offerRange(t.common.price(deal.offerMin), t.common.price(deal.offerMax))} {t.owner.offerUnit[deal.kind]}
      {" — "}<span className="font-semibold">{t.client.offerStatus[deal.offerStatus ?? "pending"]}</span>
    </p>}

    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field id={`agreed-${deal._id}`} label={t.market.agreedPrice}><Input id={`agreed-${deal._id}`} type="number" inputMode="numeric" min="0" value={form.agreedPrice} onChange={(event) => setForm({
        ...form, agreedPrice: event.target.value,
        // Tant que l'admin n'a pas saisi sa propre commission, elle suit le prix convenu.
        ...(commissionEdited ? {} : { commission: suggest(event.target.value)?.toString() ?? "" }),
      })} /></Field>
      <Field id={`commission-${deal._id}`} label={t.market.commission}><Input id={`commission-${deal._id}`} type="number" inputMode="numeric" min="0" value={form.commission} onChange={(event) => { setCommissionEdited(true); setForm({ ...form, commission: event.target.value }); }} />
        {suggested !== null && <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          {t.market.autoCommission(t.common.price(suggested), rate)}
          {form.commission !== String(suggested) && <button type="button" className="font-semibold text-brand-700 underline"
            onClick={() => { setCommissionEdited(false); setForm({ ...form, commission: String(suggested) }); }}>{t.market.applyCommission}</button>}
        </p>}
      </Field>
      <Field id={`notes-${deal._id}`} label={t.market.notes} className="sm:col-span-2"><Textarea id={`notes-${deal._id}`} rows={2} placeholder={t.market.notesPlaceholder} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
    </div>
    {message && <div className="mt-3"><FormMessage tone={message.ok ? "success" : "error"}>{message.text}</FormMessage></div>}
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void save()}>{t.common.save}</Button>
      {nextDealStatuses(deal.status).length > 0 && <span className="ml-1 text-sm font-semibold text-muted">{t.market.nextStep} :</span>}
      {nextDealStatuses(deal.status).map((next) => (
        <Button key={next} size="sm" variant={next === "cancelled" ? "ghost" : "primary"} className={next === "cancelled" ? "text-[#a3201b]" : undefined} disabled={busy} onClick={() => void save(next)}>
          {t.market.status[next]}
        </Button>
      ))}
    </div>
    <details className="mt-3 text-sm text-muted">
      <summary className="cursor-pointer font-semibold">{t.market.history}</summary>
      <ul className="mt-2 grid gap-1">{deal.history.map((step) => <li key={step.at}>{t.common.dateTime(step.at)} — {t.market.status[step.status]}</li>)}</ul>
    </details>
  </Card>;
}
