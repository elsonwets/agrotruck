import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { CirclePlus, LogOut, ShieldCheck } from "~/components/ui/icons";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { SessionGate } from "~/components/session-gate";
import { Button, buttonClass } from "~/components/ui/button";
import { FormActions, LeavePrompt, useLeaveGuard } from "~/components/ui/form-actions";
import { Badge, Card, CardsSkeleton, PageTitle } from "~/components/ui/card";
import { Chips, Field, FormMessage, Input, Select } from "~/components/ui/form";
import { ChangePinForm } from "~/components/profiles/change-pin";
import { dictFor } from "~/i18n";
import { errorMessage } from "~/lib/errors";
import { useLang, useT } from "~/lib/i18n";
import { privateHead } from "~/lib/private-route";
import { homePath, useSession, useToken } from "~/lib/session";
import { LANGS, PROFILES, VEHICLE_CATEGORIES, type Lang, type VehicleCategory } from "~/shared/domain";
import { zones, type Zone } from "~/shared/zones";

export const Route = createFileRoute("/$lang/profile")({
  head: ({ params }) => privateHead(params.lang, dictFor(params.lang as Lang).profile.title),
  component: () => <SessionGate roles={["admin", ...PROFILES]}><ProfilePage /></SessionGate>,
});

function ProfilePage() {
  const t = useT();
  const token = useToken();
  const me = useQuery(api.users.me, { token });
  if (!me) return <CardsSkeleton label={t.common.loading} />;
  return <ProfileForm key={me._id} me={me} />;
}

type Me = NonNullable<ReturnType<typeof useQuery<typeof api.users.me>>>;

