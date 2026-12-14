import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer, TriangleAlert } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { SessionGate } from "~/components/session-gate";
import { mainPrice, secondaryPrices } from "~/components/trucks/market-parts";
import { Button, buttonClass } from "~/components/ui/button";
import { CardsSkeleton, EmptyState } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { useNow } from "~/lib/use-now";
import { rentalDays } from "~/shared/marketplace";
import { zoneLabels } from "~/shared/zones";

export const Route = createFileRoute("/$lang/admin/deals/$requestId/contract")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><Contract /></SessionGate>,
});

// Contrat pré-rempli d'une demande, à imprimer ou enregistrer en PDF (impression du navigateur). Modèle à faire
// valider juridiquement : le bandeau le dit, à l'écran comme sur papier.
function Contract() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { requestId } = Route.useParams();
  const deal = useQuery(api.deals.adminGet, { token, requestId: requestId as Id<"dealRequests"> });
  const today = useNow(3_600_000);
  if (deal === undefined) return <CardsSkeleton label={t.common.loading} />;
  if (!deal) return <EmptyState title={t.errors.not_found ?? ""} />;

  const c = t.contract;
  const kind = deal.kind;
  const truck = deal.truck;
  const blank = c.blank;
  const days = rentalDays(deal.startDate, deal.endDate);
  const owner = deal.owner;
  const row = (label: string, value: string | null | undefined) => <tr><th className="w-2/5 py-1.5 pr-4 text-left align-top font-semibold">{label}</th><td className="py-1.5">{value || blank}</td></tr>;
  const listed = truck ? [mainPrice(truck, t), ...secondaryPrices(truck, t)].filter(Boolean).join(" · ") : null;

  return <div>
    <div data-print-hidden className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link to="/$lang/admin/deals/$requestId" params={{ lang, requestId }} className={buttonClass("ghost", "sm")}><ArrowLeft aria-hidden="true" />{c.back}</Link>
      <Button onClick={() => window.print()}><Printer aria-hidden="true" />{c.print}</Button>
    </div>

    <article className="mx-auto max-w-3xl rounded-[var(--radius-card)] border border-line bg-white p-6 text-[15px] leading-relaxed text-ink sm:p-10 print:max-w-none print:border-0 print:p-0">
      <p className="flex gap-2 rounded-xl border-2 border-[#a3201b] bg-flag-50 p-3 text-sm font-bold text-[#a3201b]">
        <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />{c.draft}
      </p>
      <header className="mt-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand-700">AgroTrucks by Badora</p>
        <h1 className="mt-2 text-2xl font-bold">{c.title[kind]}</h1>
        <p className="mt-1 text-sm text-muted">{c.reference(deal._id.slice(-8).toUpperCase(), t.common.date(today))}</p>
      </header>

      <h2 className="mt-8 text-lg font-bold">{c.partiesTitle}</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-3 print:grid-cols-3">
        <section>
          <h3 className="font-semibold">{c.ownerRole[kind]}</h3>
          <table className="mt-1 w-full text-sm"><tbody>
            {row(c.name, owner?.name)}{row(c.company, owner?.company)}{row(c.phone, owner?.phone)}{row(c.idNumber, null)}
          </tbody></table>
        </section>
        <section>
          <h3 className="font-semibold">{c.clientRole[kind]}</h3>
          <table className="mt-1 w-full text-sm"><tbody>
            {row(c.name, deal.clientName)}{row(c.phone, deal.clientPhone)}{row(c.region, deal.clientZone && zoneLabels[deal.clientZone])}{row(c.idNumber, null)}
          </tbody></table>
        </section>
        <section>
          <h3 className="font-semibold">{c.intermediaryRole}</h3>
          <p className="mt-1 text-sm">{c.intermediary}</p>
        </section>
      </div>

      <h2 className="mt-8 text-lg font-bold">{c.vehicleTitle}</h2>
      <table className="mt-2 w-full text-sm"><tbody>
        {row(c.category, t.categories[deal.truckCategory].label)}
        {row(t.transporter.truckName, deal.truckName)}
        {row(c.brandModel, truck && [truck.brand, truck.model].filter(Boolean).join(" ") || null)}
        {row(t.market.year, truck?.year ? String(truck.year) : null)}
        {row(c.plate, truck?.plate)}
        {row(truck ? t.market.meter[truck.meterUnit] : t.market.meter.km, truck?.meter != null ? t.market.meterValue[truck.meterUnit](truck.meter) : null)}
        {row(c.declaredCondition, truck?.condition ? `${t.market.conditions[truck.condition]}${truck.conditionNotes ? ` — ${truck.conditionNotes}` : ""}` : null)}
      </tbody></table>
      {truck && <p className="mt-2 text-sm">{c.photos(truck.photoCount)}</p>}

      <h2 className="mt-8 text-lg font-bold">{c.termsTitle[kind]}</h2>
      {kind === "rental"
        ? <>
            <p className="mt-2">{c.rentalPeriod(deal.startDate ? t.common.day(deal.startDate) : blank, deal.endDate ? t.common.day(deal.endDate) : deal.startDate ? t.common.day(deal.startDate) : blank, days ? c.days(days) : blank)}</p>
            <p className="mt-1">{c.rentalRegions(truck?.serviceZones.map((zone) => zoneLabels[zone]).join(", ") || blank)}</p>
          </>
        : <p className="mt-2">{c.saleObject}</p>}

      <h2 className="mt-8 text-lg font-bold">{c.priceTitle}</h2>
      <table className="mt-2 w-full text-sm"><tbody>
        {row(c.listedPrice, listed)}
        {deal.offerMin !== undefined && deal.offerMax !== undefined && deal.offerStatus === "accepted"
          && row(t.owner.offerTitle, `${t.owner.offerRange(t.common.price(deal.offerMin), t.common.price(deal.offerMax))} ${t.owner.offerUnit[kind]} — ${t.client.offerStatus.accepted}`)}
        {row(c.agreedPrice, deal.agreedPrice !== undefined ? t.common.price(deal.agreedPrice) : null)}
        {row(t.market.commission.replace(/\s*\(FCFA\)$/, ""), deal.commission !== undefined ? t.common.price(deal.commission) : null)}
        {row(c.netToOwner, deal.agreedPrice !== undefined && deal.commission !== undefined ? t.common.price(deal.agreedPrice - deal.commission) : null)}
        {kind === "rental" && row(c.deposit, null)}
        {row(c.paymentTerms, null)}
      </tbody></table>

      <h2 className="mt-8 text-lg font-bold">{c.roleTitle}</h2>
      <p className="mt-2">{c.roleText}</p>
      <p className="mt-2">{c.commission(deal.commission !== undefined ? t.common.price(deal.commission) : blank)}</p>

      <h2 className="mt-8 text-lg font-bold">{c.clausesTitle}</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5">{c.clauses[kind].map((clause) => <li key={clause}>{clause}</li>)}</ol>

      <h2 className="mt-8 text-lg font-bold">{c.disputesTitle}</h2>
      <p className="mt-2">{c.disputesText}</p>

      <p className="mt-8">{c.signedAt}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-3 print:grid-cols-3">
        {[c.ownerRole[kind], c.clientRole[kind], c.intermediaryRole].map((who) => (
          <div key={who} className="rounded-xl border border-line p-3">
            <p className="text-sm font-semibold">{who}</p>
            <p className="mt-1 text-xs text-muted">{c.signature}</p>
            <div className="h-20" />
          </div>
        ))}
      </div>
    </article>
  </div>;
}
