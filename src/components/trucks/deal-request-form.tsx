import { useState } from "react";
import { useQuery } from "convex/react";
import { CircleCheck, Send } from "~/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Link } from "@tanstack/react-router";
import { Button, buttonClass } from "~/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "~/components/ui/form";
import { useLang, useT } from "~/lib/i18n";
import { useSession } from "~/lib/session";
import { dealInputError, priceOfferError, rentalDays, type MarketplaceMode } from "~/shared/marketplace";
import { zones, type Zone } from "~/shared/zones";
import { callGateway } from "~/lib/gateway-client";
import { BotCheck } from "~/components/bot-check";

const today = () => new Date().toISOString().slice(0, 10);

// Demande de location / d'achat envoyée à AgroTrucks (sans compte). Le client ne voit jamais le propriétaire.
// Connecté : nom, téléphone et région sont pré-remplis et la demande est rattachée à son espace Client.
// Prix négociable : le client peut proposer une fourchette (par jour ou totale), que le propriétaire accepte ou refuse.
export function DealRequestForm({ truckId, kind, priceDay, listedPrice, negotiable }: {
  truckId: Id<"trucks">; kind: MarketplaceMode; priceDay: number | null; listedPrice: number | null; negotiable: boolean;
}) {
  const t = useT();
  const { session, token } = useSession();
  const [botToken, setBotToken] = useState<string>();
  const me = useQuery(api.users.me, token && session?.role !== "admin" ? { token } : "skip");
  const [form, setForm] = useState({ clientName: "", clientPhone: "", clientZone: "", startDate: "", endDate: "", message: "", website: "", offerMin: "", offerMax: "" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [proposing, setProposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ guestToken?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const lang = useLang();
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: event.target.value });
  // Compte connecté : ses informations sont proposées tant que le champ n'a pas été modifié.
  const prefill = { clientName: me?.displayName ?? "", clientPhone: me?.phone ?? "", clientZone: me?.mainZone ?? "" };
  const value = (key: "clientName" | "clientPhone" | "clientZone") => (touched[key] ? form[key] : form[key] || prefill[key]);
  const name = value("clientName");
  const change = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setTouched({ ...touched, [key]: true });
    setForm({ ...form, [key]: event.target.value });
  };
  const days = kind === "rental" ? rentalDays(form.startDate, form.endDate || undefined) : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const input = { kind, clientName: name, clientPhone: value("clientPhone"), startDate: form.startDate || undefined, endDate: form.endDate || undefined };
    const offer = proposing ? { min: Number(form.offerMin) || undefined, max: Number(form.offerMax) || undefined } : {};
    const invalid = dealInputError(input) ?? (proposing ? priceOfferError({ min: offer.min ?? 0, max: offer.max ?? 0 }, { negotiable, listedPrice }) : null);
    if (invalid) { setError(t.errors[invalid] ?? t.common.genericError); return; }
    setBusy(true);
    setError(null);
    try {
      const result = await callGateway("deals", { // relais serveur : limites par IP, anti-robot
        botToken, truckId, clientName: input.clientName, clientPhone: input.clientPhone, startDate: input.startDate, endDate: input.endDate, clientZone: (value("clientZone") || undefined) as Zone | undefined, message: form.message,
        offerMin: offer.min, offerMax: offer.max,
        token: token ?? undefined, website: form.website || undefined,
      });
      if (result.ok) setSent({ guestToken: result.guestToken });
      else setError(result.error === "own_listing" ? t.market.ownListing : t.errors[result.error] ?? t.common.genericError);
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
      {session
        ? <Link to="/$lang/producer/requests" params={{ lang }} className={buttonClass("primary", "md", "mt-4 w-full")}>{t.messages.seeInSpace}</Link>
        : sent.guestToken && <div className="mt-4 grid gap-2 text-left">
            <p className="text-sm font-semibold text-brand-900">{t.messages.guestLink}</p>
            <Link to="/$lang/deal/$token" params={{ lang, token: sent.guestToken }} className="break-all rounded-xl bg-white p-3 text-xs font-semibold text-brand-700 underline">
              {`${typeof window === "undefined" ? "" : window.location.origin}/${lang}/deal/${sent.guestToken}`}
            </Link>
            <Button variant="secondary" size="sm" onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}/${lang}/deal/${sent.guestToken}`).then(() => setCopied(true)); }}>
              {copied ? t.messages.copied : t.messages.copy}
            </Button>
            <p className="text-xs text-brand-800">{t.messages.guestLinkHint}</p>
            <Link to="/$lang/signup" params={{ lang }} search={{ profile: "producer" }} className={buttonClass("primary", "md")}>{t.messages.createAccount}</Link>
            <p className="text-xs text-brand-800">{t.messages.createAccountHint}</p>
          </div>}
      <Button variant="ghost" size="sm" className="mt-3" onClick={() => setSent(null)}>{t.market.sentAgain}</Button>
    </div>;
  }

  return <form onSubmit={submit} className="grid gap-4" noValidate>
    <div>
      <p className="text-lg font-semibold">{t.market.formTitle[kind]}</p>
      <p className="mt-0.5 text-sm text-muted">{t.market.formIntro}</p>
    </div>
    <Field id="deal-name" label={t.market.name}><Input id="deal-name" autoComplete="name" value={name} onChange={change("clientName")} required /></Field>
    <Field id="deal-phone" label={t.market.phone}><Input id="deal-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder={t.auth.phonePlaceholder} value={value("clientPhone")} onChange={change("clientPhone")} required /></Field>
    <Field id="deal-zone" label={`${t.market.region} (${t.common.optional})`}>
      <Select id="deal-zone" value={value("clientZone")} onChange={change("clientZone")}>
        <option value="">{t.producer.regionPlaceholder}</option>
        {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
      </Select>
    </Field>
    {kind === "rental" && <div className="grid grid-cols-2 gap-3">
      <Field id="deal-start" label={t.market.startDate}><Input id="deal-start" type="date" min={today()} value={form.startDate} onChange={set("startDate")} required /></Field>
      <Field id="deal-end" label={t.market.endDate}><Input id="deal-end" type="date" min={form.startDate || today()} value={form.endDate} onChange={set("endDate")} /></Field>
      {days && priceDay ? <p className="col-span-2 text-sm text-muted">{t.market.estimate(days, t.common.price(days * priceDay))}</p> : null}
    </div>}
    {negotiable && listedPrice && <div className="rounded-xl border border-line p-3">
      <label className="flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 accent-[var(--color-brand-800)]" checked={proposing} onChange={(event) => setProposing(event.target.checked)} />
        {t.market.negotiableOffer}
      </label>
      {proposing && <div className="mt-3 grid grid-cols-2 gap-3">
        <Field id="deal-offer-min" label={t.market.offerMin}><Input id="deal-offer-min" type="number" inputMode="numeric" min="1" max={listedPrice} value={form.offerMin} onChange={set("offerMin")} /></Field>
        <Field id="deal-offer-max" label={t.market.offerMax}><Input id="deal-offer-max" type="number" inputMode="numeric" min="1" max={listedPrice} value={form.offerMax} onChange={set("offerMax")} /></Field>
        <p className="col-span-2 text-xs text-muted">{t.market.offerUnit[kind]} · {t.market.offerHint(t.common.price(listedPrice))}</p>
      </div>}
    </div>}
    <Field id="deal-message" label={`${t.market.message} (${t.common.optional})`}>
      <Textarea id="deal-message" rows={3} maxLength={1000} placeholder={t.market.messagePlaceholder[kind]} value={form.message} onChange={set("message")} />
    </Field>
    {/* Piège à robots : invisible et ignoré par les personnes et les lecteurs d'écran. */}
    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label htmlFor="deal-website">Website</label>
      <input id="deal-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
    </div>
    <BotCheck lang={lang} onToken={setBotToken} />
    {error && <FormMessage>{error}</FormMessage>}
    <Button type="submit" size="lg" disabled={busy}><Send aria-hidden="true" />{busy ? t.market.sending : t.market.send}</Button>
  </form>;
}
