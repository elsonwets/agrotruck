import { createFileRoute } from "@tanstack/react-router";
import { validateCatalogSearch } from "~/components/trucks/catalog";
import { MarketplacePage, marketplaceQueries } from "~/components/trucks/marketplace-page";
import { dictFor } from "~/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/sale/machinery")({
  validateSearch: validateCatalogSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => Promise.all(marketplaceQueries("sale", "machine", deps).map((query) => context.queryClient.ensureQueryData(query))),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const { title, description } = dictFor(lang).meta.sections.sale.machine;
    return seo({ lang, path: "/sale/machinery", title, description });
  },
  component: SaleMachineryPage,
});

function SaleMachineryPage() {
  return <MarketplacePage mode="sale" vehicleClass="machine" search={Route.useSearch()} />;
}
