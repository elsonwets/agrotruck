import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { TruckForm } from "~/components/trucks/truck-form";
import { CardsSkeleton, PageTitle } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";

export const Route = createFileRoute("/$lang/owner/listings/new")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><NewListing /></SessionGate>,
});

function NewListing() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const navigate = useNavigate();
  const me = useQuery(api.users.me, { token });
  const toList = () => void navigate({ to: "/$lang/owner/listings", params: { lang } });
  if (!me) return <CardsSkeleton label={t.common.loading} />;
  return <div className="mx-auto max-w-3xl">
    <PageTitle title={t.owner.formNew} intro={t.owner.intro} />
    <div className="mt-6"><TruckForm modes={["rental", "sale"]} defaultZones={me.ownerZones} onSaved={toList} onBack={toList} /></div>
  </div>;
}
