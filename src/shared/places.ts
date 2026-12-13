// Lieux d'une mission (audit M4) : la ville ou localité de départ et d'arrivée est publique pour les transporteurs ;
// le lieu précis (adresse, magasin, coordonnées GPS) n'est donné qu'au client, à l'admin et au transporteur retenu,
// une fois la mission attribuée. Règles partagées par Convex et l'interface.

import { maskContacts } from "./contacts";
import { distanceMeters, zoneCenter } from "./fleet";
import { zoneLabels, type Zone } from "./zones";

const COORDINATES = /-?\d{1,3}[.,]\d{3,}/; // 12.05123 ou -15,98765 : une position GPS, jamais dans une ville
const TOWN_MAX = 60;

// Ville ou localité publique : courte, sans coordonnées ni contact ; à défaut, le nom de la région.
export function publicTown(town: string | undefined, zone: Zone): string {
  const cleaned = maskContacts((town ?? "").replace(/\s+/g, " ").trim().slice(0, TOWN_MAX)).text;
  if (!cleaned || COORDINATES.test(cleaned) || /gps/i.test(cleaned) || cleaned.includes("[…]")) return zoneLabels[zone];
  return cleaned;
}

// Distance approximative par la route entre les chefs-lieux des deux régions (vol d'oiseau × 1,3, arrondie à 10 km),
// pour aider à chiffrer une offre sans connaître le lieu exact. null dans une même région.
export const ROAD_FACTOR = 1.3;
export function approxKm(pickup: Zone, dropoff: Zone): number | null {
  if (pickup === dropoff) return null;
  return Math.max(10, Math.round((distanceMeters(zoneCenter(pickup), zoneCenter(dropoff)) / 1000) * ROAD_FACTOR / 10) * 10);
}
