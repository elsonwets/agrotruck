import { useState } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { convexQuery } from "@convex-dev/react-query";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowLeft, CalendarDays, Check, Gauge, MapPin, Scale, Star } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Badge, Card } from "~/components/ui/card";
import { Button, buttonClass } from "~/components/ui/button";
import { FormMessage } from "~/components/ui/form";
import { DealRequestForm } from "~/components/trucks/deal-request-form";
import { AgroBadge, ConditionBadge, mainPrice, secondaryPrices } from "~/components/trucks/market-parts";
import { PhotoGallery } from "~/components/trucks/photo-gallery";
import { VehicleIcon } from "~/components/vehicle-icon";
import { dictFor } from "~/i18n";
import { cn } from "~/lib/cn";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { breadcrumbJsonLd, seo, SITE_URL } from "~/lib/seo";
import { useSession } from "~/lib/session";
import { CLASS_SECTIONS, isVehicleCategory, type Lang } from "~/shared/domain";
import { meterUnit } from "~/shared/marketplace";
import { sectionPath } from "~/components/trucks/marketplace-page";
import { zoneLabels } from "~/shared/zones";

const truckQuery = (slug: string) => convexQuery(api.trucks.bySlug, { slug });

export const Route = createFileRoute("/$lang/trucks/$slug")({
  loader: async ({ context, params }) => {
    const truck = await context.queryClient.ensureQueryData(truckQuery(params.slug));
    if (!truck) throw notFound();
    return truck;
  },
  head: ({ params, loaderData }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    if (!loaderData) return {};
    const truck = loaderData;
    const category = t.categories[truck.category].label;
    const zone = zoneLabels[truck.zone];
    const url = `${SITE_URL}/${lang}/trucks/${truck.slug}`;
    return seo({
      lang,
      path: `/trucks/${truck.slug}`,
      title: t.meta.truck(truck.name, category, zone),
      description: truck.kind === "marketplace"
        ? t.meta.marketplaceDescription(category, t.modes[truck.listingMode], zone)
        : t.meta.truckDescription(category, truck.capacityTons, zone, truck.ownerName ?? ""),
      image: truck.photoUrls[0],
      type: "product",
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "Vehicle",
          name: truck.name,
          url,
          vehicleConfiguration: category,
          ...(truck.brand ? { brand: { "@type": "Brand", name: truck.brand } } : {}),
          ...(truck.model ? { model: truck.model } : {}),
          ...(truck.photoUrls.length ? { image: truck.photoUrls } : {}),
          description: truck.description || undefined,
          // Location / vente : l'offre est portée par AgroTrucks (intermédiaire), jamais par le propriétaire.
          ...(truck.kind === "marketplace" && (truck.salePrice || truck.priceDay)
            ? { offers: { "@type": "Offer", price: truck.salePrice ?? truck.priceDay, priceCurrency: "XOF", seller: { "@type": "Organization", name: "AgroTrucks" } } }
            : {}),
          ...(truck.rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: truck.rating.overall, reviewCount: truck.rating.count, bestRating: 5, worstRating: 1 } } : {}),
        },
        breadcrumbJsonLd([
          { name: t.meta.siteName, url: `${SITE_URL}/${lang}` },
          // Location / vente : la rubrique (ex. « Engins à louer ») entre l'accueil et l'annonce.
          ...(truck.kind === "marketplace" && truck.vehicleClass && truck.listingMode !== "transport"
            ? [{ name: t.nav.sections[truck.listingMode][truck.vehicleClass], url: `${SITE_URL}/${lang}/${truck.listingMode}/${CLASS_SECTIONS[truck.vehicleClass]}` }]
            : []),
          { name: truck.name, url },
        ]),
      ],
    });
  },
  component: TruckPage,
});

