import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { getSessionUser } from "./lib/session";

// Photos des annonces (audit H4). Avant : n'importe quel fichier (HTML, SVG avec script, 8 Mo…) était accepté et servi
// par le domaine Convex, et une annonce pouvait référencer (puis supprimer) la photo d'un autre compte.
// Maintenant : 1. l'URL d'envoi est limitée par compte (trucks.generateUploadUrl) ;
//              2. `uploads.register` vérifie que le fichier est une vraie image (signature JPEG / PNG / WebP, 5 Mo max),
//                 sinon il est supprimé, puis l'inscrit au nom de son auteur ;
//              3. une annonce n'accepte que les photos inscrites au nom de son propriétaire (ou déjà à elle) ;
//              4. un cron supprime les photos inscrites mais jamais rattachées à une annonce après 24 h.

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const UNATTACHED_TTL = 24 * 60 * 60 * 1000;

// Signature réelle du fichier (le type annoncé par le navigateur ne prouve rien).
export function imageKind(bytes: Uint8Array): "jpeg" | "png" | "webp" | null {
  const at = (index: number) => bytes[index];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => at(index) === byte)) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export const uploader = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await getSessionUser(ctx, token);
    return user && (user.profiles ?? [user.role]).some((profile) => profile === "transporter" || profile === "owner") ? user._id : null;
  },
});

export const record = internalMutation({
  args: { storageId: v.id("_storage"), userId: v.id("users") },
  handler: async (ctx, { storageId, userId }) => {
    const existing = await ctx.db.query("uploads").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).unique();
    if (existing) {
      if (existing.userId !== userId) throw new ConvexError({ code: "forbidden" });
      return null;
    }
    await ctx.db.insert("uploads", { storageId, userId });
    return null;
  },
});

export const register = action({
  args: { token: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, { token, storageId }): Promise<Id<"_storage">> => {
    const userId = await ctx.runQuery(internal.uploads.uploader, { token });
    if (!userId) throw new ConvexError({ code: "forbidden" });
    const blob = await ctx.storage.get(storageId);
    if (!blob) throw new ConvexError({ code: "not_found" });
    const kind = blob.size <= MAX_PHOTO_BYTES ? imageKind(new Uint8Array(await blob.slice(0, 16).arrayBuffer())) : null;
    if (!kind) {
      await ctx.storage.delete(storageId);
      throw new ConvexError({ code: "invalid_file" });
    }
    await ctx.runMutation(internal.uploads.record, { storageId, userId });
    return storageId;
  },
});

// Photos acceptées pour une annonce : déjà à cette annonce, ou inscrites au nom de son propriétaire et libres.
export async function claimPhotos(ctx: MutationCtx, ownerId: Id<"users">, photoIds: Id<"_storage">[], current: Doc<"trucks"> | null) {
  for (const photoId of photoIds) {
    if (current?.photoIds.includes(photoId)) continue;
    const upload = await ctx.db.query("uploads").withIndex("by_storageId", (q) => q.eq("storageId", photoId)).unique();
    if (!upload || upload.userId !== ownerId || (upload.truckId && upload.truckId !== current?._id)) throw new ConvexError({ code: "invalid_photo" });
  }
}

export async function attachPhotos(ctx: MutationCtx, truckId: Id<"trucks">, photoIds: Id<"_storage">[]) {
  for (const photoId of photoIds) {
    const upload = await ctx.db.query("uploads").withIndex("by_storageId", (q) => q.eq("storageId", photoId)).unique();
    if (upload && upload.truckId !== truckId) await ctx.db.patch("uploads", upload._id, { truckId });
  }
}

export async function deletePhoto(ctx: MutationCtx, photoId: Id<"_storage">) {
  const upload = await ctx.db.query("uploads").withIndex("by_storageId", (q) => q.eq("storageId", photoId)).unique();
  if (upload) await ctx.db.delete("uploads", upload._id);
  await ctx.storage.delete(photoId);
}

// Cron : photos envoyées puis abandonnées (formulaire jamais publié).
export const purgeUnattached = internalMutation({
  args: {},
  handler: async (ctx) => {
    const limit = Date.now() - UNATTACHED_TTL;
    const stale = await ctx.db.query("uploads").withIndex("by_truckId", (q) => q.eq("truckId", undefined).lt("_creationTime", limit)).take(200);
    for (const upload of stale) {
      await ctx.storage.delete(upload.storageId);
      await ctx.db.delete("uploads", upload._id);
    }
    if (stale.length === 200) await ctx.scheduler.runAfter(0, internal.uploads.purgeUnattached, {});
    return null;
  },
});
