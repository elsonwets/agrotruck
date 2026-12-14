import { useCallback, useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronRight, HandCoins, Plus } from "~/components/ui/icons";
import { api } from "../../../../convex/_generated/api";
import { MissionCard } from "~/components/missions/parts";
import { SessionGate } from "~/components/session-gate";
import { buttonClass } from "~/components/ui/button";
import { CardsSkeleton, EmptyState, SpaceBanner, Tabs } from "~/components/ui/card";
import { useCachedQuery } from "~/lib/cached-query";
import { useLang, useT } from "~/lib/i18n";
import { getOutbox, OUTBOX_EVENT } from "~/lib/outbox-client";
import { privateHead } from "~/lib/private-route";
import { useSession, useToken } from "~/lib/session";
import { isFinished } from "~/shared/missions";
import type { OutboxItem } from "~/shared/outbox";

export const Route = createFileRoute("/$lang/producer/")({
  head: ({ params }) => privateHead(params.lang),
  component: () => <SessionGate roles={["producer"]}><ProducerHome /></SessionGate>,
});

function ProducerHome() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const { session } = useSession();
  const { data: missions } = useCachedQuery(api.missions.mine, { token }, `mine:${session?.userId}`);
  const [queued, setQueued] = useState<OutboxItem[]>([]);
  const [tab, setTab] = useState<"current" | "finished">("current");

  const loadQueued = useCallback(() => {
    getOutbox()?.list().then((items) => setQueued(items.filter((item) => item.kind === "create")), () => undefined);
  }, []);
  useEffect(() => {
    loadQueued();
    window.addEventListener(OUTBOX_EVENT, loadQueued);
    return () => window.removeEventListener(OUTBOX_EVENT, loadQueued);
  }, [loadQueued]);

  const visible = missions?.filter((mission) => (tab === "finished") === isFinished(mission));
  const count = (finished: boolean) => missions?.filter((mission) => finished === isFinished(mission)).length ?? 0;
  // À faire en premier : les demandes qui ont reçu des offres de transporteurs.
  const withOffers = missions?.filter((mission) => mission.status === "pending" && mission.pendingOffers) ?? [];
  const offers = withOffers.reduce((sum, mission) => sum + (mission.pendingOffers ?? 0), 0);

  return <>
    <SpaceBanner image="producer" title={t.producer.title} actions={<Link to="/$lang/producer/new" params={{ lang }} className={buttonClass("primary", "lg")}><Plus aria-hidden="true" />{t.producer.newRequest}</Link>} />
    {withOffers[0] && <Link to="/$lang/producer/missions/$missionId" params={{ lang, missionId: withOffers[0]._id }}
      className="mt-6 flex min-h-14 items-center gap-3 rounded-2xl border border-harvest-300 bg-harvest-100 px-4 py-3 font-semibold hover:border-harvest-400">
      <HandCoins className="size-5 shrink-0 text-harvest-700" aria-hidden="true" /><span className="flex-1">{t.producer.offersToCompare(offers)}</span>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
    </Link>}
    <div className="mt-6"><Tabs label={t.producer.title} value={tab} onChange={setTab}
      options={[["current", `${t.space.current} (${count(false) + queued.length})`], ["finished", `${t.space.finished} (${count(true)})`]]} /></div>
    <div className="mt-5 grid gap-3">
      {tab === "current" && queued.map((item) => (
        <MissionCard key={item.id} pending mission={{ ...(item.args as object), status: "pending" } as Parameters<typeof MissionCard>[0]["mission"]} />
      ))}
      {visible?.map((mission) => (
        <MissionCard key={mission._id} mission={mission} link={{ to: "/$lang/producer/missions/$missionId", params: { lang, missionId: mission._id } }} />
      ))}
      {missions === undefined && <CardsSkeleton label={t.common.loading} />}
      {visible?.length === 0 && !(tab === "current" && queued.length) && (
        <EmptyState art="sac_cajou" title={tab === "current" ? t.producer.empty : t.producer.emptyFinished}
          action={tab === "current" ? <Link to="/$lang/producer/new" params={{ lang }} className={buttonClass("primary")}>{t.producer.newRequest}</Link> : undefined} />
      )}
    </div>
  </>;
}
