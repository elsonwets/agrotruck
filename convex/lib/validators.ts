import { v, type VLiteral } from "convex/values";
import {
  AVAILABILITIES, LANGS, LISTING_MODES, MISSION_EVENT_TYPES, MISSION_STATUSES, PRODUCT_TYPES, PROFILES, ROLES, VEHICLE_CATEGORIES, VEHICLE_CLASSES, VEHICLE_TYPES,
} from "../../src/shared/domain";
import { zones } from "../../src/shared/zones";
import { OFFER_STATUSES } from "../../src/shared/offers";
import { CONDITIONS, DEAL_STATUSES, PRICE_OFFER_STATUSES } from "../../src/shared/marketplace";
import { MESSAGE_EVENTS, THREAD_KINDS } from "../../src/shared/messages";

// Validateurs Convex construits à partir des mêmes listes que l'interface : une seule source de vérité.
const literals = <const T extends readonly string[]>(values: T) =>
  v.union(...(values.map((value) => v.literal(value)) as VLiteral<T[number], "required">[]));

export const vRole = literals(ROLES);
export const vProfile = literals(PROFILES);
export const vLang = literals(LANGS);
export const vCategory = literals(VEHICLE_CATEGORIES);
export const vCategoryOrAny = v.union(vCategory, v.literal("any"));
export const vVehicleType = literals(VEHICLE_TYPES); // types d'annonce : transport + engins
export const vVehicleClass = literals(VEHICLE_CLASSES);
export const vListingMode = literals(LISTING_MODES);
export const vAvailability = literals(AVAILABILITIES);
export const vProductType = literals(PRODUCT_TYPES);
export const vMissionStatus = literals(MISSION_STATUSES);
export const vMissionEventType = literals(MISSION_EVENT_TYPES);
export const vZone = literals(zones.map(({ id }) => id));
export const vOfferStatus = literals(OFFER_STATUSES);
export const vCondition = literals(CONDITIONS);
export const vDealStatus = literals(DEAL_STATUSES);
export const vPriceOfferStatus = literals(PRICE_OFFER_STATUSES);
export const vThreadKind = literals(THREAD_KINDS);
export const vMessageEvent = literals(MESSAGE_EVENTS);
export const vDealKind = v.union(v.literal("rental"), v.literal("sale"));

export const vMissionEvent = v.object({
  type: vMissionEventType,
  userId: v.optional(v.string()),
  at: v.number(),
  comment: v.optional(v.string()),
});

export const vPositionSource = v.union(v.literal("owner"), v.literal("link"));
