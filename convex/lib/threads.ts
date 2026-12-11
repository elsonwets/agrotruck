import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Profile } from "../../src/shared/domain";
import type { MessageEvent, ThreadKind } from "../../src/shared/messages";
import { hasProfile } from "./session";
import { ensureProfiles } from "./profiles";

// Aides de la messagerie : création des fils, droits d'accès, envoi et non-lus.

export type Viewer = { user: Doc<"users"> | null; guestDeal: Doc<"dealRequests"> | null };
export type Access = { read: boolean; write: boolean; as: "member" | "admin" | "guest"; space?: Profile };
const NONE: Access = { read: false, write: false, as: "member" };

// Droits recalculés à partir de l'objet rattaché : seuls les participants (et l'admin) lisent un fil.
export async function accessTo(ctx: QueryCtx, thread: Pick<Doc<"threads">, "kind" | "dealId" | "offerId" | "missionId">, viewer: Viewer): Promise<Access> {
  const { user, guestDeal } = viewer;
  const isAdmin = user?.role === "admin";
  if (thread.kind === "deal_client" || thread.kind === "deal_owner") {
    if (isAdmin) return { read: true, write: true, as: "admin" };
    const deal = thread.dealId ? await ctx.db.get("dealRequests", thread.dealId) : null;
    if (!deal) return NONE;
    if (thread.kind === "deal_client") {
      if (guestDeal && guestDeal._id === deal._id) return { read: true, write: true, as: "guest" };
      if (user && deal.clientUserId === user._id) return { read: true, write: true, as: "member", space: "producer" };
      return NONE;
    }
    return user && deal.ownerId === user._id && hasProfile(user, "owner") ? { read: true, write: true, as: "member", space: "owner" } : NONE;
  }
  // Transport : client et transporteur concernés ; l'admin peut lire en cas de litige.
  const offer = thread.offerId ? await ctx.db.get("offers", thread.offerId) : null;
  const missionId = thread.missionId ?? offer?.missionId;
  const mission = missionId ? await ctx.db.get("missions", missionId) : null;
  if (!mission || !user) return NONE;
  if (isAdmin) return { read: true, write: false, as: "admin" };
  const transporterId = thread.kind === "offer" ? offer?.transporterId : mission.transporterId;
  if (mission.producerId === user._id) return { read: true, write: true, as: "member", space: "producer" };
  if (transporterId === user._id) return { read: true, write: true, as: "member", space: "transporter" };
  return NONE;
}

export async function findThread(ctx: QueryCtx, kind: ThreadKind, ids: { dealId?: Id<"dealRequests">; offerId?: Id<"offers">; missionId?: Id<"missions"> }) {
  if (kind === "offer") return ctx.db.query("threads").withIndex("by_offerId", (q) => q.eq("offerId", ids.offerId)).first();
  if (kind === "mission") return ctx.db.query("threads").withIndex("by_missionId_and_kind", (q) => q.eq("missionId", ids.missionId).eq("kind", "mission")).first();
  return ctx.db.query("threads").withIndex("by_dealId_and_kind", (q) => q.eq("dealId", ids.dealId).eq("kind", kind)).first();
}

export async function addMember(ctx: MutationCtx, thread: Doc<"threads">, userId: Id<"users">, space: Profile, unread = 0) {
  const members = await ctx.db.query("threadMembers").withIndex("by_threadId", (q) => q.eq("threadId", thread._id)).take(10);
  if (members.some((member) => member.userId === userId)) return;
  await ctx.db.insert("threadMembers", { threadId: thread._id, userId, space, unread, lastMessageAt: thread.lastMessageAt });
}

async function createThread(ctx: MutationCtx, fields: Omit<Doc<"threads">, "_id" | "_creationTime" | "lastMessageAt" | "lastPreview" | "adminUnread">, members: [Id<"users">, Profile][]) {
  const id = await ctx.db.insert("threads", { ...fields, lastMessageAt: Date.now(), lastPreview: "", adminUnread: 0 });
  const thread = (await ctx.db.get("threads", id))!;
  for (const [userId, space] of members) await addMember(ctx, thread, userId, space);
  return thread;
}

