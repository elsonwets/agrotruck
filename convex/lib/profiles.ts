import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Profile } from "../../src/shared/domain";

// Profils d'un ancien compte (créé avant les profils multiples) : son rôle d'inscription, plus « Propriétaire »
// s'il a déjà des annonces de location ou de vente. Rien n'est perdu : les annonces restent à leur propriétaire.
export async function legacyProfiles(ctx: QueryCtx, user: Doc<"users">): Promise<Profile[]> {
  if (user.role === "admin") return [];
  const profiles = new Set<Profile>([user.role]);
  if (user.role !== "owner") {
    const trucks = await ctx.db.query("trucks").withIndex("by_ownerId", (q) => q.eq("ownerId", user._id)).take(100);
    if (trucks.some((truck) => truck.listingMode !== "transport")) profiles.add("owner");
  }
  return [...profiles];
}

// Écrit les profils d'un ancien compte (migration douce : à la connexion, et par migrations:backfillProfiles).
export async function ensureProfiles(ctx: MutationCtx, user: Doc<"users">): Promise<Profile[]> {
  if (user.role === "admin") return [];
  if (user.profiles?.length) return user.profiles;
  const profiles = await legacyProfiles(ctx, user);
  await ctx.db.patch("users", user._id, { profiles });
  return profiles;
}
