import { Link } from "@tanstack/react-router";
import type { Id } from "../../../convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import { Badge, Card } from "~/components/ui/card";
import { VehicleArt, VehicleIcon } from "~/components/vehicle-icon";
import type { Dict } from "~/i18n";
import { ThreadView } from "~/components/messages/thread-view";
import { useT } from "~/lib/i18n";
import type { MissionStatus } from "~/shared/domain";
import { zoneLabels } from "~/shared/zones";

export type MissionView = NonNullable<FunctionReturnType<typeof api.missions.get>>;

// Trajet en deux niveaux : régions en gros (« Bafatá → Bissau (SAB) »), lieux précis en petit dessous.
export function missionRoute(mission: Pick<MissionView, "pickupZone" | "dropoffZone">) {
  return `${zoneLabels[mission.pickupZone]} → ${zoneLabels[mission.dropoffZone]}`;
}

// Lieux : précis pour le client, l'admin et le transporteur retenu ; ville ou localité pour les autres (audit M4,
// filtré par Convex).
export function missionPlaces(mission: Pick<MissionView, "pickupLocation" | "dropoffLocation">) {
  return `${mission.pickupLocation} → ${mission.dropoffLocation}`;
}

export function missionQuantity(mission: Pick<MissionView, "quantitySacks" | "quantityKg">, t: Dict) {
  return [
    mission.quantitySacks ? t.common.sacks(mission.quantitySacks) : null,
    mission.quantityKg ? (mission.quantityKg >= 1000 ? t.common.tonnes(Number((mission.quantityKg / 1000).toFixed(1))) : t.common.kg(mission.quantityKg)) : null,
  ].filter(Boolean).join(" · ");
}

const statusTone: Record<MissionStatus, "harvest" | "brand" | "neutral" | "success" | "danger"> = {
  pending: "harvest", assigned: "brand", loaded: "brand", delivered: "success", cancelled: "danger",
};

export function StatusBadge({ status, perspective = "producer" }: { status: MissionStatus; perspective?: "producer" | "transporter" }) {
  const t = useT();
  return <Badge tone={statusTone[status]}>{(perspective === "transporter" ? t.missionStatusTransporter : t.missionStatus)[status]}</Badge>;
}

export function PendingBadge() {
  const t = useT();
  return <Badge tone="outline">{t.offline.pendingBadge}</Badge>;
}

type CardMission = Pick<MissionView, "status" | "vehicleCategory" | "pickupLocation" | "pickupZone" | "dropoffLocation" | "dropoffZone" | "productType" | "quantitySacks" | "quantityKg" | "neededFrom">
  & Partial<Pick<MissionView, "pendingOffers" | "myOffer" | "agreedPrice" | "approxKm">>;

export function MissionCard({ mission, link, perspective = "producer", pending, children }: {
  mission: CardMission;
  link?: { to: string; params: Record<string, string> };
  perspective?: "producer" | "transporter";
  pending?: boolean;
  children?: React.ReactNode;
}) {
  const t = useT();
  const summary = <>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-lg font-semibold leading-snug">{missionRoute(mission)}</p>
        <p className="mt-0.5 break-words text-sm text-muted">{missionPlaces(mission)}</p>
      </div>
      {/* « Disponible » sur chaque mission de la liste des missions disponibles ne dit rien : statut masqué là. */}
      <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{pending && <PendingBadge />}{!(perspective === "transporter" && mission.status === "pending") && <StatusBadge status={mission.status} perspective={perspective} />}</div>
    </div>
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
      {mission.vehicleCategory !== "any" && <VehicleIcon category={mission.vehicleCategory} className="size-4 text-brand-700" />}
      <span>{t.products[mission.productType]}{missionQuantity(mission, t) && ` · ${missionQuantity(mission, t)}`}</span>
      <span>· {t.common.day(mission.neededFrom)}</span>
      {mission.approxKm ? <span>· {t.producer.approxKm(mission.approxKm)}</span> : null}
    </p>
    {mission.agreedPrice !== undefined && <p className="mt-2 text-sm"><span className="text-muted">{t.offers.agreedPrice} :</span> <span className="font-semibold text-brand-900">{t.common.price(mission.agreedPrice)}</span></p>}
    {mission.status === "pending" && (mission.pendingOffers || mission.myOffer) && <p className="mt-2 flex flex-wrap gap-1.5">
      {mission.status === "pending" && mission.pendingOffers ? <Badge tone="harvest">{t.offers.count(mission.pendingOffers)}</Badge> : null}
      {mission.status === "pending" && mission.myOffer && mission.myOffer.status !== "withdrawn"
        ? <Badge tone={mission.myOffer.status === "pending" ? "harvest" : "neutral"}>{t.offers.yourOffer} : {t.common.price(mission.myOffer.price)}</Badge> : null}
    </p>}
  </>;
  const art = mission.vehicleCategory === "any" ? "sac_cajou" : mission.vehicleCategory;
  const body = <div className="flex gap-4">
    <span className="dawn-tile hidden size-16 shrink-0 place-items-center rounded-in-5 sm:grid"><VehicleArt name={art} className="size-14" /></span>
    <div className="min-w-0 flex-1">{summary}</div>
  </div>;
  return <Card className={pending ? "border-dashed p-4 sm:p-5" : "p-4 hover:border-brand-200 sm:p-5"}>
    {link ? <Link to={link.to} params={link.params} className="block">{body}</Link> : body}
    {children && <div className="mt-4 flex flex-wrap gap-2 sm:pl-20">{children}</div>}
  </Card>;
}

