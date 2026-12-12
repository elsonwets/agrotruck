import { createFileRoute } from "@tanstack/react-router";
import { validateCatalogSearch } from "~/components/trucks/catalog";
import { MarketplacePage, marketplaceQueries } from "~/components/trucks/marketplace-page";
import { dictFor } from "~/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/sale/trucks")({
  validateSearch: validateCatalogSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => Promise.all(marketplaceQueries("sale", "truck", deps).map((query) => context.queryClient.ensureQueryData(query))),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const { title, description } = dictFor(lang).meta.sections.sale.truck;
    return seo({ lang, path: "/sale/trucks", title, description });
  },
  component: SaleTrucksPage,
});

function SaleTrucksPage() {
  return <MarketplacePage mode="sale" vehicleClass="truck" search={Route.useSearch()} />;
}