// Les deux fils d'une demande de location / vente : client ↔ AgroTrucks et propriétaire ↔ AgroTrucks.
export async function dealThreads(ctx: MutationCtx, deal: Doc<"dealRequests">) {
  const client = (await findThread(ctx, "deal_client", { dealId: deal._id }))
    ?? await createThread(ctx, { kind: "deal_client", dealId: deal._id, title: deal.truckName, guestUnread: 0 }, deal.clientUserId ? [[deal.clientUserId, "producer"]] : []);
  const owner = (await findThread(ctx, "deal_owner", { dealId: deal._id }))
    ?? await createThread(ctx, { kind: "deal_owner", dealId: deal._id, title: deal.truckName }, [[deal.ownerId, "owner"]]);
  return { client, owner };
}

// Fil d'une offre ou d'une mission de transport, créé au premier message.
export async function transportThread(ctx: MutationCtx, kind: "offer" | "mission", mission: Doc<"missions">, offer: Doc<"offers"> | null) {
  const existing = await findThread(ctx, kind, { offerId: offer?._id, missionId: mission._id });
  if (existing) return existing;
  const transporterId = kind === "offer" ? offer!.transporterId : mission.transporterId;
  const title = `${mission.pickupLocation} → ${mission.dropoffLocation}`;
  const members: [Id<"users">, Profile][] = [[mission.producerId, "producer"]];
  if (transporterId) members.push([transporterId, "transporter"]);
  return createThread(ctx, kind === "offer" ? { kind, offerId: offer!._id, missionId: mission._id, title } : { kind, missionId: mission._id, title }, members);
}

// Ajoute un message et met à jour les non-lus de tous les autres participants.
export async function post(ctx: MutationCtx, thread: Doc<"threads">, message: {
  author: Doc<"messages">["author"]; userId?: Id<"users">; body: string; event?: MessageEvent; clientId?: string;
}) {
  const now = Date.now();
  const id = await ctx.db.insert("messages", { threadId: thread._id, ...message });
  const preview = message.event ? `• ${message.event}` : message.body.slice(0, 120);
  const members = await ctx.db.query("threadMembers").withIndex("by_threadId", (q) => q.eq("threadId", thread._id)).take(10);
  for (const member of members) {
    const mine = message.author === "member" && member.userId === message.userId;
    await ctx.db.patch("threadMembers", member._id, { unread: mine ? member.unread : member.unread + 1, lastMessageAt: now });
  }
  const isDeal = thread.kind !== "offer" && thread.kind !== "mission";
  await ctx.db.patch("threads", thread._id, {
    lastMessageAt: now,
    lastPreview: preview,
    adminUnread: isDeal && message.author !== "admin" ? thread.adminUnread + 1 : thread.adminUnread,
    ...(thread.kind === "deal_client" && message.author !== "guest" ? { guestUnread: (thread.guestUnread ?? 0) + 1 } : {}),
  });
  return id;
}

// Événement (proposition de prix, réponse, statut) dans les fils d'une demande ; `data` est rendu dans la langue
// de chaque lecteur. Le fil du propriétaire ne reçoit jamais de coordonnées du client.
export async function dealEvent(ctx: MutationCtx, deal: Doc<"dealRequests">, event: MessageEvent, data: Record<string, unknown>, sides: ("client" | "owner")[] = ["client", "owner"]) {
  const threads = await dealThreads(ctx, deal);
  for (const side of sides) await post(ctx, threads[side], { author: "system", body: JSON.stringify(data), event });
}

// Compte créé ou connecté avec le numéro d'une demande faite sans compte : la demande et son fil sont rattachés à
// son espace Client.
export async function attachGuestDeals(ctx: MutationCtx, user: Doc<"users">) {
  if (user.role === "admin") return 0;
  const deals = await ctx.db.query("dealRequests").withIndex("by_clientPhoneKey_and_truckId", (q) => q.eq("clientPhoneKey", user.phoneKey)).take(100);
  let attached = 0;
  for (const deal of deals) {
    if (deal.clientUserId || deal.ownerId === user._id) continue;
    await ctx.db.patch("dealRequests", deal._id, { clientUserId: user._id });
    const thread = await findThread(ctx, "deal_client", { dealId: deal._id });
    // Les messages d'AgroTrucks non lus par le lien de suivi restent non lus dans son espace.
    if (thread) await addMember(ctx, thread, user._id, "producer", thread.guestUnread ?? 0);
    attached++;
  }
  if (attached && !hasProfile(user, "producer")) {
    const fresh = (await ctx.db.get("users", user._id))!;
    await ctx.db.patch("users", user._id, { profiles: [...(await ensureProfiles(ctx, fresh)), "producer"] });
  }
  return attached;
}