function ProfileForm({ me }: { me: Me }) {
  const t = useT();
  const lang = useLang();
  const token = useToken();
  const update = useMutation(api.users.updateProfile);
  const logoutAll = useMutation(api.auth.logoutAll);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const has = (profile: (typeof PROFILES)[number]) => me.profiles.includes(profile);
  const [ownerZones, setOwnerZones] = useState<Zone[]>(me.ownerZones);
  const [form, setForm] = useState({
    displayName: me.displayName, companyName: me.companyName ?? "", lang: me.lang ?? "",
    capacityTons: me.capacityTons?.toString() ?? "", mainZone: me.mainZone ?? "", mainLocation: me.mainLocation ?? "",
  });
  const [categories, setCategories] = useState<VehicleCategory[]>(me.vehicleCategories);
  const [workZones, setWorkZones] = useState<Zone[]>(me.workZones);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { session, space, signOut } = useSession();
  // Modifications non enregistrées : quitter la page (Retour, en-tête) demande confirmation.
  const snapshot = JSON.stringify({ form, categories, workZones, ownerZones });
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const { blocker } = useLeaveGuard(snapshot !== savedSnapshot);
  const back = () => void navigate({ to: homePath[space ?? session?.role ?? "producer"], params: { lang } });
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: event.target.value });
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await update({
        token, displayName: form.displayName, companyName: form.companyName,
        ...(form.lang ? { lang: form.lang as Lang } : {}),
        ...(has("owner") ? { ownerZones } : {}),
        ...(has("transporter") ? { vehicleCategories: categories, workZones, ...(form.capacityTons ? { capacityTons: Number(form.capacityTons) } : {}) } : {}),
        ...(has("producer") ? { mainZone: (form.mainZone || null) as Zone | null, mainLocation: form.mainLocation } : {}),
      });
      setSavedSnapshot(snapshot);
      setMessage({ ok: true, text: t.profile.saved });
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  };

  return <div className="mx-auto max-w-2xl">
    <PageTitle title={t.profile.title} />
    {me.role !== "admin" && <div className="mt-4 flex flex-wrap items-center gap-2">
      {me.profiles.map((profile) => <Badge key={profile} tone="brand" className="px-3 py-1.5 text-sm">{t.roles[profile]}</Badge>)}
      {me.profiles.length < PROFILES.length && <Link to="/$lang/add-activity" params={{ lang }} className={buttonClass("ghost", "sm")}><CirclePlus aria-hidden="true" />{t.profiles.addActivity}</Link>}
    </div>}
    <Card className="mt-6 p-5 sm:p-7">
      <form onSubmit={submit} className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="profile-name" label={t.auth.name}><Input id="profile-name" value={form.displayName} onChange={set("displayName")} required /></Field>
          {/* Numéro = identifiant de connexion, non vérifié : changé par l'admin seulement (audit C3). */}
          <Field id="profile-phone" label={t.auth.phone} hint={t.profile.phoneHint}><Input id="profile-phone" type="tel" value={me.phone} readOnly disabled /></Field>
        </div>
        <Field id="profile-company" label={`${t.auth.company} (${t.common.optional})`}><Input id="profile-company" value={form.companyName} onChange={set("companyName")} /></Field>

        {has("transporter") && <>
          <Chips label={t.auth.vehicles} options={VEHICLE_CATEGORIES.map((id) => ({ id, label: t.categories[id].label }))} selected={categories} onToggle={(value) => setCategories(toggle(categories, value))} />
          <Field id="profile-capacity" label={t.profile.capacity}><Input id="profile-capacity" type="number" min="0" max="100" step="0.5" value={form.capacityTons} onChange={set("capacityTons")} /></Field>
          <Chips label={t.auth.workZones} options={zones} selected={workZones} onToggle={(value) => setWorkZones(toggle(workZones, value))} />
          <p className="-mt-2 text-sm text-muted">{t.profile.zonesHint}</p>
        </>}

        {has("owner") && <Chips label={t.profiles.ownerZones} options={zones} selected={ownerZones} onToggle={(value) => setOwnerZones(toggle(ownerZones, value))} />}

        {has("producer") && <div className="grid gap-4 sm:grid-cols-2">
          <Field id="profile-zone" label={t.auth.region}>
            <Select id="profile-zone" value={form.mainZone} onChange={set("mainZone")}>
              <option value="">{t.producer.regionPlaceholder}</option>
              {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
            </Select>
          </Field>
          <Field id="profile-village" label={t.auth.village}><Input id="profile-village" value={form.mainLocation} onChange={set("mainLocation")} /></Field>
        </div>}

        <Field id="profile-lang" label={t.profile.language}>
          <Select id="profile-lang" value={form.lang} onChange={set("lang")}>
            <option value="">—</option>
            {LANGS.map((lang) => <option key={lang} value={lang}>{dictFor(lang).langName}</option>)}
          </Select>
        </Field>

        {message && <FormMessage tone={message.ok ? "success" : "error"}>{message.text}</FormMessage>}
        <FormActions busy={busy} saveLabel={t.common.save} onBack={back} />
        <LeavePrompt blocker={blocker} />
      </form>
    </Card>
    {/* PIN de 6 chiffres, autres appareils déconnectés (audit H2 / H3). */}
    <Card className="mt-6 p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><ShieldCheck className="size-5 text-brand-700" aria-hidden="true" />{t.auth.changePinTitle}</h2>
      <p className="mt-1 mb-4 text-sm text-muted">{t.auth.changePinIntro}</p>
      <ChangePinForm token={token} />
      {/* Toutes les sessions, y compris celle-ci : confirmation avant (on se retrouve déconnecté). */}
      <div className="mt-6 border-t border-line pt-5">
        <p className="font-semibold">{t.auth.logoutAll}</p>
        <p className="mt-1 text-sm text-muted">{t.auth.logoutAllHint}</p>
        {confirmLogout
          ? <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="ghost" onClick={() => setConfirmLogout(false)}>{t.common.cancel}</Button>
              <Button variant="danger" onClick={() => void logoutAll({ token }).catch(() => null).then(() => signOut(lang))}><LogOut aria-hidden="true" />{t.auth.logoutAllConfirm}</Button>
            </div>
          : <Button variant="secondary" className="mt-3" onClick={() => setConfirmLogout(true)}><LogOut aria-hidden="true" />{t.auth.logoutAll}</Button>}
      </div>
    </Card>
  </div>;
}
