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

// Types de véhicules « comme on les appelle ici », dans l'ordre d'affichage (le camion d'abord). Ce sont les types
// du transport (missions, véhicules des transporteurs).
export const VEHICLE_CATEGORIES = ["camion", "camionnette", "moto_tricycle", "tracteur", "semi_remorque"] as const;
export type VehicleCategory = (typeof VEHICLE_CATEGORIES)[number];
export const isVehicleCategory = (value: unknown): value is VehicleCategory => VEHICLE_CATEGORIES.includes(value as VehicleCategory);

// Location / vente : chaque annonce est soit un camion (véhicule routier), soit un engin (agricole ou de chantier).
export const VEHICLE_CLASSES = ["truck", "machine"] as const;
export type VehicleClass = (typeof VEHICLE_CLASSES)[number];
export const isVehicleClass = (value: unknown): value is VehicleClass => VEHICLE_CLASSES.includes(value as VehicleClass);

// Types proposés pour chaque catégorie (le tracteur est un engin ; en transport il reste « tracteur + remorque »).
export const TRUCK_TYPES = ["camion", "camionnette", "semi_remorque", "moto_tricycle"] as const;
export const MACHINE_TYPES = ["tracteur", "moissonneuse", "motoculteur", "pelle", "chargeuse", "niveleuse", "bulldozer", "compacteur"] as const;
export type MachineType = (typeof MACHINE_TYPES)[number];

// Tous les types d'annonce : ceux du transport + les engins.
export type VehicleType = VehicleCategory | MachineType;
export const VEHICLE_TYPES: readonly VehicleType[] = [...VEHICLE_CATEGORIES, ...MACHINE_TYPES.filter((type) => type !== "tracteur")];
export const isVehicleType = (value: unknown): value is VehicleType => VEHICLE_TYPES.includes(value as VehicleType);

export const typesOfClass = (vehicleClass: VehicleClass): readonly VehicleType[] => (vehicleClass === "machine" ? MACHINE_TYPES : TRUCK_TYPES);

// Catégorie déduite du type (anciennes annonces) : engin seulement pour un type d'engin, camion sinon (en cas de doute).
export const classOfType = (type: VehicleType): VehicleClass => (MACHINE_TYPES.includes(type as MachineType) ? "machine" : "truck");

// Catégorie d'une annonce ou d'une demande : celle enregistrée, sinon celle déduite du type.
export const listingClass = (listing: { vehicleClass?: VehicleClass | null; category: VehicleType }): VehicleClass =>
  listing.vehicleClass ?? classOfType(listing.category);

// Rubriques publiques : /rental/trucks, /rental/machinery, /sale/trucks, /sale/machinery.
export const CLASS_SECTIONS = { truck: "trucks", machine: "machinery" } as const satisfies Record<VehicleClass, string>;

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
// Clé d'un numéro (unicité, recherche), audit B1 : chiffres seuls, préfixe international « 00 » retiré, indicatif
// 245 ajouté à un numéro local de Guinée-Bissau (9 chiffres sans « + »). « 00245 955 000 002 », « +245955000002 »
// et « 955 000 002 » donnent tous « 245955000002 ».
export const GB_COUNTRY_CODE = "245";
export function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 9 && !phone.trim().startsWith("+")) digits = GB_COUNTRY_CODE + digits;
  return digits;
}

// Clés à essayer pour retrouver un compte : la clé normalisée, puis l'ancienne (chiffres seuls) tant que la
// migration migrations:normalizePhoneKeys n'est pas passée.
export function phoneKeys(phone: string): string[] {
  return [...new Set([normalizePhone(phone), phone.replace(/\D/g, "")])].filter(Boolean);
}
