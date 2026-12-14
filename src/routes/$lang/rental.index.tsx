import { createFileRoute, redirect } from "@tanstack/react-router";
import { validateCatalogSearch } from "~/components/trucks/catalog";
import { MarketplacePage, marketplaceQueries, sectionPath } from "~/components/trucks/marketplace-page";
import { dictFor } from "~/i18n";
import { seo } from "~/lib/seo";
import { classOfType, type Lang } from "~/shared/domain";

// /rental : les deux rubriques (camions et engins). Un ancien lien filtré (?category=…, ?zone=…) mène à la rubrique
// du type demandé (camions si le type n'est pas précisé).
export const Route = createFileRoute("/$lang/rental/")({
  validateSearch: validateCatalogSearch,
  beforeLoad: ({ search, params }) => {
    if (search.category || search.zone) {
      throw redirect({ to: sectionPath("rental", search.category ? classOfType(search.category) : "truck"), params, search: { category: search.category, zone: search.zone }, statusCode: 301 });
    }
  },
  loader: ({ context }) => Promise.all(marketplaceQueries("rental", undefined, {}).map((query) => context.queryClient.ensureQueryData(query))),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({ lang, path: "/rental", title: t.meta.rental.title, description: t.meta.rental.description });
  },
  component: () => <MarketplacePage mode="rental" search={{}} />,
});
