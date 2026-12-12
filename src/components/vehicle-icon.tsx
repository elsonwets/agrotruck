import { Construction, Container, Forklift, Motorbike, Shovel, Tractor, Truck, Van, Wheat, type LucideProps } from "lucide-react";
import type { VehicleType } from "~/shared/domain";

const icons: Record<VehicleType, React.ComponentType<LucideProps>> = {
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

export function VehicleIcon({ category, ...props }: { category: VehicleType } & LucideProps) {
  const Icon = icons[category];
  return <Icon aria-hidden="true" {...props} />;
}
