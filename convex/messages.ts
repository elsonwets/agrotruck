import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { cleanMessage } from "../src/shared/messages";
import { maskContacts } from "../src/shared/contacts";
import { isLocked, recordAttempt, type AttemptLimit } from "./lib/attempts";
import { sha256 } from "./lib/security";
import { getSessionUser, requireUser } from "./lib/session";
import { safeName } from "./lib/names";
import { accessTo, dealThreads, findThread, post, transportThread, type Viewer } from "./lib/threads";
import { vProfile } from "./lib/validators";

// Messagerie interne (texte seulement). Droits vérifiés ici à chaque appel ; le texte est affiché tel quel par
// React (échappé), jamais comme HTML.

export const MESSAGE_LIMIT: AttemptLimit = { max: 30, windowMinutes: 10, lockMinutes: 10 }; // anti-spam par auteur

const vTarget = v.union(
  v.object({ dealId: v.id("dealRequests"), side: v.union(v.literal("client"), v.literal("owner")) }),
  v.object({ offerId: v.id("offers") }),
  v.object({ missionId: v.id("missions") }),
);
type Target = typeof vTarget.type;

// Client sans compte : son lien de suivi (jeton secret, haché, avec expiration).
export async function guestDeal(ctx: QueryCtx, guestToken: string | undefined): Promise<Doc<"dealRequests"> | null> {
  if (!guestToken) return null;
  const hash = await sha256(guestToken);
  const deal = await ctx.db.query("dealRequests").withIndex("by_guestTokenHash", (q) => q.eq("guestTokenHash", hash)).unique();
  return deal && (deal.guestExpiresAt ?? 0) > Date.now() ? deal : null;
}

async function viewerOf(ctx: QueryCtx, token?: string, guestToken?: string): Promise<Viewer> {
  return { user: await getSessionUser(ctx, token), guestDeal: await guestDeal(ctx, guestToken) };
}

// Le fil visé, ou ce qu'il faut pour le créer (et un contrôle d'accès « à blanc » s'il n'existe pas encore).
async function locate(ctx: QueryCtx, target: Target) {
  if ("dealId" in target) {
    const kind = target.side === "client" ? "deal_client" as const : "deal_owner" as const;
    return { kind, ids: { dealId: target.dealId }, thread: await findThread(ctx, kind, { dealId: target.dealId }) };
  }
  if ("offerId" in target) {
    const offer = await ctx.db.get("offers", target.offerId);
    return { kind: "offer" as const, ids: { offerId: target.offerId, missionId: offer?.missionId }, thread: await findThread(ctx, "offer", { offerId: target.offerId }) };
  }
  return { kind: "mission" as const, ids: { missionId: target.missionId }, thread: await findThread(ctx, "mission", { missionId: target.missionId }) };
}

async function present(ctx: QueryCtx, thread: Doc<"threads">, isAdmin: boolean) {
  const messages = await ctx.db.query("messages").withIndex("by_threadId", (q) => q.eq("threadId", thread._id)).order("desc").take(200);
  return Promise.all(messages.reverse().map(async (message) => {
    const author = message.userId ? await ctx.db.get("users", message.userId) : null;
    return {
      _id: message._id,
      at: message._creationTime,
      author: message.author,
      mine: false,
      userId: message.author === "member" ? message.userId ?? null : null, // jamais l'identifiant d'un membre de l'équipe (audit B4)
      name: message.author === "member" && author ? safeName(author) : null,
      body: message.body,
      event: message.event ?? null,
      clientId: message.clientId ?? null,
      masked: Boolean(message.original),
      original: isAdmin ? message.original ?? null : null,
    };
  }));
}

