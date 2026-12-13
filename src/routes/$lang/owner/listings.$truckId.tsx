import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { TruckForm } from "~/components/trucks/truck-form";
import { CardsSkeleton, EmptyState, PageTitle } from "~/components/ui/card";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";

export const Route = createFileRoute("/$lang/owner/listings/$truckId")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["owner"]}><EditListing /></SessionGate>,
});

function EditListing() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const navigate = useNavigate();
  const { truckId } = Route.useParams();
  const listings = useQuery(api.trucks.mine, { token, scope: "marketplace" });
  const remove = useMutation(api.trucks.remove);
  const truck = listings?.find((item) => item._id === truckId);
  const toList = () => void navigate({ to: "/$lang/owner/listings", params: { lang } });

  if (listings === undefined) return <CardsSkeleton label={t.common.loading} />;
  if (!truck) return <EmptyState title={t.errors.not_found ?? ""} />;

  return <div className="mx-auto max-w-3xl">
    <PageTitle title={t.owner.formEdit} intro={truck.name} />
    <div className="mt-6"><TruckForm truck={truck} modes={["rental", "sale"]} onSaved={toList} onBack={toList}
      deleteLabel={t.owner.deleteListing} onDelete={async () => { await remove({ token, truckId: truck._id }); toList(); }} /></div>
  </div>;
}
