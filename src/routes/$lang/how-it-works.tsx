import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronDown, WifiOff } from "~/components/ui/icons";
import { buttonClass } from "~/components/ui/button";
import { Card, PageHero } from "~/components/ui/card";
import { AgroBadge } from "~/components/trucks/market-parts";
import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/how-it-works")({
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({
      lang, path: "/how-it-works", title: t.meta.howItWorks.title, description: t.meta.howItWorks.description,
      jsonLd: [{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: t.howItWorks.faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
      }],
    });
  },
  component: HowItWorksPage,
});

function Steps({ title, steps, cta, art }: { title: string; steps: string[]; cta: React.ReactNode; art: ArtName }) {
  return <Card className="overflow-hidden">
    <div className="dawn-tile grid h-40 place-items-center"><VehicleArt name={art} className="h-32 w-auto" /></div>
    <div className="p-6 sm:p-8">
    <h2 className="text-xl font-bold">{title}</h2>
    <ol className="mt-6 grid gap-4">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-800 text-sm font-bold text-white">{index + 1}</span>
          <p className="pt-1.5">{step}</p>
        </li>
      ))}
    </ol>
    <div className="mt-8">{cta}</div>
    </div>
  </Card>;
}

function HowItWorksPage() {
  const lang = useLang();
  const t = useT();
  return <div className="container-page py-12 sm:py-16">
    <PageHero title={t.howItWorks.title} intro={t.howItWorks.intro} art="camion" />

    <div className="mt-10 grid gap-6 lg:grid-cols-2">
      <Steps art="sac_cajou" title={t.howItWorks.producerTitle} steps={t.howItWorks.producerSteps}
        cta={<Link to="/$lang/signup" params={{ lang }} search={{ profile: "producer" }} className={buttonClass("primary")}>{t.home.ctaProducer}</Link>} />
      <Steps art="camionnette" title={t.howItWorks.transporterTitle} steps={t.howItWorks.transporterSteps}
        cta={<Link to="/$lang/signup" params={{ lang }} search={{ profile: "transporter" }} className={buttonClass("secondary")}>{t.home.ctaBandButton}</Link>} />
    </div>

    <section className="mt-16" aria-labelledby="market-title">
      <AgroBadge />
      <h2 id="market-title" className="mt-4 text-2xl font-bold sm:text-3xl">{t.howItWorks.marketTitle}</h2>
      <p className="mt-2 max-w-3xl text-lg text-muted">{t.howItWorks.marketIntro}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Steps art="camion" title={t.howItWorks.marketClientTitle} steps={t.howItWorks.marketClientSteps}
          cta={<Link to="/$lang/rental" params={{ lang }} className={buttonClass("primary")}>{t.client.browse}</Link>} />
        <Steps art="tracteur" title={t.howItWorks.marketOwnerTitle} steps={t.howItWorks.marketOwnerSteps}
          cta={<Link to="/$lang/signup" params={{ lang }} search={{ profile: "owner" }} className={buttonClass("secondary")}>{t.profiles.cards.owner.title}</Link>} />
      </div>
    </section>

    <section className="mt-6 flex gap-4 rounded-[var(--radius-card)] bg-brand-800 p-6 text-white sm:p-8">
      <WifiOff className="size-8 shrink-0 text-harvest-300" aria-hidden="true" />
      <div>
        <h2 className="text-xl font-bold">{t.howItWorks.offlineTitle}</h2>
        <p className="mt-2 max-w-3xl text-white/80">{t.howItWorks.offlineText}</p>
      </div>
    </section>

    <section className="mx-auto mt-16 max-w-3xl" aria-labelledby="faq-title">
      <h2 id="faq-title" className="text-2xl font-bold">{t.howItWorks.faqTitle}</h2>
      <div className="mt-6 grid gap-3">
        {t.howItWorks.faq.map(({ q, a }) => (
          <details key={q} className="group rounded-2xl border border-line bg-white p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
              {q}<ChevronDown className="size-5 shrink-0 text-brand-700 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="mt-3 text-muted">{a}</p>
          </details>
        ))}
      </div>
    </section>
  </div>;
}
