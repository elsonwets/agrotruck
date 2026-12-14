import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ThreadView } from "~/components/messages/thread-view";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { Card, CardsSkeleton, EmptyState, PageTitle } from "~/components/ui/card";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useToken } from "~/lib/session";
import { PROFILES, type Lang } from "~/shared/domain";

export const Route = createFileRoute("/$lang/messages/$threadId")({
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).messages.title),
  component: () => <SessionGate roles={["admin", ...PROFILES]}><Conversation /></SessionGate>,
});

function Conversation() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { threadId } = Route.useParams();
  const thread = useQuery(api.messages.byId, { token, threadId: threadId as Id<"threads"> });
  const back = <Link to="/$lang/messages" params={{ lang }} className={buttonClass("ghost", "sm")}><ArrowLeft aria-hidden="true" />{t.messages.back}</Link>;
  if (thread === undefined) return <CardsSkeleton label={t.common.loading} />;
  if (thread === null) return <EmptyState title={t.errors.not_found ?? ""} action={back} />;
  return <div className="mx-auto max-w-3xl">
    {back}
    <div className="mt-3"><PageTitle title={thread.title} intro={t.messages.kinds[thread.kind]} /></div>
    <Card className="mt-5 p-4 sm:p-5"><ThreadView target={thread.target} height="max-h-[60dvh]" /></Card>
    <p className="mt-3 text-xs text-muted">{t.messages.inSiteNote}</p>
  </div>;
}
