// Vocabulaire métier partagé entre le navigateur, le rendu serveur et Convex.

export const LANGS = ["fr", "en", "pt"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "pt"; // langue officielle de la Guinée-Bissau
export const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

// Profils d'activité : un compte (un numéro de téléphone) peut en avoir plusieurs. « producer » est affiché
// « Client » : il fait transporter, loue ou achète. « owner » loue ou vend ses véhicules via AgroTrucks.
export const PROFILES = ["producer", "transporter", "owner"] as const;
export type Profile = (typeof PROFILES)[number];
export const isProfile = (value: unknown): value is Profile => PROFILES.includes(value as Profile);

// `role` d'un compte : « admin », ou le profil choisi à l'inscription (profil principal).
export const ROLES = ["admin", ...PROFILES] as const;
export type Role = (typeof ROLES)[number];
export const SIGNUP_ROLES = PROFILES; // l'admin n'est jamais créé par inscription

// Types de véhicules « comme on les appelle ici », dans l'ordre d'affichage (le camion d'abord).
export const VEHICLE_CATEGORIES = ["camion", "camionnette", "moto_tricycle", "tracteur", "semi_remorque"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];

export const LISTING_MODES = ["transport", "rental", "sale"] as const;
export type ListingMode = (typeof LISTING_MODES)[number];

export const AVAILABILITIES = ["available", "in_transit", "maintenance"] as const;
export type Availability = (typeof AVAILABILITIES)[number];

export const PRODUCT_TYPES = ["cashew", "rice", "other"] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const MISSION_STATUSES = ["pending", "assigned", "loaded", "delivered", "cancelled"] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];

export const MISSION_EVENT_TYPES = ["created", "assigned", "loaded", "delivered", "cancelled"] as const;
export type MissionEventType = (typeof MISSION_EVENT_TYPES)[number];

export const PIN_PATTERN = /^\d{4,6}$/;
export const normalizePhone = (phone: string) => phone.replace(/\D/g, "");
