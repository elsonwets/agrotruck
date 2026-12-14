import { useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { ArrowLeft, Trash2 } from "~/components/ui/icons";
import { useT } from "~/lib/i18n";
import { Button } from "./button";

// Garde de sortie d'un formulaire : tant qu'il y a des modifications non enregistrées, quitter la page (bouton
// « Retour », lien de l'en-tête, retour arrière) demande confirmation. `allow()` lève la garde juste avant une
// navigation voulue (après l'enregistrement ou la suppression).
export function useLeaveGuard(dirty: boolean) {
  const allowed = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirty && !allowed.current,
    enableBeforeUnload: () => dirty && !allowed.current,
    withResolver: true,
  });
  return { blocker, allow: () => { allowed.current = true; } };
}

// Demande de confirmation affichée en bas de l'écran quand une sortie est bloquée.
export function LeavePrompt({ blocker }: { blocker: ReturnType<typeof useLeaveGuard>["blocker"] }) {
  const t = useT();
  if (blocker.status !== "blocked") return null;
  return <div role="alertdialog" aria-labelledby="leave-title" aria-describedby="leave-text"
    className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white p-4 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[30rem] sm:-translate-x-1/2 sm:rounded-2xl sm:border lg:left-[calc(50%+8rem)]">
    <p id="leave-title" className="font-semibold">{t.common.unsavedTitle}</p>
    <p id="leave-text" className="mt-1 text-sm text-muted">{t.common.unsavedText}</p>
    <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="ghost" className="text-[#a3201b]" onClick={blocker.proceed}>{t.common.leave}</Button>
      <Button autoFocus onClick={blocker.reset}>{t.common.stay}</Button>
    </div>
  </div>;
}

// Barre d'actions des formulaires d'édition, sur une ligne : « Supprimer » à gauche (destructif, avec
// confirmation), « Retour » puis « Enregistrer » à droite. Sur mobile, empilés, « Enregistrer » en premier.
export function FormActions({ busy, saveLabel, onBack, deleteLabel, confirmDeleteLabel, onDelete }: {
  busy?: boolean;
  saveLabel: string;
  onBack?: () => void;
  deleteLabel?: string;
  confirmDeleteLabel?: string;
  onDelete?: () => Promise<void> | void;
}) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    setDeleting(true);
    try { await onDelete?.(); } finally { setDeleting(false); }
  };

  return <div className="grid gap-3 border-t border-line pt-5">
    {confirming && <div role="alert" className="grid gap-2 rounded-xl border border-flag-500/30 bg-flag-50 p-3 sm:flex sm:items-center sm:justify-between">
      <p className="text-sm font-semibold text-[#a3201b]">{deleteLabel} ?</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button variant="ghost" onClick={() => setConfirming(false)}>{t.common.cancel}</Button>
        <Button variant="danger" disabled={deleting} onClick={() => void remove()}>{confirmDeleteLabel ?? t.common.delete}</Button>
      </div>
    </div>}
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
      {onDelete && deleteLabel
        ? <Button variant="ghost" className="text-[#a3201b] hover:bg-flag-50" disabled={busy || confirming} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" />{deleteLabel}
          </Button>
        : <span className="hidden sm:block" />}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        {onBack && <Button variant="secondary" size="lg" onClick={onBack}><ArrowLeft aria-hidden="true" />{t.common.back}</Button>}
        <Button type="submit" size="lg" disabled={busy} className="sm:min-w-44">{busy ? t.common.saving : saveLabel}</Button>
      </div>
    </div>
  </div>;
}
