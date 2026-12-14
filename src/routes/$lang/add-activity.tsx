import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { ArrowLeft } from "~/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import { answersFor, emptyAnswers, ProfileCards, ProfileQuestions, StepHeader, type ProfileAnswers } from "~/components/profiles/onboarding";
import { SessionGate } from "~/components/session-gate";
import { Button } from "~/components/ui/button";
import { Card, EmptyState } from "~/components/ui/card";
import { FormMessage } from "~/components/ui/form";
import { dictFor } from "~/i18n";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { homePath, useSession, useToken } from "~/lib/session";
import { PROFILES, type Lang, type Profile } from "~/shared/domain";

export const Route = createFileRoute("/$lang/add-activity")({
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).profiles.addTitle),
  component: () => <SessionGate roles={[...PROFILES]}><AddActivity /></SessionGate>,
});

// « Ajouter une activité » : même compte, même numéro, un profil de plus (et ses questions d'accueil).
function AddActivity() {
  const lang = useLang();
  const t = useT();
  const token = useToken();
  const navigate = useNavigate();
  const { session, setSpace } = useSession();
  const addProfile = useMutation(api.users.addProfile);
  const missing = PROFILES.filter((profile) => !session?.profiles.includes(profile));
  const [profile, setProfile] = useState<Profile | undefined>(missing.length === 1 ? missing[0] : undefined);
  const [step, setStep] = useState<1 | 2>(1);
  const [answers, setAnswers] = useState<ProfileAnswers>(emptyAnswers);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!missing.length) return <EmptyState title={t.profiles.allAdded} />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    try {
      await addProfile({ token, profile, ...answersFor(profile, answers) });
      setSpace(profile);
      void navigate({ to: homePath[profile], params: { lang } });
    } catch (reason) {
      setError(errorMessage(reason, t));
    } finally {
      setBusy(false);
    }
  };

  return <Card className="mx-auto max-w-xl p-6 sm:p-8">
    {step === 1 && <div className="grid gap-5">
      <StepHeader step={1} total={2} title={t.profiles.addTitle} intro={t.profiles.addIntro} />
      <ProfileCards options={missing} value={profile} onChange={setProfile} />
      <Button size="lg" disabled={!profile} onClick={() => setStep(2)}>{t.profiles.next}</Button>
    </div>}
    {step === 2 && profile && <form onSubmit={submit} className="grid gap-5">
      <StepHeader step={2} total={2} title={t.profiles.questionsTitle[profile]} intro={t.profiles.questionsIntro[profile]} />
      <ProfileQuestions profile={profile} answers={answers} onChange={setAnswers} />
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={() => setStep(1)}><ArrowLeft aria-hidden="true" />{t.profiles.back}</Button>
        <Button type="submit" size="lg" disabled={busy}>{busy ? t.profiles.adding : t.profiles.add}</Button>
      </div>
    </form>}
  </Card>;
}
