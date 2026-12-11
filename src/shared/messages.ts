// Messagerie interne : les échanges passent par le site, jamais par une autre application.
// - Location / vente : un fil client ↔ AgroTrucks et un fil propriétaire ↔ AgroTrucks par demande (ils ne se
//   parlent jamais directement) ;
// - Transport : un fil par offre (questions avant le choix) et un fil par mission (client ↔ transporteur retenu).

export const THREAD_KINDS = ["deal_client", "deal_owner", "offer", "mission"] as const;
export type ThreadKind = (typeof THREAD_KINDS)[number];

export const MESSAGE_EVENTS = ["request", "offer_made", "offer_accepted", "offer_refused", "status"] as const;
export type MessageEvent = (typeof MESSAGE_EVENTS)[number];

export const MESSAGE_MAX = 2000;
export const GUEST_LINK_DAYS = 30; // lien de suivi d'une demande envoyée sans compte

// Texte d'un message : espaces normalisés en bordure, longueur limitée, jamais vide.
export function cleanMessage(body: string): string | null {
  const text = body.replace(/\r\n/g, "\n").trim().slice(0, MESSAGE_MAX);
  return text ? text : null;
}
