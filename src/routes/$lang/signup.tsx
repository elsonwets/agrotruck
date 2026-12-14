import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "~/components/ui/icons";
import { answersFor, emptyAnswers, ProfileCards, ProfileQuestions, StepHeader, type ProfileAnswers } from "~/components/profiles/onboarding";
import { GuestOnly } from "~/components/session-gate";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Field, FormMessage, Input, PinInput } from "~/components/ui/form";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { looksLikePhone } from "~/shared/contacts";
import { newPinError } from "~/shared/pin";
import { seo } from "~/lib/seo";
import { useSession } from "~/lib/session";
import { isProfile, PROFILES, type Lang, type Profile } from "~/shared/domain";
import { callGateway } from "~/lib/gateway-client";
import { BotCheck } from "~/components/bot-check";

export const Route = createFileRoute("/$lang/signup")({
  // ?profile=producer|transporter|owner pré-sélectionne le profil (boutons de l'accueil) ; ?role= reste accepté.
  validateSearch: (search: Record<string, unknown>): { profile?: Profile } => ({
    profile: isProfile(search.profile) ? search.profile : isProfile(search.role) ? search.role : undefined,
  }),
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({ lang, path: "/signup", title: t.meta.signup.title, description: t.meta.signup.description });
  },
  component: () => <GuestOnly><SignupPage /></GuestOnly>,
});

// Inscription en 3 étapes courtes : compte (téléphone + PIN), activité, questions du profil. Rien ne part sur le
// réseau avant la dernière étape : un seul envoi, adapté aux connexions faibles, et pas de compte à moitié créé.
function SignupPage() {
  const lang = useLang();
  const t = useT();
  const { signIn, setSpace } = useSession();
  const [botToken, setBotToken] = useState<string>();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [profile, setProfile] = useState<Profile | undefined>(Route.useSearch().profile);
  const [form, setForm] = useState({ displayName: "", companyName: "", phone: "", pin: "", pinConfirm: "" });
  const [answers, setAnswers] = useState<ProfileAnswers>(emptyAnswers);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });

  const account = (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\+?[\d\s-]{7,20}$/.test(form.phone.trim())) { setError(t.errors.invalid_phone ?? null); return; }
    const pinError = newPinError(form.pin); // 6 chiffres, pas de PIN trivial (audit H2)
    if (pinError) { setError(t.errors[pinError] ?? null); return; }
    if (form.pin !== form.pinConfirm) { setError(t.auth.pinMismatch); return; }
    // Nom obligatoire, jamais un numéro : il est montré aux autres utilisateurs (audit H1).
    if (!form.displayName.trim()) { setError(t.errors.invalid_name ?? null); return; }
    if (looksLikePhone(form.displayName) || looksLikePhone(form.companyName)) { setError(t.errors.name_has_phone ?? null); return; }
    setError(null);
    setStep(2);
  };

  const finish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      const result = await callGateway("auth/signup", { // relais serveur : limites par IP, anti-robot
        botToken, role: profile, lang, phone: form.phone, pin: form.pin,
        displayName: form.displayName, companyName: form.companyName || undefined, ...answersFor(profile, answers),
      });
      if (result.ok) {
        setSpace(profile);
        signIn(result.token);
      } else {
        setError(t.errors[result.error] ?? t.common.genericError);
        if (["invalid_phone", "invalid_pin", "weak_pin", "phone_taken", "invalid_name", "name_has_phone"].includes(result.error)) setStep(1);
      }
    } catch {
      setError(t.common.offlineAction);
    } finally {
      setBusy(false);
    }
  };

  const back = <Button variant="ghost" onClick={() => { setError(null); setStep(step === 3 ? 2 : 1); }}><ArrowLeft aria-hidden="true" />{t.profiles.back}</Button>;

  return <div className="container-page flex justify-center py-10 sm:py-14">
    <Card className="w-full max-w-xl p-6 sm:p-8">
      {step === 1 && <form onSubmit={account} className="grid gap-5" noValidate>
        <StepHeader step={1} total={3} title={t.auth.signupTitle} intro={t.auth.signupIntro} />
        <Field id="signup-phone" label={t.auth.phone}><Input id="signup-phone" type="tel" inputMode="tel" autoComplete="username" placeholder={t.auth.phonePlaceholder} value={form.phone} onChange={set("phone")} required /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field id="signup-pin" label={t.auth.pin} hint={t.auth.pinRules}><PinInput id="signup-pin" maxLength={6} autoComplete="new-password" value={form.pin} onChange={set("pin")} required /></Field>
          <Field id="signup-pin-confirm" label={t.auth.pinConfirm}><PinInput id="signup-pin-confirm" maxLength={6} autoComplete="new-password" value={form.pinConfirm} onChange={set("pinConfirm")} required /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="signup-name" label={t.auth.name}><Input id="signup-name" autoComplete="name" value={form.displayName} onChange={set("displayName")} required /></Field>
          <Field id="signup-company" label={`${t.auth.company} (${t.common.optional})`}><Input id="signup-company" autoComplete="organization" value={form.companyName} onChange={set("companyName")} /></Field>
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <Button type="submit" size="lg">{t.profiles.next}</Button>
      </form>}

      {step === 2 && <div className="grid gap-5">
        <StepHeader step={2} total={3} title={t.profiles.chooseTitle} intro={t.profiles.chooseIntro} />
        <ProfileCards options={PROFILES} value={profile} onChange={setProfile} />
        <div className="flex flex-wrap justify-between gap-2">{back}<Button size="lg" disabled={!profile} onClick={() => setStep(3)}>{t.profiles.next}</Button></div>
      </div>}

      {step === 3 && profile && <form onSubmit={finish} className="grid gap-5">
        <StepHeader step={3} total={3} title={t.profiles.questionsTitle[profile]} intro={t.profiles.questionsIntro[profile]} />
        <ProfileQuestions profile={profile} answers={answers} onChange={setAnswers} />
        <BotCheck lang={lang} onToken={setBotToken} />
        {error && <FormMessage>{error}</FormMessage>}
        <div className="flex flex-wrap justify-between gap-2">{back}<Button type="submit" size="lg" disabled={busy}>{busy ? t.auth.signingUp : t.auth.submitSignup}</Button></div>
      </form>}

      <p className="mt-6 text-center text-sm text-muted">{t.auth.haveAccount} <Link to="/$lang/login" params={{ lang }} className="font-semibold text-brand-700 hover:underline">{t.nav.login}</Link></p>
    </Card>
  </div>;
}
