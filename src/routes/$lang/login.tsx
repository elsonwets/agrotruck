import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { GuestOnly } from "~/components/session-gate";
import { ChangePinForm } from "~/components/profiles/change-pin";
import { ShieldCheck } from "~/components/ui/icons";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Field, FormMessage, Input, PinInput } from "~/components/ui/form";
import { dictFor } from "~/i18n";
import { useLang, useT } from "~/lib/i18n";
import { seo } from "~/lib/seo";
import { useSession } from "~/lib/session";
import type { Lang } from "~/shared/domain";
import { callGateway } from "~/lib/gateway-client";
import { BotCheck } from "~/components/bot-check";

export const Route = createFileRoute("/$lang/login")({
  head: ({ params }) => {
    const lang = params.lang as Lang;
    const t = dictFor(lang);
    return seo({ lang, path: "/login", title: t.meta.login.title, description: t.meta.login.description });
  },
  component: () => <GuestOnly><LoginPage /></GuestOnly>,
});

function LoginPage() {
  const lang = useLang();
  const t = useT();
  const { signIn } = useSession();
  const [botToken, setBotToken] = useState<string>();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Ancien PIN (trop court ou trop simple) : on propose d'en choisir un nouveau avant d'entrer, sans l'imposer.
  const [upgrade, setUpgrade] = useState<{ token: string; pin: string } | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await callGateway("auth/login", { phone, pin, botToken }); // relais serveur : limites par IP
      if (result.ok && result.pinUpgrade) setUpgrade({ token: result.token, pin });
      else if (result.ok) signIn(result.token); // GuestOnly redirige alors vers l'espace du compte
      else setError(t.errors[result.error] ?? t.common.genericError);
    } catch {
      setError(t.common.offlineAction);
    } finally {
      setBusy(false);
    }
  };

  if (upgrade) return <div className="container-page flex justify-center py-12 sm:py-20">
    <Card className="w-full max-w-md p-6 sm:p-8">
      <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-harvest-100 text-harvest-700"><ShieldCheck className="size-6" aria-hidden="true" /></span>
      <h1 className="text-2xl font-bold">{t.auth.pinUpgradeTitle}</h1>
      <p className="mt-1 text-muted">{t.auth.pinUpgradeIntro}</p>
      <div className="mt-6">
        <ChangePinForm token={upgrade.token} currentPin={upgrade.pin} onDone={() => signIn(upgrade.token)} onSkip={() => signIn(upgrade.token)} />
      </div>
    </Card>
  </div>;

  return <div className="container-page flex justify-center py-12 sm:py-20">
    <Card className="w-full max-w-md p-6 sm:p-8">
      <h1 className="text-2xl font-bold">{t.auth.loginTitle}</h1>
      <p className="mt-1 text-muted">{t.auth.loginIntro}</p>
      <form onSubmit={submit} className="mt-6 grid gap-4">
        <Field id="login-phone" label={t.auth.phone}>
          <Input id="login-phone" type="tel" inputMode="tel" autoComplete="username" placeholder={t.auth.phonePlaceholder} value={phone} onChange={(event) => setPhone(event.target.value)} required />
        </Field>
        <Field id="login-pin" label={t.auth.loginPin}>
          <PinInput id="login-pin" autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value)} required />
        </Field>
        <BotCheck lang={lang} onToken={setBotToken} />
        {error && <FormMessage>{error}</FormMessage>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? t.auth.loggingIn : t.auth.submitLogin}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">{t.auth.noAccount} <Link to="/$lang/signup" params={{ lang }} className="font-semibold text-brand-700 hover:underline">{t.auth.createAccount}</Link></p>
      <p className="mt-3 text-center text-xs text-muted">{t.auth.forgotPin}</p>
    </Card>
  </div>;
}
