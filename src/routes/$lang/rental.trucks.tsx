import { createFileRoute } from "@tanstack/react-router";
import { validateCatalogSearch } from "~/components/trucks/catalog";
import { MarketplacePage, marketplaceQueries } from "~/components/trucks/marketplace-page";
import { dictFor } from "~/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/rental/trucks")({
  validateSearch: validateCatalogSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => Promise.all(marketplaceQueries("rental", "truck", deps).map((query) => context.queryClient.ensureQueryData(query))),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const { title, description } = dictFor(lang).meta.sections.rental.truck;
    return seo({ lang, path: "/rental/trucks", title, description });
  },
  component: RentalTrucksPage,
});

function RentalTrucksPage() {
  return <MarketplacePage mode="rental" vehicleClass="truck" search={Route.useSearch()} />;
}
