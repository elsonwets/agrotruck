import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { Badge, Card, CardsSkeleton, EmptyState, PageTitle } from "~/components/ui/card";
import { dictFor } from "~/i18n";
import { cn } from "~/lib/cn";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { useSession, useToken } from "~/lib/session";
import { PROFILES, type Lang } from "~/shared/domain";
import { MessageSquare } from "lucide-react";

export const Route = createFileRoute("/$lang/messages/")({
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).messages.title),
  component: () => <SessionGate roles={["admin", ...PROFILES]}><Inbox /></SessionGate>,
});

// Conversations de l'espace courant (Client, Transporteur, Propriétaire) ou toutes pour l'admin.
function Inbox() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { space } = useSession();
  const rows = useQuery(api.messages.inbox, space ? { token, space } : "skip");
  return <>
    <PageTitle title={t.messages.title} intro={space === "admin" ? t.messages.adminIntro : t.messages.intro} />
    <div className="mt-6 grid gap-2">
      {rows?.map((row) => (
        <Link key={row.threadId} to="/$lang/messages/$threadId" params={{ lang, threadId: row.threadId }}>
          <Card className={cn("flex items-center gap-4 p-4 hover:border-brand-200", row.unread > 0 && "border-brand-200 bg-brand-50/40")}>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t.messages.kinds[row.kind]}</p>
              <p className={cn("truncate", row.unread > 0 ? "font-bold" : "font-semibold")}>{row.title}</p>
              <p className="truncate text-sm text-muted">{row.lastPreview.startsWith("• ") ? t.messages.kinds[row.kind] : row.lastPreview}</p>
            </div>
            <div className="grid shrink-0 justify-items-end gap-1">
              <span className="text-xs text-muted">{t.common.dateTime(row.lastMessageAt)}</span>
              {row.unread > 0 && <Badge tone="harvest">{t.messages.unread(row.unread)}</Badge>}
            </div>
          </Card>
        </Link>
      ))}
      {rows === undefined && <CardsSkeleton label={t.common.loading} />}
      {rows?.length === 0 && <EmptyState icon={MessageSquare} title={t.messages.empty} />}
    </div>
  </>;
}