// Conversation pour un objet (demande, offre, mission) : messages, droit d'écrire. Vide si pas encore créée.
export const byTarget = query({
  args: { token: v.optional(v.string()), guestToken: v.optional(v.string()), target: vTarget },
  handler: async (ctx, { token, guestToken, target }) => {
    const viewer = await viewerOf(ctx, token, guestToken);
    const { kind, ids, thread } = await locate(ctx, target);
    const access = await accessTo(ctx, thread ?? { kind, ...ids }, viewer);
    if (!access.read) return null;
    const messages = thread ? await present(ctx, thread, access.as === "admin") : [];
    return {
      threadId: thread?._id ?? null, kind, title: thread?.title ?? null, canWrite: access.write, as: access.as,
      messages: messages.map((message) => ({ ...message, mine: isMine(message, access.as, viewer) })),
    };
  },
});

export const byId = query({
  args: { token: v.optional(v.string()), guestToken: v.optional(v.string()), threadId: v.id("threads") },
  handler: async (ctx, { token, guestToken, threadId }) => {
    const viewer = await viewerOf(ctx, token, guestToken);
    const thread = await ctx.db.get("threads", threadId);
    if (!thread) return null;
    const access = await accessTo(ctx, thread, viewer);
    if (!access.read) return null;
    const deal = thread.dealId ? await ctx.db.get("dealRequests", thread.dealId) : null;
    const messages = await present(ctx, thread, access.as === "admin");
    return {
      threadId: thread._id, kind: thread.kind, title: thread.title, canWrite: access.write, as: access.as,
      target: thread.dealId ? { dealId: thread.dealId, side: thread.kind === "deal_client" ? "client" as const : "owner" as const }
        : thread.offerId ? { offerId: thread.offerId } : { missionId: thread.missionId! },
      dealStatus: deal?.status ?? null,
      missionId: thread.missionId ?? null,
      messages: messages.map((message) => ({ ...message, mine: isMine(message, access.as, viewer) })),
    };
  },
});

function isMine(message: { author: string; userId: unknown }, as: "member" | "admin" | "guest", viewer: Viewer) {
  if (as === "guest") return message.author === "guest";
  if (as === "admin") return message.author === "admin";
  return message.author === "member" && message.userId === viewer.user?._id;
}

export const send = mutation({
  args: {
    token: v.optional(v.string()),
    guestToken: v.optional(v.string()),
    target: vTarget,
    body: v.string(),
    clientId: v.optional(v.string()), // rejouer un message envoyé hors ligne ne le double pas
  },
  handler: async (ctx, { token, guestToken, target, body, clientId }) => {
    const viewer = await viewerOf(ctx, token, guestToken);
    const located = await locate(ctx, target);
    const access = await accessTo(ctx, located.thread ?? { kind: located.kind, ...located.ids }, viewer);
    if (!access.write) throw new ConvexError({ code: viewer.user || viewer.guestDeal ? "forbidden" : "unauthenticated" });
    const cleaned = cleanMessage(body);
    if (!cleaned) throw new ConvexError({ code: "empty_message" });
    // Numéros, liens et e-mails masqués (sauf pour l'équipe AgroTrucks) : les échanges restent sur le site, où la
    // commission est garantie (audit M7). Le texte d'origine n'est montré qu'à l'admin.
    const masked = access.as === "admin" ? { text: cleaned, masked: false } : maskContacts(cleaned);
    const text = masked.text;

    if (located.thread && clientId) {
      const duplicate = await ctx.db.query("messages").withIndex("by_threadId_and_clientId", (q) => q.eq("threadId", located.thread!._id).eq("clientId", clientId)).first();
      if (duplicate) return duplicate._id;
    }
    const now = Date.now();
    const key = `msg:${viewer.user?._id ?? viewer.guestDeal?._id}`;
    if (access.as !== "admin") {
      if (await isLocked(ctx, key, now)) throw new ConvexError({ code: "rate_limited" });
      await recordAttempt(ctx, key, MESSAGE_LIMIT, now);
    }

    let thread = located.thread;
    if (!thread) {
      if ("dealId" in target) {
        const deal = await ctx.db.get("dealRequests", target.dealId);
        if (!deal) throw new ConvexError({ code: "not_found" });
        thread = (await dealThreads(ctx, deal))[target.side];
      } else if ("offerId" in target) {
        const offer = await ctx.db.get("offers", target.offerId);
        const mission = offer ? await ctx.db.get("missions", offer.missionId) : null;
        if (!offer || !mission) throw new ConvexError({ code: "not_found" });
        thread = await transportThread(ctx, "offer", mission, offer);
      } else {
        const mission = await ctx.db.get("missions", target.missionId);
        if (!mission?.transporterId) throw new ConvexError({ code: "not_found" });
        thread = await transportThread(ctx, "mission", mission, null);
      }
    }
    return post(ctx, thread, {
      author: access.as, userId: access.as === "guest" ? undefined : viewer.user?._id, body: text, clientId,
      ...(masked.masked ? { original: cleaned } : {}),
    });
  },
});

