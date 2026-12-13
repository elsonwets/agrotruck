import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vAvailability, vCategory, vCategoryOrAny, vVehicleClass, vVehicleType, vCondition, vDealKind, vDealStatus, vLang, vMessageEvent, vPriceOfferStatus, vThreadKind, vListingMode, vMissionEvent, vMissionStatus, vOfferStatus, vPositionSource, vProductType, vProfile, vRole, vZone,
} from "./lib/validators";

export default defineSchema({
  // Comptes : clients, transporteurs et propriétaires s'inscrivent eux-mêmes ; l'admin est créé par
  // `users:bootstrapAdmin`. Un compte peut avoir plusieurs profils (`profiles`) ; `role` = profil principal ou admin.
  users: defineTable({
    phone: v.string(),
    phoneKey: v.string(), // chiffres seuls, pour l'unicité
    passwordHash: v.string(),
    role: vRole,
    profiles: v.optional(v.array(vProfile)), // absent sur les anciens comptes : [role] (voir migrations.ts)
    displayName: v.string(),
    companyName: v.optional(v.string()),
    disabled: v.optional(v.boolean()),
    lang: v.optional(vLang),
    // Transporteur
    vehicleCategories: v.optional(v.array(vCategory)),
    capacityTons: v.optional(v.number()),
    workZones: v.optional(v.array(vZone)),
    // Producteur
    mainZone: v.optional(vZone),
    mainLocation: v.optional(v.string()),
    // Propriétaire (location / vente) : régions proposées par défaut dans ses annonces
    ownerZones: v.optional(v.array(vZone)),
    updatedAt: v.optional(v.number()),
  })
    .index("by_phoneKey", ["phoneKey"])
    .index("by_role", ["role"]),

  // Sessions : on ne garde que l'empreinte SHA-256 du jeton (un vol de la base ne donne pas accès aux comptes).
  sessions: defineTable({
    userId: v.id("users"),
    tokenHash: v.string(),
    expiresAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_userId", ["userId"])
    .index("by_expiresAt", ["expiresAt"]),

  // Compteurs de tentatives (connexion, inscription) : indispensables avec des PIN de 4 à 6 chiffres.
  attempts: defineTable({
    key: v.string(),
    count: v.number(),
    since: v.number(),
    lockedUntil: v.optional(v.number()),
    strikes: v.optional(v.number()), // blocages successifs (blocage progressif)
  }).index("by_key", ["key"]),

  trucks: defineTable({
    ownerId: v.id("users"),
    slug: v.string(),
    name: v.string(),
    category: vVehicleType, // type (camion, pelle…) ; en transport, seulement les types de VEHICLE_CATEGORIES
    // Location / vente : « Camion » ou « Engin », obligatoire à la publication. Absent sur le transport et sur les
    // annonces publiées avant ce champ (déduit du type, voir migrations:backfillVehicleClass).
    vehicleClass: v.optional(vVehicleClass),
    listingMode: vListingMode,
    brand: v.optional(v.string()),
    model: v.optional(v.string()),
    capacityTons: v.number(),
    zone: vZone,
    location: v.string(),
    serviceZones: v.array(vZone),
    goods: v.array(v.string()),
    availability: vAvailability,
    description: v.string(),
    photoIds: v.array(v.id("_storage")), // 6 au maximum
    whatsapp: v.optional(v.string()),
    hidden: v.boolean(), // masqué par l'admin
    // Sommes des notes (dénormalisées : le catalogue n'a pas à relire tous les avis).
    ratings: v.optional(v.object({ count: v.number(), vehicleQuality: v.number(), professionalism: v.number(), reliability: v.number() })),
    plate: v.optional(v.string()), // plaque d'immatriculation, en majuscules
    driverId: v.optional(v.id("drivers")), // conducteur affecté (gardé en cohérence avec drivers.truckId)
    // Location / vente (facultatifs : les annonces publiées avant ces champs restent valides, le propriétaire
    // est invité à les compléter). Les régions acceptées sont `serviceZones`.
    condition: v.optional(vCondition),
    conditionNotes: v.optional(v.string()),
    year: v.optional(v.number()),
    meter: v.optional(v.number()), // km pour un camion, heures d'utilisation pour un engin
    priceDay: v.optional(v.number()), // FCFA
    priceWeek: v.optional(v.number()),
    priceMonth: v.optional(v.number()),
    salePrice: v.optional(v.number()),
    negotiable: v.optional(v.boolean()),
    updatedAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_ownerId", ["ownerId"])
    .index("by_hidden", ["hidden"])
    .index("by_hidden_and_listingMode", ["hidden", "listingMode"]),

  missions: defineTable({
    producerId: v.id("users"),
    transporterId: v.optional(v.id("users")),
    clientRequestId: v.optional(v.string()), // choisi par le téléphone : rejouer hors ligne ne crée pas de doublon
    vehicleCategory: vCategoryOrAny,
    pickupZone: vZone,
    pickupLocation: v.string(), // lieu précis (adresse, magasin, GPS) : client, admin et transporteur retenu seulement
    pickupTown: v.optional(v.string()), // ville ou localité, publique (audit M4) ; absente avant la migration
    dropoffZone: vZone,
    dropoffLocation: v.string(),
    dropoffTown: v.optional(v.string()),
    productType: vProductType,
    quantitySacks: v.optional(v.number()),
    quantityKg: v.optional(v.number()),
    neededFrom: v.string(), // YYYY-MM-DD
    comment: v.string(),
    status: vMissionStatus,
    events: v.array(vMissionEvent), // 6 au plus (création, assignation, chargement, 2 livraisons, annulation)
    // Offre retenue par le producteur : prix convenu (FCFA) et camion proposé.
    acceptedOfferId: v.optional(v.id("offers")),
    agreedPrice: v.optional(v.number()),
    // Commission AgroTrucks due par le transporteur (FCFA) : 10 % du prix convenu à l'offre retenue, modifiable par
    // l'admin. Absente sur les anciennes missions : calculée (voir migrations:backfillMissionCommission).
    commission: v.optional(v.number()),
    truckId: v.optional(v.id("trucks")),
    updatedAt: v.optional(v.number()),
  })
    .index("by_producerId", ["producerId"])
    .index("by_transporterId", ["transporterId"])
    .index("by_status", ["status"])
    .index("by_clientRequestId", ["clientRequestId"])
    .index("by_truckId_and_status", ["truckId", "status"]),

  // Offres des transporteurs sur une mission (une par transporteur et par mission, modifiable tant qu'elle attend).
  offers: defineTable({
    missionId: v.id("missions"),
    transporterId: v.id("users"),
    truckId: v.optional(v.id("trucks")),
    price: v.number(), // FCFA
    message: v.string(),
    status: vOfferStatus,
    updatedAt: v.number(),
  })
    .index("by_missionId", ["missionId"])
    .index("by_transporterId", ["transporterId"])
    .index("by_missionId_and_transporterId", ["missionId", "transporterId"]),

  // Avis des producteurs sur un camion (un par producteur et par camion).
  reviews: defineTable({
    truckId: v.id("trucks"),
    userId: v.id("users"),
    vehicleQuality: v.number(),
    professionalism: v.number(),
    reliability: v.number(),
    updatedAt: v.number(),
  })
    .index("by_truckId", ["truckId"])
    .index("by_truckId_and_userId", ["truckId", "userId"]),

  // Conducteurs d'une entreprise (transporteur avec 2 véhicules ou plus) : pas de compte, ils partagent leur
  // position par un lien de suivi (trackingLinks).
  drivers: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    phone: v.string(), // numéro WhatsApp, pour le lien wa.me
    truckId: v.optional(v.id("trucks")),
    disabled: v.boolean(),
    updatedAt: v.number(),
  }).index("by_ownerId", ["ownerId"]),

  // Liens de suivi envoyés par WhatsApp : on ne garde que l'empreinte SHA-256 du jeton, comme pour les sessions.
  trackingLinks: defineTable({
    ownerId: v.id("users"),
    driverId: v.id("drivers"),
    truckId: v.id("trucks"),
    missionId: v.optional(v.id("missions")),
    tokenHash: v.string(),
    expiresAt: v.number(),
    revokedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_driverId", ["driverId"])
    .index("by_truckId", ["truckId"])
    .index("by_expiresAt", ["expiresAt"]),

  // Demandes de location / achat envoyées à AgroTrucks (intermédiaire). Coordonnées du client et du propriétaire
  // visibles seulement par l'admin ; le propriétaire ne voit que le nombre et le statut de ses demandes.
  dealRequests: defineTable({
    truckId: v.id("trucks"),
    ownerId: v.id("users"),
    kind: vDealKind,
    // Copie du véhicule au moment de la demande : le contrat reste lisible si l'annonce change ou disparaît.
    truckName: v.string(),
    truckCategory: vVehicleType,
    truckClass: v.optional(vVehicleClass), // absent sur les anciennes demandes : déduit du type
    clientName: v.string(),
    clientPhone: v.string(),
    clientPhoneKey: v.string(),
    clientZone: v.optional(vZone),
    clientUserId: v.optional(v.id("users")),
    startDate: v.optional(v.string()), // YYYY-MM-DD (location)
    endDate: v.optional(v.string()),
    message: v.string(),
    // Fourchette proposée par le client (prix négociable) et réponse du propriétaire
    offerMin: v.optional(v.number()), // FCFA, par jour (location) ou total (vente)
    offerMax: v.optional(v.number()),
    offerStatus: v.optional(vPriceOfferStatus),
    offerAnsweredAt: v.optional(v.number()),
    status: vDealStatus,
    history: v.array(v.object({ status: vDealStatus, at: v.number() })),
    notes: v.string(), // notes internes de l'admin
    // Lien de suivi secret du client sans compte (empreinte SHA-256 seulement, comme les liens conducteurs)
    guestTokenHash: v.optional(v.string()),
    guestExpiresAt: v.optional(v.number()),
    agreedPrice: v.optional(v.number()), // FCFA
    commission: v.optional(v.number()), // FCFA
    updatedAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_truckId", ["truckId"])
    .index("by_ownerId", ["ownerId"])
    .index("by_clientPhoneKey_and_truckId", ["clientPhoneKey", "truckId"])
    .index("by_clientUserId", ["clientUserId"])
    .index("by_guestTokenHash", ["guestTokenHash"]),

  // Messagerie interne. Un fil est rattaché à une demande (deal_client / deal_owner), une offre ou une mission ;
  // les droits sont recalculés à chaque appel à partir de cet objet (voir convex/messages.ts).
  threads: defineTable({
    kind: vThreadKind,
    dealId: v.optional(v.id("dealRequests")),
    offerId: v.optional(v.id("offers")),
    missionId: v.optional(v.id("missions")),
    title: v.string(), // véhicule ou trajet, pour la liste des conversations
    lastMessageAt: v.number(),
    lastPreview: v.string(),
    adminUnread: v.number(), // messages non lus par l'équipe AgroTrucks (fils de location / vente)
    guestUnread: v.optional(v.number()), // client sans compte (fil deal_client)
  })
    .index("by_dealId_and_kind", ["dealId", "kind"])
    .index("by_offerId", ["offerId"])
    .index("by_missionId_and_kind", ["missionId", "kind"])
    .index("by_lastMessageAt", ["lastMessageAt"]),

  // Participants avec un compte (client, transporteur, propriétaire) et leurs non-lus.
  threadMembers: defineTable({
    threadId: v.id("threads"),
    userId: v.id("users"),
    space: vProfile, // espace où le fil apparaît
    unread: v.number(),
    lastMessageAt: v.number(),
  })
    .index("by_userId_and_lastMessageAt", ["userId", "lastMessageAt"])
    .index("by_threadId", ["threadId"]),

  messages: defineTable({
    threadId: v.id("threads"),
    author: v.union(v.literal("member"), v.literal("admin"), v.literal("guest"), v.literal("system")),
    userId: v.optional(v.id("users")),
    body: v.string(),
    event: v.optional(vMessageEvent),
    clientId: v.optional(v.string()), // choisi par le téléphone : un message rejoué hors ligne n'est pas doublé
    // Coordonnées masquées dans `body` (audit M7) : texte d'origine, montré à l'admin seulement.
    original: v.optional(v.string()),
  })
    .index("by_threadId", ["threadId"])
    .index("by_threadId_and_clientId", ["threadId", "clientId"]),

  // Photos envoyées (audit H4) : vérifiées par uploads.register, au nom de leur auteur, rattachées à une annonce.
  uploads: defineTable({
    storageId: v.id("_storage"),
    userId: v.id("users"),
    truckId: v.optional(v.id("trucks")), // absent tant que la photo n'est pas publiée (supprimée après 24 h)
  })
    .index("by_storageId", ["storageId"])
    .index("by_truckId", ["truckId"]),

  // Dernière position connue de chaque camion : une ligne par camion, remplacée à chaque envoi (pas d'historique).
  positions: defineTable({
    truckId: v.id("trucks"),
    lat: v.number(),
    lng: v.number(),
    accuracy: v.optional(v.number()), // mètres
    speed: v.optional(v.number()), // m/s
    heading: v.optional(v.number()), // degrés
    at: v.number(), // heure du serveur à la réception
    source: vPositionSource,
    driverId: v.optional(v.id("drivers")),
  }).index("by_truckId", ["truckId"]),
});
