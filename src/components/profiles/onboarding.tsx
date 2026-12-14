import { Check } from "~/components/ui/icons";
import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { Chips, Field, Input, Select } from "~/components/ui/form";
import { cn } from "~/lib/cn";
import { useT } from "~/lib/i18n";
import { VEHICLE_CATEGORIES, type Profile, type VehicleCategory } from "~/shared/domain";
import { zones, type Zone } from "~/shared/zones";

// Étapes d'accueil communes à l'inscription et à « Ajouter une activité » : choix du profil (grandes cartes),
// puis les quelques questions propres au profil.

// Chaque profil a son dessin : le sac de cajou du producteur, le camion du transporteur, le tracteur du loueur ou vendeur.
const look: Record<Profile, ArtName> = { producer: "sac_cajou", transporter: "camion", owner: "tracteur" };

export function ProfileCards({ options, value, onChange }: { options: readonly Profile[]; value?: Profile; onChange: (profile: Profile) => void }) {
  const t = useT();
  return <div className="grid gap-3">
    {options.map((profile) => {
      const art = look[profile];
      const selected = value === profile;
      return <button key={profile} type="button" aria-pressed={selected} onClick={() => onChange(profile)}
        className={cn("flex items-center gap-4 rounded-[var(--radius-card)] border p-4 text-left sm:p-5", selected ? "border-brand-800 bg-brand-50 ring-2 ring-brand-800" : "border-line bg-white hover:border-brand-200")}>
        <span className="dawn-tile grid size-16 shrink-0 place-items-center rounded-in-4 sm:rounded-in-5"><VehicleArt name={art} className="size-14" eager /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold leading-snug sm:text-lg">{t.profiles.cards[profile].title}</span>
          <span className="mt-0.5 block text-sm text-muted">{t.profiles.cards[profile].text}</span>
        </span>
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border", selected ? "border-brand-800 bg-brand-800 text-white" : "border-line")}>
          {selected && <Check className="size-4" aria-hidden="true" />}
        </span>
      </button>;
    })}
  </div>;
}

export interface ProfileAnswers {
  mainZone: Zone | "";
  mainLocation: string;
  vehicleCategories: VehicleCategory[];
  workZones: Zone[];
  ownerZones: Zone[];
}

export const emptyAnswers: ProfileAnswers = { mainZone: "", mainLocation: "", vehicleCategories: [], workZones: [], ownerZones: [] };

// Réponses utiles au profil choisi, au format attendu par auth.signup et users.addProfile.
export function answersFor(profile: Profile, answers: ProfileAnswers) {
  if (profile === "producer") return { mainZone: answers.mainZone || undefined, mainLocation: answers.mainLocation || undefined };
  if (profile === "transporter") return { vehicleCategories: answers.vehicleCategories, workZones: answers.workZones };
  return { ownerZones: answers.ownerZones };
}

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

export function ProfileQuestions({ profile, answers, onChange }: { profile: Profile; answers: ProfileAnswers; onChange: (answers: ProfileAnswers) => void }) {
  const t = useT();
  const set = <K extends keyof ProfileAnswers>(key: K, value: ProfileAnswers[K]) => onChange({ ...answers, [key]: value });
  if (profile === "producer") {
    return <div className="grid gap-4 sm:grid-cols-2">
      <Field id="onboarding-zone" label={t.auth.region}>
        <Select id="onboarding-zone" value={answers.mainZone} onChange={(event) => set("mainZone", event.target.value as Zone | "")}>
          <option value="">{t.producer.regionPlaceholder}</option>
          {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
        </Select>
      </Field>
      <Field id="onboarding-village" label={`${t.auth.village} (${t.common.optional})`}>
        <Input id="onboarding-village" value={answers.mainLocation} onChange={(event) => set("mainLocation", event.target.value)} />
      </Field>
    </div>;
  }
  if (profile === "transporter") {
    return <div className="grid gap-5">
      <Chips label={t.auth.vehicles} options={VEHICLE_CATEGORIES.map((id) => ({ id, label: t.categories[id].label }))} selected={answers.vehicleCategories}
        onToggle={(value) => set("vehicleCategories", toggle(answers.vehicleCategories, value))} />
      <Chips label={t.auth.workZones} options={zones} selected={answers.workZones} onToggle={(value) => set("workZones", toggle(answers.workZones, value))} />
    </div>;
  }
  return <Chips label={t.profiles.ownerZones} options={zones} selected={answers.ownerZones} onToggle={(value) => set("ownerZones", toggle(answers.ownerZones, value))} />;
}

export function StepHeader({ step, total, title, intro }: { step: number; total: number; title: string; intro?: string }) {
  const t = useT();
  return <div>
    <div className="flex items-center gap-3">
      <div className="flex flex-1 gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, index) => <span key={index} className={cn("h-1.5 flex-1 rounded-full", index < step ? "bg-brand-800" : "bg-line")} />)}
      </div>
      <p className="text-xs font-semibold text-muted">{t.profiles.stepOf(step, total)}</p>
    </div>
    <h1 className="mt-5 text-2xl font-bold">{title}</h1>
    {intro && <p className="mt-1 text-muted">{intro}</p>}
  </div>;
}
