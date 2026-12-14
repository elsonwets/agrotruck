import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown, MessageSquare, Send } from "~/components/ui/icons";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "~/components/ui/button";
import { FormMessage, Textarea } from "~/components/ui/form";
import type { Dict } from "~/i18n";
import { cn } from "~/lib/cn";
import { errorMessage } from "~/lib/errors";
import { useT } from "~/lib/i18n";
import { getOutbox, OUTBOX_EVENT } from "~/lib/outbox-client";
import { useSession } from "~/lib/session";
import { MESSAGE_MAX, type MessageEvent } from "~/shared/messages";
import type { DealStatus } from "~/shared/marketplace";

export type ThreadTarget = FunctionArgs<typeof api.messages.send>["target"];
type Message = NonNullable<FunctionReturnType<typeof api.messages.byTarget>>["messages"][number];

// Texte d'un événement (proposition de prix, réponse, statut), dans la langue du lecteur.
export function eventText(t: Dict, event: MessageEvent, body: string): string {
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(body) as Record<string, unknown>; } catch { /* ancien format : rien à afficher */ }
  const kind = data.kind === "sale" ? "sale" : "rental";
  const range = typeof data.min === "number" && typeof data.max === "number"
    ? `${t.owner.offerRange(t.common.price(data.min), t.common.price(data.max))} ${t.owner.offerUnit[kind]}` : "";
  if (event === "request") {
    const sent = kind === "sale" ? t.messages.events.request.sale()
      : t.messages.events.request.rental(typeof data.startDate === "string" ? t.messages.dates(t.common.day(data.startDate), typeof data.endDate === "string" ? t.common.day(data.endDate) : null) : "");
    return sent + (typeof data.message === "string" && data.message ? ` « ${data.message} »` : "");
  }
  if (event === "offer_made") return t.messages.events.offerMade(range);
  if (event === "offer_accepted") return t.messages.events.offerAccepted(range);
  if (event === "offer_refused") return t.messages.events.offerRefused(range);
  return t.messages.events.status(t.market.status[data.status as DealStatus] ?? String(data.status));
}

