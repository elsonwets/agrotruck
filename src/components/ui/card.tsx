import { VehicleArt, type ArtName } from "~/components/vehicle-icon";
import { cn } from "~/lib/cn";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-card)]", className)} {...props} />;
}

type Tone = "neutral" | "brand" | "harvest" | "success" | "danger" | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-canvas text-muted",
  brand: "bg-brand-50 text-brand-800",
  harvest: "bg-harvest-100 text-harvest-700",
  success: "bg-[#e7f6ec] text-[var(--color-success-ink)]",
  danger: "bg-flag-50 text-[var(--color-danger-ink)]",
  outline: "border border-dashed border-brand-200 text-brand-700",
};

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone], className)} {...props} />;
}

export function PageTitle({ title, intro, actions, art }: { title: string; intro?: string; actions?: React.ReactNode; art?: ArtName }) {
  return <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="flex items-center gap-4">
    {art && <span className="dawn-tile hidden size-16 shrink-0 place-items-center rounded-2xl sm:grid"><VehicleArt name={art} className="size-14" eager /></span>}
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
      {intro && <p className="mt-1.5 max-w-2xl text-muted">{intro}</p>}
    </div>
    </div>
    {actions}
  </div>;
}

/** Bannière d'accueil d'un espace (producteur, transporteur, propriétaire) : la scène dessinée remplit le bloc,
 *  le titre et l'action se posent sur son ciel vide à gauche. */
export function SpaceBanner({ image, title, intro, actions, children }: {
  image: "producer" | "transporter" | "owner"; title: string; intro?: string; actions?: React.ReactNode; children?: React.ReactNode;
}) {
  return <section className="relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-[#e9e4dc]">
    <picture>
      <source media="(min-width: 768px)" srcSet={`/images/banner-${image}.webp`} />
      <img src={`/images/banner-${image}-1000.webp`} alt="" width={2000} height={667} decoding="async" fetchPriority="high"
        className="absolute inset-0 size-full object-cover object-[85%_50%]" />
    </picture>
    {/* Voile clair à gauche sur mobile, là où l'image n'a pas assez de ciel pour le texte. */}
    <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-white/85 via-white/55 to-transparent md:from-white/40 md:via-transparent" />
    <div className="relative flex min-h-48 flex-col justify-center gap-4 p-5 sm:min-h-56 sm:p-8 lg:min-h-64">
      <div className="max-w-md">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {intro && <p className="mt-1.5 text-ink/80">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      {children}
    </div>
  </section>;
}

/** En-tête des pages publiques : le texte à gauche, le dessin du véhicule sur le fond de l'aube à droite. */
export function PageHero({ eyebrow, eyebrowClass = "text-harvest-700", title, intro, art, children }: {
  eyebrow?: string; eyebrowClass?: string; title: string; intro?: string; art: ArtName; children?: React.ReactNode;
}) {
  return <header className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
    <div className="max-w-3xl">
      {eyebrow && <p className={cn("text-xs font-semibold uppercase tracking-wider", eyebrowClass)}>{eyebrow}</p>}
      <h1 className={cn("text-3xl font-bold tracking-tight sm:text-4xl", eyebrow && "mt-3")}>{title}</h1>
      {intro && <p className="mt-3 text-lg text-muted">{intro}</p>}
      {children}
    </div>
    <span className="dawn-tile hidden h-48 w-72 place-items-center rounded-[var(--radius-card)] md:grid">
      <VehicleArt name={art} className="h-40 w-auto drop-shadow-[0_12px_14px_rgba(122,74,36,0.18)]" eager />
    </span>
  </header>;
}

// État vide : un dessin (ou une icône), ce qui se passe, et l'action à faire (« Publiez votre première annonce »).
export function EmptyState({ title, text, action, icon: Icon, art }: { title: string; text?: string; action?: React.ReactNode; icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>; art?: ArtName }) {
  return <div className="rounded-[var(--radius-card)] border border-dashed border-brand-200 bg-white px-6 py-12 text-center">
    {art
      ? <span className="dawn-tile mx-auto mb-6 grid size-32 place-items-center rounded-full"><VehicleArt name={art} className="size-24" /></span>
      : Icon && <span className="dawn-tile mx-auto mb-4 grid size-14 place-items-center rounded-2xl text-brand-700"><Icon className="size-7" aria-hidden /></span>}
    <p className="text-lg font-semibold text-ink">{title}</p>
    {text && <p className="mx-auto mt-2 max-w-md text-muted">{text}</p>}
    {action && <div className="mt-6">{action}</div>}
  </div>;
}

export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; label: string }) {
  return <div role="group" aria-label={label} className="scroll-row inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-white p-1">
    {options.map(([option, text]) => (
      <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}
        className={cn("min-h-11 shrink-0 whitespace-nowrap rounded-lg px-4 text-sm font-semibold", value === option ? "bg-brand-800 text-white" : "text-muted hover:text-ink")}>
        {text}
      </button>
    ))}
  </div>;
}

// Chiffre clé d'un tableau de bord : icône, grand nombre, libellé court ; lien facultatif ; mis en avant quand il
// y a quelque chose à faire.
export function StatTile({ label, value, icon: Icon, art, highlight, className }: {
  label: string; value: React.ReactNode; icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>; art?: ArtName; highlight?: boolean; className?: string;
}) {
  return <div className={cn("relative h-full overflow-hidden rounded-[var(--radius-card)] border bg-white p-3 shadow-[var(--shadow-card)] sm:p-5", highlight ? "border-harvest-300" : "border-line", className)}>
    {art
      ? <span className="dawn-tile absolute right-2 top-2 hidden size-14 place-items-center rounded-2xl sm:grid"><VehicleArt name={art} className="size-12" /></span>
      : Icon && <Icon className={cn("size-5", highlight ? "text-harvest-700" : "text-brand-700")} aria-hidden />}
    <p className="tabular mt-2 text-2xl font-bold text-brand-900 sm:text-3xl">{value}</p>
    <p className="mt-0.5 text-xs font-semibold leading-tight text-muted sm:text-sm">{label}</p>
  </div>;
}

// Chargement : blocs gris à la forme du contenu (pas de texte « Chargement… » seul, pas d'animation).
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block rounded-lg bg-line/70", className)} />;
}

export function CardsSkeleton({ count = 3, label, className }: { count?: number; label: string; className?: string }) {
  return <div role="status" aria-label={label} className={cn("grid gap-3", className)}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex gap-4 rounded-[var(--radius-card)] border border-line bg-white p-4 sm:p-5">
        <Skeleton className="size-14 shrink-0 rounded-xl" />
        <div className="grid flex-1 content-start gap-2.5"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-3.5 w-1/3" /></div>
      </div>
    ))}
  </div>;
}
