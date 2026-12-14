import { Construction, Container, Forklift, Motorbike, Shovel, Tractor, Truck, Van, Wheat, type IconProps } from "~/components/ui/icons";
import { cn } from "~/lib/cn";
import { isVehicleCategory, type VehicleCategory, type VehicleType } from "~/shared/domain";

const icons: Record<VehicleType, React.ComponentType<IconProps>> = {
  camion: Truck,
  camionnette: Van,
  moto_tricycle: Motorbike,
  tracteur: Tractor,
  semi_remorque: Container,
  moissonneuse: Wheat,
  motoculteur: Tractor,
  pelle: Shovel,
  chargeuse: Forklift,
  niveleuse: Construction,
  bulldozer: Construction,
  compacteur: Construction,
};

/** Pictogramme au trait, pour les petites tailles (16–20 px) dans le texte. */
export function VehicleIcon({ category, ...props }: { category: VehicleType } & IconProps) {
  const Icon = icons[category];
  return <Icon aria-hidden="true" {...props} />;
}

/** Les dessins AgroTrucks (pâte d'argile mate, une pomme de cajou sur chaque chargement), dessinés avec Limora. */
// Objets du quotidien (écrans vides, chiffres, étapes d'une mission), même style.
const OBJECTS = ["sac_cajou", "telephone", "casquette", "cles", "contrat", "loupe", "antenne", "palette", "offre", "poignee_main", "trajet", "entrepot", "argent"] as const;
export type ObjectArt = (typeof OBJECTS)[number];
export type ArtName = VehicleCategory | ObjectArt;
const hasArt = (name: VehicleType | ArtName): name is ArtName => OBJECTS.includes(name as ObjectArt) || isVehicleCategory(name);

export function artSrc(name: ArtName) {
  return `/images/vehicles/${name}.webp`;
}

/** Dessin d'un véhicule ou du sac de cajou, pour les tailles à partir de 32 px. Décoratif : le libellé est toujours écrit à côté.
 *  Les engins qui n'ont pas encore de dessin (pelle, moissonneuse…) gardent leur pictogramme, à la même place. */
export function VehicleArt({ name, className, eager }: { name: VehicleType | ArtName; className?: string; eager?: boolean }) {
  if (!hasArt(name)) return <VehicleIcon category={name} strokeWidth={1.3} className={cn("p-[18%] text-brand-700", className)} />;
  return <img src={artSrc(name)} alt="" aria-hidden="true" width={512} height={512} decoding="async" loading={eager ? "eager" : "lazy"}
    className={cn("pointer-events-none select-none object-contain", className)} />;
}

/** Couverture d'une annonce sans photo : le dessin du véhicule sur le fond de l'aube. */
export function VehicleCover({ category, className }: { category: VehicleType; className?: string }) {
  return <span className={cn("dawn-tile grid size-full place-items-center", className)}>
    <VehicleArt name={category} className="h-[78%] w-auto drop-shadow-[0_12px_14px_rgba(122,74,36,0.18)]" />
  </span>;
}
