import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { SessionGate } from "~/components/session-gate";
import { periodOf, PeriodPicker, PrintButton, StatementView, validateStatementSearch } from "~/components/statement/statement-view";
import { Badge, CardsSkeleton, PageTitle } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";

export const Route = createFileRoute("/$lang/admin/statements/$userId")({
  validateSearch: validateStatementSearch,
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["admin"]}><UserStatement /></SessionGate>,
});

// Admin : le bilan d'un utilisateur (même vue que « Mon bilan »).
function UserStatement() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { userId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const period = periodOf(search);
  const data = useQuery(api.statements.forUser, { token, userId: userId as Id<"users">, ...period });
  const name = data ? data.user.companyName || data.user.displayName : "…";
  return <>
    <div data-print-hidden>
      <Link to="/$lang/admin/statements" params={{ lang }} search={search} className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-900">
        <ArrowLeft className="size-4" aria-hidden="true" />{t.statement.back}
      </Link>
      <div className="mt-3"><PageTitle title={t.statement.userTitle(name)} intro={data ? [data.user.companyName && data.user.displayName, data.user.phone].filter(Boolean).join(" · ") : undefined} actions={<PrintButton />} /></div>
      {data && <div className="mt-2 flex flex-wrap gap-1.5">{data.user.profiles.map((profile) => <Badge key={profile} tone="brand">{t.roles[profile]}</Badge>)}</div>}
    </div>
    <div className="mt-6"><PeriodPicker search={search} onChange={(next) => void navigate({ search: next, replace: true })} /></div>
    <div className="mt-6">{data ? <StatementView data={data} period={period} title={name} /> : <CardsSkeleton label={t.common.loading} />}</div>
  </>;
}