function TruckPage() {
  const lang = useLang();
  const t = useT();
  const { slug } = Route.useParams();
  const { data: truck } = useSuspenseQuery(truckQuery(slug));
  const [photo, setPhoto] = useState(0);
  if (!truck) return null;
  if (truck.kind === "marketplace") return <MarketplacePage truck={truck} />;

  const facts = [
    { icon: <Scale />, label: t.truck.capacity, value: t.common.tonnes(truck.capacityTons) },
    { icon: <MapPin />, label: t.truck.zone, value: `${truck.location}, ${zoneLabels[truck.zone]}` },
    { icon: <VehicleIcon category={truck.category} />, label: t.producer.vehicle, value: t.categories[truck.category].label },
  ];

  return <div className="container-page py-8 sm:py-12">
    <Link to="/$lang" params={{ lang }} className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-900"><ArrowLeft className="size-4" aria-hidden="true" />{t.truck.back}</Link>

    <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.6fr)]">
      <div>
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-brand-50">
          {truck.photoUrls.length
            ? <img src={truck.photoUrls[photo]} alt={truck.name} width={1200} height={750} className="aspect-[16/10] w-full object-cover" />
            : <div className="grid aspect-[16/10] place-items-center text-brand-200"><VehicleIcon category={truck.category} className="size-24" strokeWidth={1.2} /><span className="sr-only">{t.truck.noPhoto}</span></div>}
        </div>
        {truck.photoUrls.length > 1 && <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {truck.photoUrls.map((url, index) => (
            <button key={url} type="button" onClick={() => setPhoto(index)} aria-pressed={index === photo} aria-label={`${truck.name} ${index + 1}`}
              className={cn("overflow-hidden rounded-xl border-2", index === photo ? "border-brand-800" : "border-transparent")}>
              <img src={url} alt="" loading="lazy" width={160} height={100} className="aspect-[16/10] w-full object-cover" />
            </button>
          ))}
        </div>}

        <div className="mt-8 flex flex-wrap gap-2">
          <Badge tone="brand">{t.modes[truck.listingMode]}</Badge>
          <Badge tone={truck.availability === "available" ? "success" : truck.availability === "in_transit" ? "harvest" : "danger"}>{t.availability[truck.availability]}</Badge>
        </div>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{truck.name}</h1>
        {(truck.brand || truck.model) && <p className="mt-1 text-muted">{[truck.brand, truck.model].filter(Boolean).join(" · ")}</p>}

        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label} className="rounded-2xl border border-line bg-white p-4">
              <span className="text-brand-700 [&_svg]:size-5" aria-hidden="true">{fact.icon}</span>
              <dt className="mt-3 text-xs text-muted">{fact.label}</dt>
              <dd className="mt-0.5 font-semibold">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {truck.description && <p className="mt-8 whitespace-pre-line text-lg leading-relaxed text-ink/85">{truck.description}</p>}

        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          <TagList title={t.truck.serviceZones} values={truck.serviceZones.map((zone) => zoneLabels[zone])} />
          <TagList title={t.truck.goods} values={truck.goods} />
        </div>

        <Ratings truckId={truck._id} rating={truck.rating} />
      </div>

      <aside>
        <Card className="sticky top-24 p-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.truck.owner}</p>
          <p className="mt-1 text-xl font-semibold">{truck.ownerName}</p>
          <div className="mt-5 grid gap-2">
            <Link to="/$lang/producer/new" params={{ lang }} search={{ category: isVehicleCategory(truck.category) ? truck.category : undefined }} className={buttonClass("primary", "lg")}>{t.truck.requestType}</Link>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-muted">{t.truck.contactHint}</p>
        </Card>
      </aside>
    </div>
  </div>;
}

type MarketplaceTruck = Extract<NonNullable<FunctionReturnType<typeof api.trucks.bySlug>>, { kind: "marketplace" }>;

