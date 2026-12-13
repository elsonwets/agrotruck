import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { normalizePhone, type Profile } from "../src/shared/domain";
import { needsPinUpgrade, newPinError } from "../src/shared/pin";
import { looksLikePhone } from "../src/shared/contacts";
import { ensureProfiles } from "./lib/profiles";
import { clearAttempts, isLocked, LOGIN_LIMIT, recordAttempt, SIGNUP_LIMIT } from "./lib/attempts";
import { DUMMY_HASH, hashPassword, needsRehash, newSessionToken, sha256, verifyPassword } from "./lib/security";
import { ADMIN_SESSION_HOURS, getSessionUser, profilesOf, requireUser, revokeSessions, SESSION_DAYS } from "./lib/session";
import { vCategory, vLang, vProfile, vZone } from "./lib/validators";

// Connexion par téléphone + PIN. Les échecs sont renvoyés comme résultats (pas comme erreurs) :
// une erreur annulerait la transaction et la tentative ratée ne serait pas comptée.

type AuthResult =
  // pinUpgrade : PIN accepté mais à remplacer (ancien format ou trivial) ; l'interface propose d'en choisir un nouveau.
  | { ok: true; token: string; role: "admin" | Profile; profiles: Profile[]; displayName: string; pinUpgrade?: boolean }
  | { ok: false; error: "invalid_phone" | "invalid_pin" | "weak_pin" | "invalid_name" | "name_has_phone" | "phone_taken" | "invalid_credentials" | "locked" | "disabled" | "rate_limited" };

const DAY = 24 * 60 * 60 * 1000;
const validPhone = (phone: string) => /^\+?[\d\s-]{7,20}$/.test(phone.trim());

async function openSession(ctx: MutationCtx, userId: Id<"users">, now: number, admin = false): Promise<string> {
  const token = newSessionToken();
  const lifetime = admin ? ADMIN_SESSION_HOURS * 60 * 60 * 1000 : SESSION_DAYS * DAY;
  await ctx.db.insert("sessions", { userId, tokenHash: await sha256(token), expiresAt: now + lifetime });
  return token;
}

async function phoneTaken(ctx: MutationCtx, phone: string) {
  return ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", normalizePhone(phone))).unique();
}

export const signup = mutation({
  args: {
    role: vProfile, // profil principal choisi à l'inscription (« producer » = Client)
    phone: v.string(),
    pin: v.string(),
    displayName: v.optional(v.string()),
    companyName: v.optional(v.string()),
    lang: v.optional(vLang),
    mainZone: v.optional(vZone),
    mainLocation: v.optional(v.string()),
    vehicleCategories: v.optional(v.array(vCategory)),
    workZones: v.optional(v.array(vZone)),
    ownerZones: v.optional(v.array(vZone)),
  },
  handler: async (ctx, args): Promise<AuthResult> => {
    const now = Date.now();
    if (await isLocked(ctx, "signup", now)) return { ok: false, error: "rate_limited" };
    if (!validPhone(args.phone)) return { ok: false, error: "invalid_phone" };
    const pinError = newPinError(args.pin); // 6 chiffres, pas de PIN trivial (audit H2)
    if (pinError) return { ok: false, error: pinError };
    // Nom obligatoire et jamais un numéro : il est montré aux autres utilisateurs (audit H1).
    const displayName = args.displayName?.trim().slice(0, 80) ?? "";
    const companyName = args.companyName?.trim().slice(0, 80) || undefined;
    if (!displayName) return { ok: false, error: "invalid_name" };
    if (looksLikePhone(displayName) || looksLikePhone(companyName)) return { ok: false, error: "name_has_phone" };
    if (await phoneTaken(ctx, args.phone)) return { ok: false, error: "phone_taken" };
    await recordAttempt(ctx, "signup", SIGNUP_LIMIT, now);
    const phone = args.phone.trim();
    const userId = await ctx.db.insert("users", {
      phone,
      phoneKey: normalizePhone(phone),
      passwordHash: await hashPassword(args.pin),
      role: args.role,
      profiles: [args.role],
      displayName,
      companyName,
      lang: args.lang,
      ...(args.role === "producer" ? { mainZone: args.mainZone, mainLocation: args.mainLocation?.trim().slice(0, 120) || undefined } : {}),
      ...(args.role === "transporter" ? { vehicleCategories: [...new Set(args.vehicleCategories ?? [])], workZones: [...new Set(args.workZones ?? [])] } : {}),
      ...(args.role === "owner" ? { ownerZones: [...new Set(args.ownerZones ?? [])] } : {}),
    });
    // Les demandes faites sans compte ne sont PAS rattachées par le numéro (non vérifié, audit C3) : le client les
    // rattache avec leur lien secret (deals.claim).
    const created = (await ctx.db.get("users", userId))!;
    return { ok: true, token: await openSession(ctx, userId, now), role: args.role, profiles: profilesOf(created), displayName };
  },
});

