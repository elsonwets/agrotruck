import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2 } from "~/components/ui/icons";
import { Catalog, catalogQuery, validateCatalogSearch } from "~/components/trucks/catalog";
import { sectionPath } from "~/components/trucks/marketplace-page";
import { buttonClass } from "~/components/ui/button";
import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { organizationJsonLd, seo, websiteJsonLd } from "~/lib/seo";
import { VEHICLE_CLASSES, type Lang, type VehicleClass } from "~/shared/domain";

export const Route = createFileRoute("/$lang/")({
  validateSearch: validateCatalogSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(catalogQuery(deps, { mode: deps.mode ?? "transport" })),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({ lang, path: "", title: t.meta.home.title, description: t.meta.home.description, jsonLd: [organizationJsonLd(lang), websiteJsonLd(lang)] });
  },
  component: HomePage,
});

// Les 3 étapes en images : la marchandise, le véhicule qui répond, le gros porteur qui livre.
const stepArt: ArtName[] = ["sac_cajou", "camionnette", "camion"];
// Rubriques location / vente : le camion pour les camions, le tracteur pour les engins.
const classArt: Record<VehicleClass, ArtName> = { truck: "camion", machine: "tracteur" };

function HomePage() {
  const lang = useLang();
  const t = useT();
  const search = Route.useSearch();

  return <>
    {/* En-tête : 5 h 30, un camion qu'on charge au bord du village pendant la campagne de cajou. Le ciel vide porte le titre. */}
    <section className="hero-dawn relative flex flex-col overflow-hidden border-b border-line lg:block">
      <picture className="order-last">
        <source media="(min-width: 1024px)" srcSet="/images/hero.webp" />
        <img src="/images/hero-1200.webp" alt="" width={2400} height={1029} fetchPriority="high" decoding="async"
          className="block aspect-[4/3] w-full object-cover object-[78%_100%] sm:aspect-[16/9] lg:absolute lg:inset-0 lg:aspect-auto lg:h-full lg:object-[100%_100%]" />
      </picture>
      <div className="container-page relative py-8 sm:py-12 lg:min-h-[600px] lg:py-16 xl:min-h-[640px]">
        <div className="max-w-xl">
          <p className="inline-flex rounded-full bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-brand-800">{t.home.eyebrow}</p>
          <h1 className="mt-4 text-balance text-4xl font-bold leading-[1.1] tracking-tight text-ink sm:text-5xl">{t.home.title}</h1>
          <p className="mt-4 text-lg text-ink/80">{t.home.subtitle}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/$lang/signup" params={{ lang }} search={{ profile: "producer" }} className={buttonClass("primary", "lg")}>{t.home.ctaProducer}</Link>
            <Link to="/$lang/signup" params={{ lang }} search={{ profile: "transporter" }} className={buttonClass("secondary", "lg")}>{t.home.ctaTransporter}</Link>
          </div>
        </div>
      </div>
    </section>

    <section aria-labelledby="steps-title" className="border-b border-line bg-white">
      <div className="container-page py-12">
        <h2 id="steps-title" className="text-xl font-bold text-ink">{t.home.stepsTitle}</h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3">
          {t.home.steps.map((step, index) => <li key={step.title} className="flex gap-4 sm:flex-col">
            <span className="dawn-tile grid size-24 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-card)] sm:h-40 sm:w-full"><VehicleArt name={stepArt[index]!} className="size-24 sm:size-44" /></span>
            <div>
              <p className="font-semibold text-ink">{index + 1}. {step.title}</p>
              <p className="mt-1 text-sm text-muted">{step.text}</p>
            </div>
          </li>)}
        </ol>
        <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-3 border-t border-line pt-6 text-sm text-ink">
          {t.home.trust.map((item) => <li key={item} className="flex items-center gap-2"><CheckCircle2 className="size-5 shrink-0 text-brand-600" aria-hidden="true" />{item}</li>)}
        </ul>
      </div>
    </section>

    <div className="container-page py-12 sm:py-16">
      {/* Accueil = transport ; la location et la vente ont leurs rubriques (blocs ci-dessous et menu). */}
      <Catalog search={search} lock={{ mode: search.mode ?? "transport" }} pageSize={9} />
    </div>

    {/* Location et vente : quatre rubriques séparées, camions et engins. */}
    <section aria-labelledby="market-title" className="border-t border-line bg-white">
      <div className="container-page py-12">
        <h2 id="market-title" className="text-xl font-bold">{t.home.marketTitle}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">{t.home.marketText}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["rental", "sale"] as const).flatMap((mode) => VEHICLE_CLASSES.map((vehicleClass) => <li key={`${mode}-${vehicleClass}`}>
            <Link to={sectionPath(mode, vehicleClass)} params={{ lang }} className="group flex h-full items-center gap-3 rounded-[var(--radius-card)] border border-line bg-white p-3 hover:border-brand-200 hover:bg-brand-50">
              <span className="dawn-tile grid size-16 shrink-0 place-items-center rounded-in-3"><VehicleArt name={classArt[vehicleClass]} className="size-14" /></span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold text-ink">{t.nav.sections[mode][vehicleClass]}<ArrowRight className="size-4 text-brand-700" aria-hidden="true" /></span>
                <span className="mt-0.5 block text-xs leading-snug text-muted">{t.classes[vehicleClass].hint}</span>
              </span>
            </Link>
          </li>))}
        </ul>
      </div>
    </section>

    <section className="bg-brand-800 text-white">
      <div className="container-page flex flex-col items-start justify-between gap-8 py-12 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <span className="flex shrink-0 items-end" aria-hidden="true">
            <VehicleArt name="camion" className="size-24" />
            <VehicleArt name="camionnette" className="-ml-4 size-20" />
            <VehicleArt name="moto_tricycle" className="-ml-4 size-16" />
          </span>
          <div>
            <h2 className="text-2xl font-bold">{t.home.ctaBandTitle}</h2>
            <p className="mt-2 max-w-xl text-white/80">{t.home.ctaBandText}</p>
          </div>
        </div>
        <Link to="/$lang/signup" params={{ lang }} search={{ profile: "transporter" }} className={buttonClass("harvest", "lg")}>{t.home.ctaBandButton}</Link>
      </div>
    </section>
  </>;
}
