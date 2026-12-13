import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { ensureProfiles } from "./lib/profiles";
import { neutralName } from "./lib/names";
import { looksLikePhone, maskContacts } from "../src/shared/contacts";
import type { Doc } from "./_generated/dataModel";
import { classOfType, listingClass, normalizePhone } from "../src/shared/domain";
import { commissionAmount, isMarketplace } from "../src/shared/marketplace";
import { zoneLabels } from "../src/shared/zones";
import { missionThreadTitle } from "./lib/threads";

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

// Migration douce « camions / engins » (à lancer une fois après le déploiement) :
//   npx convex run migrations:backfillVehicleClass
// Chaque annonce de location / vente sans catégorie reçoit celle déduite de son type (engin pour un tracteur ou
// un autre type d'engin, camion sinon, y compris en cas de doute) ; chaque demande reçoit la catégorie de son
// annonce (ou celle déduite du type copié si l'annonce a disparu). Rien n'est supprimé ni écrasé : une annonce
// ou une demande qui a déjà sa catégorie n'est pas modifiée. Sans danger si relancée.
export const backfillVehicleClass = internalMutation({
  args: { table: v.optional(v.union(v.literal("trucks"), v.literal("dealRequests"))), cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { table = "trucks", cursor }) => {
    let updated = 0;
    let isDone: boolean;
    let continueCursor: string;
    if (table === "trucks") {
      const page = await ctx.db.query("trucks").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const truck of page.page) {
        if (isMarketplace(truck.listingMode) && !truck.vehicleClass) {
          await ctx.db.patch("trucks", truck._id, { vehicleClass: classOfType(truck.category) });
          updated++;
        }
      }
      ({ isDone, continueCursor } = page);
    } else {
      const page = await ctx.db.query("dealRequests").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const deal of page.page) {
        if (deal.truckClass) continue;
        const truck = await ctx.db.get("trucks", deal.truckId);
        await ctx.db.patch("dealRequests", deal._id, { truckClass: truck ? listingClass(truck) : classOfType(deal.truckCategory) });
        updated++;
      }
      ({ isDone, continueCursor } = page);
    }
    // Page suivante, puis les demandes une fois les annonces traitées.
    if (!isDone) await ctx.scheduler.runAfter(0, internal.migrations.backfillVehicleClass, { table, cursor: continueCursor });
    else if (table === "trucks") await ctx.scheduler.runAfter(0, internal.migrations.backfillVehicleClass, { table: "dealRequests", cursor: null });
    return { table, updated, done: isDone };
  },
});

// Commission des missions (à lancer une fois après le déploiement) :
//   npx convex run migrations:backfillMissionCommission
// Chaque mission qui a un prix convenu mais pas encore de commission enregistrée reçoit 10 % de ce prix (la valeur
// qui était calculée jusqu'ici, donc aucun bilan ne change). Une commission déjà enregistrée n'est jamais écrasée.
export const backfillMissionCommission = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("missions").paginate({ numItems: 100, cursor: cursor ?? null });
    let updated = 0;
    for (const mission of page.page) {
      if (mission.commission !== undefined || mission.agreedPrice === undefined) continue;
      const commission = commissionAmount("transport", mission.agreedPrice);
      if (commission === null) continue;
      await ctx.db.patch("missions", mission._id, { commission });
      updated++;
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.backfillMissionCommission, { cursor: page.continueCursor });
    return { updated, done: page.isDone };
  },
});

// Contrôle après le correctif C3 de l'audit (lecture seule, à lancer en prod) :
//   npx convex run migrations:auditDealLinks
// Liste les demandes rattachées à un compte dont le numéro n'est pas celui donné dans la demande. Avant le correctif,
// un compte pouvait prendre le numéro d'un client sans compte et récupérer ses demandes : ces lignes sont à vérifier
// à la main (et `clientUserId` à retirer dans le tableau de bord si le rattachement est abusif).
export const auditDealLinks = internalQuery({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("dealRequests").paginate({ numItems: 200, cursor: cursor ?? null });
    const suspicious = [];
    for (const deal of page.page) {
      if (!deal.clientUserId) continue;
      const user = await ctx.db.get("users", deal.clientUserId);
      if (!user || user.phoneKey !== deal.clientPhoneKey) {
        suspicious.push({ dealId: deal._id, clientName: deal.clientName, clientPhone: deal.clientPhone, userId: deal.clientUserId, userPhone: user?.phone ?? null, userName: user?.displayName ?? null });
      }
    }
    return { suspicious, isDone: page.isDone, continueCursor: page.continueCursor };
  },
});

