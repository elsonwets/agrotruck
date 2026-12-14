import { useCallback, useEffect, useState } from "react";
import { useConvex } from "convex/react";
import { CloudOff, X } from "~/components/ui/icons";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import { getOutbox, OUTBOX_EVENT, OUTBOX_QUEUED_EVENT } from "~/lib/outbox-client";

// Envoi des actions faites hors ligne (file d'attente du téléphone) : rejouées à l'ouverture, au retour du réseau
// et toutes les 30 s tant que des actions attendent. Pas de bandeau permanent : un message discret et temporaire
// seulement quand une action est mise en attente faute de réseau, quand elle part, ou si elle est refusée.
type Toast = { tone: "info" | "success" | "error"; text: string };

const TOAST_MS = { info: 6000, success: 4000, error: 10000 } as const;

export function OutboxSync() {
  const t = useT();
  const convex = useConvex();
  const [pending, setPending] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);

  const refreshPending = useCallback(() => {
    getOutbox()?.list().then((items) => setPending(items.length), () => undefined);
  }, []);
  const flush = useCallback(() => {
    getOutbox()?.flush().then((report) => {
      if (report.rejected.length) {
        setToast({ tone: "error", text: report.rejected.map(({ item, code }) => `${item.label} : ${t.errors[code] ?? t.common.genericError}`).join(" · ") });
      } else if (report.sent.length) {
        setToast({ tone: "success", text: t.offline.sent(report.sent.length) });
      }
    }, () => undefined);
  }, [t]);

  useEffect(() => {
    // Réseau revenu (connexion Convex rétablie ou événement « online ») : on rejoue la file.
    const update = () => { if (navigator.onLine && convex.connectionState().isWebSocketConnected) flush(); };
    const onQueued = () => setToast({ tone: "info", text: t.offline.queued });
    refreshPending();
    flush();
    const unsubscribe = convex.subscribeToConnectionState(update);
    window.addEventListener("online", update);
    window.addEventListener(OUTBOX_EVENT, refreshPending);
    window.addEventListener(OUTBOX_QUEUED_EVENT, onQueued);
    return () => {
      unsubscribe();
      window.removeEventListener("online", update);
      window.removeEventListener(OUTBOX_EVENT, refreshPending);
      window.removeEventListener(OUTBOX_QUEUED_EVENT, onQueued);
    };
  }, [convex, flush, refreshPending, t]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(flush, 30_000);
    return () => window.clearInterval(timer);
  }, [pending, flush]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS[toast.tone]);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return <div data-print-hidden role={toast.tone === "error" ? "alert" : "status"}
    className={cn("fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-[var(--shadow-card)] sm:bottom-6",
      toast.tone === "error" ? "border-flag-500/30 bg-flag-50 text-[#a3201b]" : "border-line bg-white text-ink")}>
    {toast.tone === "info" && <CloudOff className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" />}
    <p className="flex-1">{toast.text}</p>
    <button type="button" onClick={() => setToast(null)} aria-label={t.common.close} className="-m-1 grid size-7 shrink-0 place-items-center rounded-lg hover:bg-black/5">
      <X className="size-4" aria-hidden="true" />
    </button>
  </div>;
}