export const login = mutation({
  args: { phone: v.string(), pin: v.string() },
  handler: async (ctx, args): Promise<AuthResult> => {
    const now = Date.now();
    const key = `login:${normalizePhone(args.phone)}`;
    if (await isLocked(ctx, key, now)) return { ok: false, error: "locked" };
    const user = await phoneTaken(ctx, args.phone);
    // Numéro sans compte : même calcul qu'une vraie vérification, la durée ne trahit pas l'existence du compte.
    const valid = await verifyPassword(args.pin, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) {
      await recordAttempt(ctx, key, LOGIN_LIMIT, now);
      return { ok: false, error: "invalid_credentials" };
    }
    await clearAttempts(ctx, key);
    if (user.disabled) return { ok: false, error: "disabled" };
    // Ancienne empreinte (moins d'itérations, sans poivre) : refaite avec les réglages actuels (audit M10).
    if (needsRehash(user.passwordHash)) await ctx.db.patch("users", user._id, { passwordHash: await hashPassword(args.pin) });
    await ensureProfiles(ctx, user); // ancien compte : profils écrits à la première connexion
    const profiles = profilesOf((await ctx.db.get("users", user._id))!);
    return { ok: true, token: await openSession(ctx, user._id, now, user.role === "admin"), role: user.role, profiles, displayName: user.displayName, pinUpgrade: needsPinUpgrade(args.pin) };
  },
});

export const logout = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const tokenHash = await sha256(token);
    const session = await ctx.db.query("sessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash)).unique();
    if (session) await ctx.db.delete("sessions", session._id);
    return null;
  },
});

// « Déconnecter tous mes appareils » (téléphone perdu, PIN partagé) : toutes les sessions du compte sont supprimées.
export const logoutAll = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token);
    await revokeSessions(ctx, user._id);
    return null;
  },
});

// Session courante (null si absente, expirée ou compte bloqué).
export const session = query({
  args: { token: v.optional(v.string()) },
  handler: async (ctx, { token }) => {
    const user = await getSessionUser(ctx, token);
    return user ? { userId: user._id, role: user.role, profiles: profilesOf(user), displayName: user.displayName } : null;
  },
});

// Nettoyage périodique (cron) : sessions expirées et compteurs de tentatives anciens.
export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db.query("sessions").withIndex("by_expiresAt", (q) => q.lt("expiresAt", now)).take(200);
    for (const session of expired) await ctx.db.delete("sessions", session._id);
    const stale = await ctx.db.query("attempts").take(200);
    for (const attempt of stale) {
      if ((attempt.lockedUntil ?? attempt.since) < now - DAY) await ctx.db.delete("attempts", attempt._id);
    }
    if (expired.length === 200) await ctx.scheduler.runAfter(0, internal.auth.purgeExpired, {});
    return null;
  },
});
