import { createFileRoute } from "@tanstack/react-router";
import { validateCatalogSearch } from "~/components/trucks/catalog";
import { MarketplacePage, marketplaceQueries } from "~/components/trucks/marketplace-page";
import { dictFor } from "~/i18n";
import { seo } from "~/lib/seo";
import type { Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/rental/machinery")({
  validateSearch: validateCatalogSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => Promise.all(marketplaceQueries("rental", "machine", deps).map((query) => context.queryClient.ensureQueryData(query))),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const { title, description } = dictFor(lang).meta.sections.rental.machine;
    return seo({ lang, path: "/rental/machinery", title, description });
  },
  component: RentalMachineryPage,
});

function RentalMachineryPage() {
  return <MarketplacePage mode="rental" vehicleClass="machine" search={Route.useSearch()} />;
}