export const markRead = mutation({
  args: { token: v.optional(v.string()), guestToken: v.optional(v.string()), threadId: v.id("threads") },
  handler: async (ctx, { token, guestToken, threadId }) => {
    const viewer = await viewerOf(ctx, token, guestToken);
    const thread = await ctx.db.get("threads", threadId);
    if (!thread) return null;
    const access = await accessTo(ctx, thread, viewer);
    if (!access.read) return null;
    if (access.as === "admin") {
      if (thread.adminUnread && access.write) await ctx.db.patch("threads", threadId, { adminUnread: 0 });
    } else if (access.as === "guest") {
      if (thread.guestUnread) await ctx.db.patch("threads", threadId, { guestUnread: 0 });
    } else {
      const members = await ctx.db.query("threadMembers").withIndex("by_threadId", (q) => q.eq("threadId", threadId)).take(10);
      const mine = members.find((member) => member.userId === viewer.user?._id);
      if (mine?.unread) await ctx.db.patch("threadMembers", mine._id, { unread: 0 });
    }
    return null;
  },
});

// Conversations d'un espace (Client, Transporteur, Propriétaire), ou toutes pour l'admin.
export const inbox = query({
  args: { token: v.string(), space: v.union(vProfile, v.literal("admin")) },
  handler: async (ctx, { token, space }) => {
    const user = await requireUser(ctx, token, [space]);
    if (space === "admin") {
      const threads = await ctx.db.query("threads").withIndex("by_lastMessageAt").order("desc").take(200);
      return threads.filter((thread) => thread.lastPreview).map((thread) => ({
        threadId: thread._id, kind: thread.kind, title: thread.title, lastMessageAt: thread.lastMessageAt, lastPreview: thread.lastPreview,
        unread: thread.kind === "deal_client" || thread.kind === "deal_owner" ? thread.adminUnread : 0,
      }));
    }
    const members = await ctx.db.query("threadMembers").withIndex("by_userId_and_lastMessageAt", (q) => q.eq("userId", user._id)).order("desc").take(300);
    const rows = [];
    for (const member of members.filter((item) => item.space === space)) {
      const thread = await ctx.db.get("threads", member.threadId);
      if (thread?.lastPreview) rows.push({ threadId: thread._id, kind: thread.kind, title: thread.title, lastMessageAt: thread.lastMessageAt, lastPreview: thread.lastPreview, unread: member.unread });
    }
    return rows;
  },
});

// Compteur de non-lus par espace (badge de la navigation), en temps réel.
export const unread = query({
  args: { token: v.optional(v.string()) },
  handler: async (ctx, { token }) => {
    const user = await getSessionUser(ctx, token);
    const counts = { producer: 0, transporter: 0, owner: 0, admin: 0 };
    if (!user) return counts;
    if (user.role === "admin") {
      const threads = await ctx.db.query("threads").withIndex("by_lastMessageAt").order("desc").take(500);
      counts.admin = threads.reduce((sum, thread) => sum + (thread.kind === "deal_client" || thread.kind === "deal_owner" ? thread.adminUnread : 0), 0);
      return counts;
    }
    const members = await ctx.db.query("threadMembers").withIndex("by_userId_and_lastMessageAt", (q) => q.eq("userId", user._id)).order("desc").take(500);
    for (const member of members) counts[member.space] += member.unread;
    return counts;
  },
});
