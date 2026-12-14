import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, FileSignature, Handshake, MessageSquare, Route as RouteIcon, Sprout, Wallet } from "~/components/ui/icons";
import { buttonClass } from "~/components/ui/button";
import { Badge, Card } from "~/components/ui/card";
import { dictFor, type Dict } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";
import { COMMISSION_ACTIVITIES, ownerPayout, ratePercent, type CommissionActivity } from "~/shared/marketplace";
import { sectionPath } from "~/components/trucks/marketplace-page";

export const Route = createFileRoute("/$lang/pricing")({
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({ lang, path: "/pricing", title: t.meta.pricing.title, description: t.meta.pricing.description });
  },
  component: PricingPage,
});

// Montants des exemples (FCFA) ; la commission est calculée avec la grille partagée, jamais écrite en dur.
const EXAMPLES: Record<CommissionActivity, { amount: number; days?: number; perDay?: number }> = {
  transport: { amount: 200_000 },
  rental_truck: { days: 5, perDay: 85_000, amount: 5 * 85_000 },
  rental_machine: { days: 3, perDay: 60_000, amount: 3 * 60_000 },
  sale_truck: { amount: 15_000_000 },
  sale_machine: { amount: 12_000_000 },
};

function exampleText(t: Dict, activity: CommissionActivity): string {
  const { amount, days, perDay } = EXAMPLES[activity];
  const price = t.common.price(amount);
  if (activity === "transport") return t.pricing.examples.transport(price);
  if (activity === "rental_truck" || activity === "rental_machine") return t.pricing.examples[activity](days!, t.common.price(perDay!), price);
  return t.pricing.examples[activity](price);
}

// Annonces concernées par chaque ligne de la grille (le transport : le catalogue de l'accueil).
const listingsPath = (activity: CommissionActivity) =>
  activity === "transport" ? "/$lang" as const
    : sectionPath(activity.startsWith("rental") ? "rental" : "sale", activity.endsWith("machine") ? "machine" : "truck");

const payee = (activity: CommissionActivity) => (activity === "transport" ? "transport" : activity.startsWith("rental") ? "rental" : "sale");

const principleIcons = [Sprout, BadgeCheck, Wallet];
const coverIcons = [Handshake, FileSignature, MessageSquare, RouteIcon];

// Inscription et publication gratuites ; commission seulement quand le contrat aboutit (grille de src/shared).
function PricingPage() {
  const lang = useLang();
  const t = useT();
  return <div className="container-page py-12 sm:py-16">
    <header className="mx-auto max-w-3xl text-center">
      <Badge tone="harvest" className="px-3 py-1.5 text-sm">{t.pricing.badge}</Badge>
      <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">{t.pricing.title}</h1>
      <p className="mt-4 text-lg text-muted">{t.pricing.intro}</p>
    </header>

    <div className="mt-12 grid gap-4 md:grid-cols-3">
      {t.pricing.principles.map((principle, index) => {
        const Icon = principleIcons[index] ?? Sprout;
        return <Card key={principle.title} className="p-6">
          <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-800"><Icon className="size-6" aria-hidden="true" /></span>
          <h2 className="mt-4 text-lg font-bold">{principle.title}</h2>
          <p className="mt-1 text-muted">{principle.text}</p>
        </Card>;
      })}
    </div>

    <section className="mt-16" aria-labelledby="grid-title">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="grid-title" className="text-2xl font-bold sm:text-3xl">{t.pricing.gridTitle}</h2>
          <p className="mt-1 text-muted">{t.pricing.gridIntro}</p>
        </div>
      </div>
      <div className="mt-6 overflow-hidden rounded-[var(--radius-card)] border border-line bg-white">
        <div className="hidden grid-cols-[minmax(0,1.1fr)_8rem_minmax(0,1.6fr)] gap-6 border-b border-line bg-canvas px-6 py-3 text-xs font-semibold uppercase tracking-wider text-muted md:grid">
          <span>{t.pricing.activityHeader}</span><span>{t.pricing.rateHeader}</span><span>{t.pricing.exampleHeader}</span>
        </div>
        <ul>
          {COMMISSION_ACTIVITIES.map((activity) => (
            <li key={activity} className="grid gap-3 border-b border-line px-5 py-5 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_8rem_minmax(0,1.6fr)] md:items-center md:gap-6 md:px-6">
              <div>
                <p className="font-semibold">{t.pricing.activities[activity].label}</p>
                <p className="text-sm text-muted">{t.pricing.activities[activity].hint}</p>
                <Link to={listingsPath(activity)} params={{ lang }} className="mt-1.5 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                  {t.pricing.seeListings}<ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
              <p className="text-3xl font-bold text-brand-800">{t.pricing.rate(ratePercent(activity))}</p>
              <div className="border-t border-line pt-3 text-sm">
                <p>{exampleText(t, activity)}</p>
                {(() => {
                  // Le client paie le prix ; la commission est déduite de ce que reçoit le transporteur ou le propriétaire.
                  const split = ownerPayout(activity, EXAMPLES[activity].amount)!;
                  return <ul className="mt-2 grid gap-0.5">
                    <li>{t.pricing.clientPays(t.common.price(EXAMPLES[activity].amount))}</li>
                    <li>{t.pricing.receives(t.pricing.payee[payee(activity)], t.common.price(split.net))}</li>
                    <li className="font-semibold text-brand-900">{t.pricing.commissionOf(t.common.price(split.commission))}</li>
                  </ul>;
                })()}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-sm text-muted">{t.pricing.whoPays}</p>
    </section>

    <section className="mt-16" aria-labelledby="covers-title">
      <h2 id="covers-title" className="text-2xl font-bold sm:text-3xl">{t.pricing.coversTitle}</h2>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {t.pricing.covers.map((cover, index) => {
          const Icon = coverIcons[index] ?? Handshake;
          return <div key={cover.title} className="rounded-2xl border border-line bg-white p-5">
            <Icon className="size-6 text-brand-700" aria-hidden="true" />
            <h3 className="mt-3 font-semibold">{cover.title}</h3>
            <p className="mt-1 text-sm text-muted">{cover.text}</p>
          </div>;
        })}
      </div>
    </section>

    <section className="mt-16 rounded-[var(--radius-card)] bg-brand-800 p-8 text-center text-white sm:p-12">
      <h2 className="text-2xl font-bold sm:text-3xl">{t.pricing.ctaTitle}</h2>
      <p className="mx-auto mt-2 max-w-2xl text-white/80">{t.pricing.ctaText}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/$lang/signup" params={{ lang }} className={buttonClass("harvest", "lg")}>{t.pricing.cta}</Link>
        <Link to="/$lang/how-it-works" params={{ lang }} className={buttonClass("secondary", "lg")}>{t.pricing.ctaSecondary}</Link>
      </div>
    </section>
  </div>;
}
