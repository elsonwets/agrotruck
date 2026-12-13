import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { periodOf, PeriodPicker, PrintButton, StatementView, validateStatementSearch } from "~/components/statement/statement-view";
import { CardsSkeleton, PageTitle } from "~/components/ui/card";
import { dictFor } from "~/i18n";
import { useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { PROFILES, type Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/statement")({
  validateSearch: validateStatementSearch,
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).statement.title),
  component: () => <SessionGate roles={[...PROFILES]}><MyStatement /></SessionGate>,
});

// « Mon bilan » : les contrats du compte connecté sur la période, tous profils confondus (Convex ne renvoie que les
// siens).
function MyStatement() {
  const t = useT();
  const token = useToken();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const period = periodOf(search);
  const data = useQuery(api.statements.mine, { token, ...period });
  return <>
    <div data-print-hidden><PageTitle title={t.statement.title} intro={t.statement.intro} actions={<PrintButton />} /></div>
    <div className="mt-6"><PeriodPicker search={search} onChange={(next) => void navigate({ search: next, replace: true })} /></div>
    <div className="mt-6">{data ? <StatementView data={data} period={period} title={t.statement.title} /> : <CardsSkeleton label={t.common.loading} />}</div>
  </>;
}
