import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Profile, Role } from "../../src/shared/domain";
import { sha256 } from "./security";

// Les sessions sont des jetons aléatoires transmis en argument (motif « session token » de Convex) ;
// on ne stocke que leur empreinte. Les sessions expirées sont supprimées par un cron (pas d'horloge dans les requêtes).

export const SESSION_DAYS = 30;
export const ADMIN_SESSION_HOURS = 12; // compte le plus sensible : session courte (audit H3)

// Révoque toutes les sessions d'un compte, sauf éventuellement celle de l'appareil en cours.
export async function revokeSessions(ctx: MutationCtx, userId: Doc<"users">["_id"], keepTokenHash?: string) {
  const sessions = await ctx.db.query("sessions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(200);
  for (const session of sessions) if (session.tokenHash !== keepTokenHash) await ctx.db.delete("sessions", session._id);
}

// Les mutations (où l'horloge est permise) refusent une session expirée ; les requêtes s'appuient sur le cron, qui
// supprime les sessions expirées toutes les 15 minutes (pas d'horloge dans les requêtes, règle Convex).
const isMutation = (ctx: QueryCtx | MutationCtx): ctx is MutationCtx => "insert" in ctx.db;

export async function getSessionUser(ctx: QueryCtx | MutationCtx, token: string | undefined): Promise<Doc<"users"> | null> {
  if (!token) return null;
  const tokenHash = await sha256(token);
  const session = await ctx.db.query("sessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash)).unique();
  if (!session) return null;
  if (isMutation(ctx) && session.expiresAt <= Date.now()) return null;
  const user = await ctx.db.get("users", session.userId);
  return user && !user.disabled ? user : null;
}

// Profils d'activité du compte (aucun pour l'admin). Ancien compte sans `profiles` : son rôle d'inscription.
export function profilesOf(user: Pick<Doc<"users">, "role" | "profiles">): Profile[] {
  if (user.role === "admin") return [];
  return user.profiles?.length ? user.profiles : [user.role];
}

export const hasProfile = (user: Pick<Doc<"users">, "role" | "profiles">, profile: Profile) => profilesOf(user).includes(profile);

// Accès réservé : « admin » vise le compte admin, les autres valeurs un profil d'activité du compte.
export function allowed(user: Pick<Doc<"users">, "role" | "profiles">, roles: Role[]): boolean {
  return roles.some((role) => (role === "admin" ? user.role === "admin" : hasProfile(user, role)));
}

export async function requireUser(ctx: QueryCtx | MutationCtx, token: string, roles?: Role[]): Promise<Doc<"users">> {
  const user = await getSessionUser(ctx, token);
  if (!user) throw new ConvexError({ code: "unauthenticated" });
  if (roles && !allowed(user, roles)) throw new ConvexError({ code: "forbidden" });
  return user;
}

export function publicUser(user: Doc<"users">) {
  return {
    _id: user._id,
    phone: user.phone,
    role: user.role,
    profiles: profilesOf(user),
    displayName: user.displayName,
    companyName: user.companyName,
    disabled: user.disabled ?? false,
    lang: user.lang,
    vehicleCategories: user.vehicleCategories ?? [],
    capacityTons: user.capacityTons,
    workZones: user.workZones ?? [],
    mainZone: user.mainZone,
    mainLocation: user.mainLocation,
    ownerZones: user.ownerZones ?? [],
    createdAt: user._creationTime,
  };
}