// Location / vente : photos d'abord, état, régions et prix ; aucun contact, la demande part chez AgroTrucks.
function MarketplacePage({ truck }: { truck: MarketplaceTruck }) {
  const lang = useLang();
  const t = useT();
  const mode = truck.listingMode === "sale" ? "sale" : "rental";
  const price = mainPrice(truck, t);
  // Camion : kilométrage et charge utile ; engin : heures d'utilisation, pas de charge utile.
  const vehicleClass = truck.vehicleClass ?? "truck";
  const unit = meterUnit(vehicleClass);
  const facts = [
    { icon: <VehicleIcon category={truck.category} />, label: t.classes[vehicleClass].one, value: t.categories[truck.category].label },
    { icon: <MapPin />, label: t.truck.zone, value: `${truck.location}, ${zoneLabels[truck.zone]}` },
    ...(vehicleClass === "truck" ? [{ icon: <Scale />, label: t.truck.capacity, value: t.common.tonnes(truck.capacityTons) }] : []),
    ...(truck.year ? [{ icon: <CalendarDays />, label: t.market.year, value: String(truck.year) }] : []),
    ...(truck.meter !== null ? [{ icon: <Gauge />, label: t.market.meter[unit], value: t.market.meterValue[unit](truck.meter) }] : []),
  ];

  return <div className="container-page pb-28 pt-8 sm:pt-12 lg:pb-12">
    <Link to={sectionPath(mode, vehicleClass)} params={{ lang }} className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-900">
      <ArrowLeft className="size-4" aria-hidden="true" />{t.nav.sections[mode][vehicleClass]}
    </Link>

    <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.6fr)]">
      <div>
        <PhotoGallery photos={truck.photoUrls} name={truck.name} category={truck.category} />

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Badge tone="brand">{t.modes[truck.listingMode]}</Badge>
          <Badge tone="outline">{t.classes[vehicleClass].one}</Badge>
          <ConditionBadge condition={truck.condition} />
          <Badge tone={truck.availability === "available" ? "success" : truck.availability === "in_transit" ? "harvest" : "danger"}>{t.availability[truck.availability]}</Badge>
        </div>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{truck.name}</h1>
        {(truck.brand || truck.model) && <p className="mt-1 text-muted">{[truck.brand, truck.model].filter(Boolean).join(" · ")}</p>}
        <AgroBadge className="mt-4" />

        {truck.condition && <section className="mt-8 rounded-2xl border border-line bg-white p-5" aria-labelledby="condition-title">
          <h2 id="condition-title" className="text-lg font-semibold">{t.market.conditionTitle}</h2>
          <p className="mt-2 font-semibold text-brand-800">{t.market.conditions[truck.condition]} <span className="font-normal text-muted">— {t.market.conditionHints[truck.condition]}</span></p>
          {truck.conditionNotes && <p className="mt-2 whitespace-pre-line text-ink/85">{truck.conditionNotes}</p>}
        </section>}

        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label} className="rounded-2xl border border-line bg-white p-4">
              <span className="text-brand-700 [&_svg]:size-5" aria-hidden="true">{fact.icon}</span>
              <dt className="mt-3 text-xs text-muted">{fact.label}</dt>
              <dd className="mt-0.5 font-semibold">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {truck.description && <p className="mt-8 whitespace-pre-line text-lg leading-relaxed text-ink/85">{truck.description}</p>}

        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          <TagList title={t.market.regionsPublic[mode]} values={truck.serviceZones.map((zone) => zoneLabels[zone])} />
          {mode === "rental" && vehicleClass === "truck" && <TagList title={t.truck.goods} values={truck.goods} />}
        </div>
      </div>

      <aside>
        <Card id="request" className="sticky top-24 grid scroll-mt-20 gap-5 p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t.market.priceTitle}</p>
            <p className="mt-1 text-2xl font-bold text-brand-900">{price ?? t.market.priceOnRequest}</p>
            {secondaryPrices(truck, t).map((line) => <p key={line} className="text-sm text-muted">{line}</p>)}
          </div>
          <DealRequestForm truckId={truck._id} kind={mode} priceDay={truck.priceDay} negotiable={truck.negotiable}
            listedPrice={mode === "rental" ? truck.priceDay : truck.salePrice} />
          <div className="border-t border-line pt-4">
            <p className="text-sm font-semibold">{t.market.howTitle}</p>
            <ol className="mt-3 grid gap-2.5 text-sm text-muted">
              {t.market.howSteps.map((step, index) => (
                <li key={step} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-800 text-xs font-bold text-white">{index + 1}</span>{step}</li>
              ))}
            </ol>
          </div>
        </Card>
      </aside>
    </div>
    {/* Mobile : prix et action toujours visibles ; le bouton mène au formulaire de demande. */}
    <div data-print-hidden className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[var(--shadow-float)] lg:hidden">
      <p className="tabular min-w-0 flex-1 truncate font-bold text-brand-900">{price ?? t.market.priceOnRequest}</p>
      <a href="#request" className={buttonClass("primary", "md", "shrink-0")}>{t.market.cta[mode]}</a>
    </div>
  </div>;
}

