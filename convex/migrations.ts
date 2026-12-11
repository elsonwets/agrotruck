import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { ensureProfiles } from "./lib/profiles";

// Migration douce des comptes vers les profils multiples (à lancer une fois après le déploiement) :
//   npx convex run migrations:backfillProfiles
// producer → Client ; transporter → Transporteur (+ Propriétaire s'il a des annonces de location / vente).
// Sans danger si relancée : un compte qui a déjà ses profils n'est pas modifié.
export const backfillProfiles = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("users").paginate({ numItems: 100, cursor: cursor ?? null });
    let updated = 0;
    for (const user of page.page) {
      if (user.role !== "admin" && !user.profiles?.length) {
        await ensureProfiles(ctx, user);
        updated++;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.backfillProfiles, { cursor: page.continueCursor });
    return { updated, done: page.isDone };
  },
});