export function MissionFacts({ mission }: { mission: MissionView }) {
  const t = useT();
  const vehicle = mission.vehicleCategory === "any" ? t.categories.any : t.categories[mission.vehicleCategory].label;
  const facts = [
    [t.producer.product, t.products[mission.productType]],
    [t.producer.quantity, missionQuantity(mission, t) || "—"],
    [t.producer.date, t.common.day(mission.neededFrom)],
    [t.producer.vehicle, vehicle],
    ...(mission.approxKm ? [[t.producer.distance, t.producer.approxKm(mission.approxKm)]] : []),
    ...(mission.agreedPrice !== undefined ? [[t.offers.agreedPrice, t.common.price(mission.agreedPrice)]] : []),
  ];
  return <Card className="p-5">
    <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
      {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>)}
    </dl>
    {mission.comment && <p className="mt-4 border-t border-line pt-4 text-sm"><span className="text-muted">{t.producer.comment} : </span>{mission.comment}</p>}
  </Card>;
}

// Contact de l'autre partie d'une mission. Les échanges passent par la messagerie du site (fil de la mission),
// plus par des liens d'appel ou WhatsApp.
export function ContactCard({ title, contact, empty, missionId }: { title: string; contact: { name: string; phone?: string } | null; empty: string; missionId?: Id<"missions"> }) {
  const t = useT();
  return <Card className="p-5">
    <h2 className="font-semibold text-muted">{title}</h2>
    {contact ? <>
      <p className="mt-1 text-lg font-semibold">{contact.name}</p>
      {contact.phone && <p className="text-sm text-muted">{contact.phone}</p>}
      {/* Fil de la mission : client et transporteur retenu s'écrivent ici (numéros masqués, seul l'admin les voit). */}
      {missionId
        ? <div className="mt-4 border-t border-line pt-4"><p className="mb-2 text-sm font-semibold">{t.messages.missionThread}</p><ThreadView target={{ missionId }} /></div>
        : !contact.phone && <p className="mt-2 text-sm text-muted">{empty}</p>}
    </> : <p className="mt-2 text-sm text-muted">{empty}</p>}
  </Card>;
}

export function MissionHistory({ events, myId }: { events: MissionView["events"]; myId?: string }) {
  const t = useT();
  return <section className="mt-8">
    <h2 className="text-lg font-semibold">{t.producer.history}</h2>
    <ol className="mt-3 space-y-3 border-l-2 border-brand-100 pl-5">
      {events.map((event, index) => (
        <li key={index} className="relative">
          <span className="absolute -left-[27px] top-1.5 size-3 rounded-full border-2 border-white bg-brand-600" aria-hidden="true" />
          <p className="font-semibold">{t.missionEvents[event.type]}{event.userId && event.userId === myId ? ` ${t.producer.byYou}` : ""}</p>
          <p className="text-xs text-muted">{t.common.dateTime(event.at)}{event.comment ? ` · ${event.comment}` : ""}</p>
        </li>
      ))}
    </ol>
  </section>;
}