function TagList({ title, values }: { title: string; values: string[] }) {
  if (!values.length) return null;
  return <section>
    <h2 className="text-lg font-semibold">{title}</h2>
    <ul className="mt-3 grid gap-2">{values.map((value) => <li key={value} className="flex items-center gap-2"><Check className="size-4 text-brand-600" aria-hidden="true" />{value}</li>)}</ul>
  </section>;
}

type Rating = { count: number; vehicleQuality: number; professionalism: number; reliability: number; overall: number } | null;
const criteria = ["vehicleQuality", "professionalism", "reliability"] as const;

function Ratings({ truckId, rating: initial }: { truckId: Id<"trucks">; rating: Rating }) {
  const t = useT();
  const lang = useLang();
  const { session, token } = useSession();
  const rate = useMutation(api.trucks.rate);
  // Avis réservé aux clients qui ont eu une mission livrée avec ce camion (audit M3).
  const canRate = useQuery(api.trucks.canRate, token ? { token, truckId } : "skip");
  const [rating, setRating] = useState(initial);
  const [scores, setScores] = useState({ vehicleQuality: 0, professionalism: 0, reliability: 0 });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    try {
      setRating(await rate({ token, truckId, ...scores }));
      setMessage({ ok: true, text: t.truck.rateThanks });
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error, t) });
    }
  };

  return <section className="mt-10 border-t border-line pt-8" aria-labelledby="ratings-title">
    <h2 id="ratings-title" className="text-lg font-semibold">{t.truck.rating}</h2>
    {rating
      ? <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-brand-800 p-4 text-white"><p className="flex items-center gap-1.5 text-3xl font-bold"><Star className="size-6 fill-harvest-400 text-harvest-400" aria-hidden="true" />{rating.overall.toLocaleString(t.locale)}</p><p className="mt-1 text-sm text-white/75">{t.truck.ratingCount(rating.count)}</p></div>
          {criteria.map((key) => <div key={key} className="rounded-2xl border border-line bg-white p-4"><p className="text-xs text-muted">{t.truck.criteria[key]}</p><p className="mt-1 text-xl font-semibold">{rating[key].toLocaleString(t.locale)} / 5</p></div>)}
        </div>
      : <p className="mt-2 text-muted">{t.truck.noRating}</p>}

    {canRate
      ? <form onSubmit={submit} className="mt-6 grid gap-4 rounded-2xl border border-line bg-white p-5">
          <p className="font-semibold">{t.truck.rateTitle}</p>
          {criteria.map((key) => (
            <fieldset key={key} className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm text-muted">{t.truck.criteria[key]}</legend>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button key={value} type="button" onClick={() => setScores({ ...scores, [key]: value })} aria-pressed={scores[key] === value} aria-label={`${t.truck.criteria[key]} ${value}/5`}
                    className="grid size-10 place-items-center rounded-lg hover:bg-harvest-100">
                    <Star className={cn("size-6", value <= scores[key] ? "fill-harvest-400 text-harvest-400" : "text-line")} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          {message && <FormMessage tone={message.ok ? "success" : "error"}>{message.text}</FormMessage>}
          <Button type="submit" disabled={criteria.some((key) => !scores[key])}>{t.truck.rateSubmit}</Button>
        </form>
      : !session && <p className="mt-4 text-sm text-muted"><Link to="/$lang/login" params={{ lang }} className="font-semibold text-brand-700 hover:underline">{t.nav.login}</Link> — {t.truck.rateLogin}</p>}
  </section>;
}
