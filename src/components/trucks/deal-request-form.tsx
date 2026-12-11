import { useState } from "react";
import { useMutation } from "convex/react";
import { CircleCheck, Send } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "~/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "~/components/ui/form";
import { useT } from "~/lib/i18n";
import { useSession } from "~/lib/session";
import { dealInputError, rentalDays, type MarketplaceMode } from "~/shared/marketplace";
import { zones, type Zone } from "~/shared/zones";

const today = () => new Date().toISOString().slice(0, 10);

// Demande de location / d'achat envoyée à AgroTrucks (sans compte). Le client ne voit jamais le propriétaire.
export function DealRequestForm({ truckId, kind, priceDay }: { truckId: Id<"trucks">; kind: MarketplaceMode; priceDay: number | null }) {
  const t = useT();
  const { session, token } = useSession();
  const create = useMutation(api.deals.create);
  const [form, setForm] = useState({ clientName: "", clientPhone: "", clientZone: "", startDate: "", endDate: "", message: "", website: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: event.target.value });
  // Compte connecté : son nom est proposé tant que le champ n'a pas été modifié.
  const name = nameTouched ? form.clientName : session && session.role !== "admin" ? session.displayName : "";
  const days = kind === "rental" ? rentalDays(form.startDate, form.endDate || undefined) : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const input = { kind, clientName: name, clientPhone: form.clientPhone, startDate: form.startDate || undefined, endDate: form.endDate || undefined };
    const invalid = dealInputError(input);
    if (invalid) { setError(t.errors[invalid] ?? t.common.genericError); return; }
    setBusy(true);
    setError(null);
    try {
      const result = await create({
        truckId, ...input, clientZone: (form.clientZone || undefined) as Zone | undefined, message: form.message,
        token: token ?? undefined, website: form.website || undefined,
      });
      if (result.ok) setSent(true);
      else setError(t.errors[result.error] ?? t.common.genericError);
    } catch {
      setError(t.common.genericError);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return <div role="status" className="rounded-2xl bg-brand-50 p-5 text-center">
      <CircleCheck className="mx-auto size-10 text-brand-700" aria-hidden="true" />
      <p className="mt-3 text-lg font-semibold text-brand-900">{t.market.sentTitle}</p>
      <p className="mt-1 text-brand-800">{t.market.sentText}</p>
      <Button variant="ghost" size="sm" className="mt-3" onClick={() => setSent(false)}>{t.market.sentAgain}</Button>
    </div>;
  }

  return <form onSubmit={submit} className="grid gap-4" noValidate>
    <div>
      <p className="text-lg font-semibold">{t.market.formTitle[kind]}</p>
      <p className="mt-0.5 text-sm text-muted">{t.market.formIntro}</p>
    </div>
    <Field id="deal-name" label={t.market.name}><Input id="deal-name" autoComplete="name" value={name} onChange={(event) => { setNameTouched(true); setForm({ ...form, clientName: event.target.value }); }} required /></Field>
    <Field id="deal-phone" label={t.market.phone}><Input id="deal-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder={t.auth.phonePlaceholder} value={form.clientPhone} onChange={set("clientPhone")} required /></Field>
    <Field id="deal-zone" label={`${t.market.region} (${t.common.optional})`}>
      <Select id="deal-zone" value={form.clientZone} onChange={set("clientZone")}>
        <option value="">{t.producer.regionPlaceholder}</option>
        {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
      </Select>
    </Field>
    {kind === "rental" && <div className="grid grid-cols-2 gap-3">
      <Field id="deal-start" label={t.market.startDate}><Input id="deal-start" type="date" min={today()} value={form.startDate} onChange={set("startDate")} required /></Field>
      <Field id="deal-end" label={t.market.endDate}><Input id="deal-end" type="date" min={form.startDate || today()} value={form.endDate} onChange={set("endDate")} /></Field>
      {days && priceDay ? <p className="col-span-2 text-sm text-muted">{t.market.estimate(days, t.common.price(days * priceDay))}</p> : null}
    </div>}
    <Field id="deal-message" label={`${t.market.message} (${t.common.optional})`}>
      <Textarea id="deal-message" rows={3} maxLength={1000} placeholder={t.market.messagePlaceholder[kind]} value={form.message} onChange={set("message")} />
    </Field>
    {/* Piège à robots : invisible et ignoré par les personnes et les lecteurs d'écran. */}
    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label htmlFor="deal-website">Website</label>
      <input id="deal-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
    </div>
    {error && <FormMessage>{error}</FormMessage>}
    <Button type="submit" size="lg" disabled={busy}><Send aria-hidden="true" />{busy ? t.market.sending : t.market.send}</Button>
  </form>;
}