// Noms égaux à un numéro (audit H1, à lancer une fois en prod) :
//   npx convex run migrations:renamePhoneNames
// Avant le correctif, un compte inscrit sans nom prenait son numéro comme nom, montré dans le catalogue public et aux
// autres utilisateurs. Ces noms deviennent « Membro #4F2A » (dans la langue du compte), l'entreprise égale à un numéro
// est retirée. Le titulaire peut ensuite mettre son vrai nom dans son profil. Sans danger si relancée.
export const renamePhoneNames = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("users").paginate({ numItems: 100, cursor: cursor ?? null });
    let updated = 0;
    for (const user of page.page) {
      const patch: { displayName?: string; companyName?: undefined } = {};
      if (looksLikePhone(user.displayName)) patch.displayName = neutralName(user);
      if (looksLikePhone(user.companyName)) patch.companyName = undefined;
      if (Object.keys(patch).length) {
        await ctx.db.patch("users", user._id, { ...patch, updatedAt: Date.now() });
        updated++;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.renamePhoneNames, { cursor: page.continueCursor });
    return { updated, done: page.isDone };
  },
});

// Coordonnées dans les textes déjà publiés (audit M7, à lancer une fois en prod) :
//   npx convex run migrations:maskExistingTexts
// Masque numéros, liens et e-mails dans les annonces, missions, offres puis messages existants (les nouveaux textes
// sont masqués à l'enregistrement). Le texte d'origine d'un message est gardé pour l'admin. Sans danger si relancée.
const TEXT_TABLES = ["trucks", "missions", "offers", "messages"] as const;
const masked = (value: string | undefined) => (value === undefined ? undefined : maskContacts(value).text);

export const maskExistingTexts = internalMutation({
  args: { table: v.optional(v.union(...TEXT_TABLES.map((table) => v.literal(table)))), cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { table = "trucks", cursor }) => {
    let updated = 0;
    const changed = (before: Record<string, unknown>, after: Record<string, unknown>) => Object.keys(after).some((key) => before[key] !== after[key]);
    const page = await ctx.db.query(table).paginate({ numItems: 100, cursor: cursor ?? null });
    for (const doc of page.page) {
      if (table === "trucks") {
        const truck = doc as Doc<"trucks">;
        const next = {
          name: masked(truck.name)!, description: masked(truck.description)!, location: masked(truck.location)!, brand: masked(truck.brand),
          model: masked(truck.model), conditionNotes: masked(truck.conditionNotes), goods: truck.goods.map((good) => masked(good)!),
        };
        if (changed(truck, next) || next.goods.join() !== truck.goods.join()) { await ctx.db.patch("trucks", truck._id, next); updated++; }
      } else if (table === "missions") {
        const mission = doc as Doc<"missions">;
        const next = { pickupLocation: masked(mission.pickupLocation)!, dropoffLocation: masked(mission.dropoffLocation)!, comment: masked(mission.comment)! };
        if (changed(mission, next)) { await ctx.db.patch("missions", mission._id, next); updated++; }
      } else if (table === "offers") {
        const offer = doc as Doc<"offers">;
        const next = { message: masked(offer.message)! };
        if (changed(offer, next)) { await ctx.db.patch("offers", offer._id, next); updated++; }
      } else {
        const message = doc as Doc<"messages">;
        if (message.author === "admin" || message.author === "system" || message.original) continue;
        const result = maskContacts(message.body);
        if (result.masked) { await ctx.db.patch("messages", message._id, { body: result.text, original: message.body }); updated++; }
      }
    }
    const next = TEXT_TABLES[TEXT_TABLES.indexOf(table) + 1];
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.maskExistingTexts, { table, cursor: page.continueCursor });
    else if (next) await ctx.scheduler.runAfter(0, internal.migrations.maskExistingTexts, { table: next, cursor: null });
    return { table, updated, done: page.isDone };
  },
});

