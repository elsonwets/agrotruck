import { ConvexError, v } from "convex/values";
import { internalMutation } from "./_generated/server";

// Données de démonstration (scripts/seed-statements.mjs) : antidate des contrats pour remplir les bilans sur
// plusieurs mois. Fonction interne (clé d'administration du déploiement), refusée hors d'une base locale.
export const backdate = internalMutation({
  args: {
    missions: v.array(v.object({ id: v.id("missions"), at: v.number() })),
    deals: v.array(v.object({ id: v.id("dealRequests"), at: v.number() })),
  },
  handler: async (ctx, { missions, deals }) => {
    const url = process.env.CONVEX_CLOUD_URL ?? "";
    if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) throw new ConvexError({ code: "forbidden" });
    // Toutes les dates d'un contrat sont décalées ensemble : la dernière (livraison, conclusion) tombe sur `at`.
    for (const { id, at } of missions) {
      const mission = await ctx.db.get("missions", id);
      if (!mission?.events.length) continue;
      const shift = at - Math.max(...mission.events.map((event) => event.at));
      await ctx.db.patch("missions", id, { events: mission.events.map((event) => ({ ...event, at: event.at + shift })), updatedAt: at });
    }
    for (const { id, at } of deals) {
      const deal = await ctx.db.get("dealRequests", id);
      if (!deal?.history.length) continue;
      const shift = at - Math.max(...deal.history.map((step) => step.at));
      await ctx.db.patch("dealRequests", id, { history: deal.history.map((step) => ({ ...step, at: step.at + shift })), updatedAt: at });
    }
    return { missions: missions.length, deals: deals.length };
  },
});
