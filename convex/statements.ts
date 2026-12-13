import { ConvexError, v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { profilesOf, requireUser } from "./lib/session";
import { PROFILES } from "../src/shared/domain";
import { dealLines, isIsoDay, missionLines, summarize, type ContractLine, type Period } from "../src/shared/statement";

// Bilans (KPI) par utilisateur sur une période : un utilisateur ne voit que ses propres chiffres, l'admin voit
// ceux de tout le monde. Calculs dans src/shared/statement.ts (testés), lectures bornées ici.

const LIMIT = 2000;
const vPeriod = { from: v.optional(v.string()), to: v.optional(v.string()) };

function period(args: { from?: string; to?: string }): Period {
  if ((args.from && !isIsoDay(args.from)) || (args.to && !isIsoDay(args.to))) throw new ConvexError({ code: "invalid_date" });
  return { from: args.from || undefined, to: args.to || undefined };
}

// Contrats d'un utilisateur, comme client (missions qu'il a publiées, demandes faites connecté ou avec son numéro),
// transporteur (missions attribuées) et propriétaire (demandes sur ses annonces).
async function linesOf(ctx: QueryCtx, user: Doc<"users">): Promise<ContractLine[]> {
  const id = user._id;
  const asProducer = await ctx.db.query("missions").withIndex("by_producerId", (q) => q.eq("producerId", id)).take(LIMIT);
  const asTransporter = await ctx.db.query("missions").withIndex("by_transporterId", (q) => q.eq("transporterId", id)).take(LIMIT);
  const asOwner = await ctx.db.query("dealRequests").withIndex("by_ownerId", (q) => q.eq("ownerId", id)).take(LIMIT);
  const linked = await ctx.db.query("dealRequests").withIndex("by_clientUserId", (q) => q.eq("clientUserId", id)).take(LIMIT);
  const byPhone = await ctx.db.query("dealRequests").withIndex("by_clientPhoneKey_and_truckId", (q) => q.eq("clientPhoneKey", user.phoneKey)).take(LIMIT);
  const missions = new Map([...asProducer, ...asTransporter].map((mission) => [mission._id, mission]));
  const asClient = new Set([...linked, ...byPhone].map((deal) => deal._id));
  const deals = new Map([...asOwner, ...linked, ...byPhone].map((deal) => [deal._id, deal]));
  const lines = [
    ...[...missions.values()].flatMap((mission) => missionLines(mission)),
    ...[...deals.values()].flatMap((deal) => dealLines(deal, asClient.has(deal._id) ? id : null)),
  ];
  return lines.filter((line) => line.userId === id);
}

const who = (user: Doc<"users">) => ({
  _id: user._id, displayName: user.displayName, companyName: user.companyName ?? null, phone: user.phone, profiles: profilesOf(user),
});

// « Mon bilan » : les chiffres du compte connecté, tous profils confondus.
export const mine = query({
  args: { token: v.string(), ...vPeriod },
  handler: async (ctx, { token, ...args }) => {
    const user = await requireUser(ctx, token, [...PROFILES]);
    return { user: who(user), ...summarize(await linesOf(ctx, user), period(args)) };
  },
});

// Admin : le bilan de n'importe quel utilisateur.
export const forUser = query({
  args: { token: v.string(), userId: v.id("users"), ...vPeriod },
  handler: async (ctx, { token, userId, ...args }) => {
    await requireUser(ctx, token, ["admin"]);
    const user = await ctx.db.get("users", userId);
    if (!user || user.role === "admin") throw new ConvexError({ code: "not_found" });
    return { user: who(user), ...summarize(await linesOf(ctx, user), period(args)) };
  },
});

// Admin : récapitulatif de tous les utilisateurs qui ont eu un contrat sur la période (une lecture de toutes les
// missions et demandes, regroupées par utilisateur), avec les totaux de la plateforme.
export const adminSummary = query({
  args: { token: v.string(), ...vPeriod },
  handler: async (ctx, { token, ...args }) => {
    await requireUser(ctx, token, ["admin"]);
    const range = period(args);
    const users = (await ctx.db.query("users").take(LIMIT)).filter((user) => user.role !== "admin");
    const byPhone = new Map(users.map((user) => [user.phoneKey, user._id as string]));
    const missions = await ctx.db.query("missions").order("desc").take(LIMIT * 2);
    const deals = await ctx.db.query("dealRequests").order("desc").take(LIMIT * 2);
    const lines = [
      ...missions.flatMap((mission) => missionLines(mission)),
      ...deals.flatMap((deal) => dealLines(deal, deal.clientUserId ?? byPhone.get(deal.clientPhoneKey) ?? null)),
    ];
    const grouped = new Map<string, ContractLine[]>();
    for (const line of lines) grouped.set(line.userId, [...(grouped.get(line.userId) ?? []), line]);
    const rows = users.flatMap((user) => {
      const statement = summarize(grouped.get(user._id) ?? [], range);
      if (!statement.lines.length) return [];
      const done = statement.client.count + statement.transporter.count + statement.owner.count;
      return [{
        ...who(user),
        contracts: done,
        ongoing: statement.ongoing.count,
        spent: statement.client.spent,
        gross: statement.transporter.gross + statement.owner.gross,
        commission: statement.transporter.commission + statement.owner.commission,
        received: statement.received,
        balance: statement.balance,
        missing: statement.missing,
      }];
    });
    const totals = rows.reduce((sum, row) => ({
      contracts: sum.contracts + row.contracts, spent: sum.spent + row.spent, commission: sum.commission + row.commission, received: sum.received + row.received,
    }), { contracts: 0, spent: 0, commission: 0, received: 0 });
    return { rows, totals, users: users.length };
  },
});