// Numéros normalisés (audit B1, à lancer une fois après le déploiement) :
//   npx convex run migrations:normalizePhoneKeys
// Recalcule la clé des comptes (« 00245… », « +245… », numéro local à 9 chiffres → « 245… ») puis celle des
// demandes de location / achat. Deux comptes qui tombent sur la même clé ne sont JAMAIS fusionnés : le second garde
// son ancienne clé et il est listé (journal Convex) ; migrations:findPhoneDuplicates donne la liste à examiner.
export const normalizePhoneKeys = internalMutation({
  args: { table: v.optional(v.union(v.literal("users"), v.literal("dealRequests"))), cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { table = "users", cursor }) => {
    let updated = 0;
    const duplicates: { userId: string; phone: string; key: string }[] = [];
    let page;
    if (table === "users") {
      page = await ctx.db.query("users").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const user of page.page) {
        const key = normalizePhone(user.phone);
        if (key === user.phoneKey) continue;
        const other = await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", key)).first();
        if (other && other._id !== user._id) {
          duplicates.push({ userId: user._id, phone: user.phone, key });
          console.warn(`normalizePhoneKeys : doublon possible ${user._id} (${key}) avec ${other._id}`);
          continue;
        }
        await ctx.db.patch("users", user._id, { phoneKey: key });
        updated++;
      }
    } else {
      page = await ctx.db.query("dealRequests").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const deal of page.page) {
        const key = normalizePhone(deal.clientPhone);
        if (key === deal.clientPhoneKey) continue;
        await ctx.db.patch("dealRequests", deal._id, { clientPhoneKey: key });
        updated++;
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.normalizePhoneKeys, { table, cursor: page.continueCursor });
    else if (table === "users") await ctx.scheduler.runAfter(0, internal.migrations.normalizePhoneKeys, { table: "dealRequests", cursor: null });
    return { table, updated, duplicates, done: page.isDone };
  },
});

// Lecture seule : comptes dont les numéros désignent le même téléphone (ex. « 00245 955… » et « +245 955… »).
// À examiner à la main (garder un compte, changer le numéro de l'autre par users.adminSetPhone).
export const findPhoneDuplicates = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(5000);
    const groups = new Map<string, { userId: string; phone: string; displayName: string; createdAt: number }[]>();
    for (const user of users) {
      const key = normalizePhone(user.phone);
      groups.set(key, [...(groups.get(key) ?? []), { userId: user._id, phone: user.phone, displayName: user.displayName, createdAt: user._creationTime }]);
    }
    return [...groups.entries()].filter(([, accounts]) => accounts.length > 1).map(([key, accounts]) => ({ key, accounts }));
  },
});

// Lieux des missions (audit M4, à lancer une fois après le déploiement) :
//   npx convex run migrations:backfillMissionTowns
// Les missions publiées avant le champ « ville » reçoivent comme ville publique le nom de leur région (le lieu libre
// pouvait contenir une adresse ou des coordonnées GPS : il n'est jamais recopié). Puis les fils de messages des offres
// et des missions reçoivent un titre fait des seules villes. Le lieu précis reste inchangé (client, admin, transporteur
// retenu). Sans danger si relancée.
export const backfillMissionTowns = internalMutation({
  args: { table: v.optional(v.union(v.literal("missions"), v.literal("threads"))), cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { table = "missions", cursor }) => {
    let updated = 0;
    let page;
    if (table === "missions") {
      page = await ctx.db.query("missions").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const mission of page.page) {
        if (mission.pickupTown !== undefined && mission.dropoffTown !== undefined) continue;
        await ctx.db.patch("missions", mission._id, {
          pickupTown: mission.pickupTown ?? zoneLabels[mission.pickupZone],
          dropoffTown: mission.dropoffTown ?? zoneLabels[mission.dropoffZone],
        });
        updated++;
      }
    } else {
      page = await ctx.db.query("threads").paginate({ numItems: 100, cursor: cursor ?? null });
      for (const thread of page.page) {
        if ((thread.kind !== "offer" && thread.kind !== "mission") || !thread.missionId) continue;
        const mission = await ctx.db.get("missions", thread.missionId);
        if (!mission) continue;
        const title = missionThreadTitle(mission);
        if (thread.title !== title) { await ctx.db.patch("threads", thread._id, { title }); updated++; }
      }
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.migrations.backfillMissionTowns, { table, cursor: page.continueCursor });
    else if (table === "missions") await ctx.scheduler.runAfter(0, internal.migrations.backfillMissionTowns, { table: "threads", cursor: null });
    return { table, updated, done: page.isDone };
  },
});