// Conversation interne (texte seulement, affiché par React donc échappé) : messages en temps réel, envoi,
// lecture marquée, et envoi différé par la file hors ligne avec un identifiant anti-doublon.
export function ThreadView({ target, guestToken, className, height = "max-h-96" }: { target: ThreadTarget; guestToken?: string; className?: string; height?: string }) {
  const t = useT();
  const { token } = useSession();
  const auth = { token: token ?? undefined, guestToken };
  const thread = useQuery(api.messages.byTarget, token || guestToken ? { ...auth, target } : "skip");
  const markRead = useMutation(api.messages.markRead);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<{ id: string; body: string }[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const count = thread?.messages.length ?? 0;
  const threadId = thread?.threadId ?? null;
  const targetKey = JSON.stringify(target);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    if (threadId) void markRead({ ...auth, threadId: threadId as Id<"threads"> }).catch(() => undefined);
    // Marquer lu à chaque nouveau message affiché.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, threadId]);

  // Messages en attente d'envoi (hors ligne) : retirés de l'écran quand la file les a envoyés.
  useEffect(() => {
    const refresh = () => void getOutbox()?.list().then((items) => setQueued(items
      .filter((item) => item.kind === "message" && JSON.stringify((item.args as { target: unknown }).target) === targetKey)
      .map((item) => ({ id: item.id, body: String(item.args.body) }))), () => undefined);
    refresh();
    window.addEventListener(OUTBOX_EVENT, refresh);
    return () => window.removeEventListener(OUTBOX_EVENT, refresh);
  }, [targetKey]);

  if (thread === undefined) return <p className={cn("text-sm text-muted", className)}>{t.common.loading}</p>;
  if (thread === null) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    setError(null);
    const args = { ...auth, target, body, clientId: crypto.randomUUID() };
    const outbox = getOutbox();
    try {
      const result = outbox ? await outbox.submit({ kind: "message", label: body.slice(0, 40), args }) : null;
      if (result?.status === "rejected") { setError(t.errors[result.code] ?? t.common.genericError); return; }
      setBody("");
    } catch (reason) {
      setError(errorMessage(reason, t));
    }
  };

  const who = (message: Message) => message.mine ? t.messages.you
    : message.author === "admin" ? t.messages.agrotrucks
    : message.author === "guest" ? t.messages.guest
    : message.name ?? t.messages.guest;

  return <div className={cn("grid gap-3", className)}>
    <div ref={list} className={cn("grid gap-2 overflow-y-auto rounded-2xl bg-canvas p-3", height)} aria-live="polite">
      {thread.messages.length === 0 && queued.length === 0 && <p className="py-4 text-center text-sm text-muted">{t.messages.noMessages}</p>}
      {thread.messages.map((message) => message.event
        ? <p key={message._id} className="mx-auto max-w-md rounded-xl bg-white px-3 py-2 text-center text-xs text-muted">
            {eventText(t, message.event, message.body)} <span className="whitespace-nowrap">· {t.common.dateTime(message.at)}</span>
          </p>
        : <div key={message._id} className={cn("max-w-[85%] rounded-2xl px-3 py-2", message.mine ? "justify-self-end bg-brand-800 text-white" : "justify-self-start bg-white text-ink")}>
            <p className={cn("text-[11px] font-semibold", message.mine ? "text-white/75" : message.author === "admin" ? "text-brand-700" : "text-muted")}>{who(message)} · {t.common.dateTime(message.at)}</p>
            <p className="whitespace-pre-line break-words text-sm">{message.body}</p>
            {/* Coordonnées masquées (audit M7) : le texte d'origine n'arrive qu'à l'équipe AgroTrucks. */}
            {message.original && <p className="mt-1 whitespace-pre-line break-words text-xs opacity-75">{t.messages.original} : {message.original}</p>}
          </div>)}
      {queued.map((item) => (
        <div key={item.id} className="max-w-[85%] justify-self-end rounded-2xl border border-dashed border-brand-200 bg-white px-3 py-2">
          <p className="text-[11px] font-semibold text-harvest-700">{t.offline.pendingBadge}</p>
          <p className="whitespace-pre-line break-words text-sm">{item.body}</p>
        </div>
      ))}
    </div>
    {thread.canWrite
      ? <form onSubmit={submit} className="flex items-end gap-2">
          <label className="sr-only" htmlFor={`message-${targetKey}`}>{t.messages.placeholder}</label>
          <Textarea id={`message-${targetKey}`} rows={2} maxLength={MESSAGE_MAX} value={body} placeholder={t.messages.placeholder}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void submit(event); }} className="min-h-12" />
          <Button type="submit" disabled={!body.trim()} aria-label={t.messages.send}><Send aria-hidden="true" /><span className="hidden sm:inline">{t.messages.send}</span></Button>
        </form>
      : <p className="text-xs text-muted">{t.messages.readOnly}</p>}
    {queued.length > 0 && <p className="text-xs text-harvest-700">{t.messages.queued}</p>}
    {error && <FormMessage>{error}</FormMessage>}
  </div>;
}

// Bloc repliable « Messages » avec compteur, pour les listes (demandes, offres).
export function ThreadDetails({ title, target, guestToken, open }: { title: string; target: ThreadTarget; guestToken?: string; open?: boolean }) {
  const [shown, setShown] = useState(Boolean(open));
  // Une rangée à plat sous un filet, pas une boîte dans la carte qui la contient.
  return <details open={open} onToggle={(event) => setShown(event.currentTarget.open)} className="group border-t border-line">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
      <MessageSquare className="size-4 shrink-0" aria-hidden="true" />{title}<ChevronDown aria-hidden="true" className="ml-auto size-4 text-muted group-open:rotate-180" />
    </summary>
    {shown && <ThreadView target={target} guestToken={guestToken} className="pb-2" />}
  </details>;
}
