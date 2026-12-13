import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "~/components/ui/button";
import { Field, FormMessage, PinInput } from "~/components/ui/form";
import { errorMessage } from "~/lib/errors";
import { useT } from "~/lib/i18n";
import { newPinError, PIN_LENGTH } from "~/shared/pin";

// Changement de PIN (audit H2) : depuis le profil, ou juste après la connexion quand l'ancien PIN est trop court ou
// trop simple (`currentPin` est alors déjà connu et `onSkip` permet de remettre à plus tard, sans bloquer personne).
export function ChangePinForm({ token, currentPin, onDone, onSkip }: { token: string; currentPin?: string; onDone?: () => void; onSkip?: () => void }) {
  const t = useT();
  const changePin = useMutation(api.users.changePin);
  const [form, setForm] = useState({ current: currentPin ?? "", next: "", confirm: "" });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const local = newPinError(form.next);
    if (local) { setMessage({ ok: false, text: t.errors[local] ?? t.common.genericError }); return; }
    if (form.next !== form.confirm) { setMessage({ ok: false, text: t.auth.pinMismatch }); return; }
    setBusy(true);
    setMessage(null);
    try {
      const result = await changePin({ token, currentPin: form.current, newPin: form.next });
      if (!result.ok) { setMessage({ ok: false, text: t.errors[result.error] ?? t.common.genericError }); return; }
      setForm({ current: "", next: "", confirm: "" });
      setMessage({ ok: true, text: t.auth.pinChanged });
      onDone?.();
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  };

  // Champs PIN du système de design (clavier numérique, PIN affichable) ; règles rappelées sous le nouveau PIN.
  const pinInput = { maxLength: PIN_LENGTH, required: true };
  return <form onSubmit={submit} className="grid gap-4">
    {currentPin === undefined && <Field id="pin-current" label={t.auth.currentPin}><PinInput id="pin-current" autoComplete="current-password" {...pinInput} value={form.current} onChange={set("current")} /></Field>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="pin-new" label={t.auth.newPin} hint={t.auth.pinRules}><PinInput id="pin-new" autoComplete="new-password" {...pinInput} value={form.next} onChange={set("next")} /></Field>
      <Field id="pin-confirm" label={t.auth.newPinConfirm}><PinInput id="pin-confirm" autoComplete="new-password" {...pinInput} value={form.confirm} onChange={set("confirm")} /></Field>
    </div>
    {message && <FormMessage tone={message.ok ? "success" : "error"}>{message.text}</FormMessage>}
    <div className="flex flex-col-reverse gap-2 sm:flex-row">
      {onSkip && <Button type="button" variant="ghost" size="lg" onClick={onSkip}>{t.auth.later}</Button>}
      <Button type="submit" size="lg" disabled={busy} className="sm:min-w-44">{busy ? t.common.saving : t.auth.savePin}</Button>
    </div>
  </form>;
}
