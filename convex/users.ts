import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { normalizePhone } from "../src/shared/domain";
import { newPinError } from "../src/shared/pin";
import { ensureProfiles } from "./lib/profiles";
import { hashPassword, sha256, verifyPassword } from "./lib/security";
import { isLocked, LOGIN_LIMIT, recordAttempt } from "./lib/attempts";
import { cleanCompany, cleanName } from "./lib/names";
import { hasProfile, profilesOf, publicUser, requireUser } from "./lib/session";
import { vCategory, vLang, vProfile, vRole, vZone } from "./lib/validators";

const text = (value: string | undefined, max: number) => (value === undefined ? undefined : value.trim().slice(0, max));

export const me = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => publicUser(await requireUser(ctx, token)),
});

// Champs modifiables selon le rôle : un producteur ne peut pas se donner des régions de transporteur, et inversement.
export const updateProfile = mutation({
  args: {
    token: v.string(),
    displayName: v.optional(v.string()),
    phone: v.optional(v.string()),
    companyName: v.optional(v.string()),
    lang: v.optional(vLang),
    vehicleCategories: v.optional(v.array(vCategory)),
    capacityTons: v.optional(v.number()),
    workZones: v.optional(v.array(vZone)),
    mainZone: v.optional(v.union(vZone, v.null())),
    mainLocation: v.optional(v.string()),
    ownerZones: v.optional(v.array(vZone)),
  },
  handler: async (ctx, { token, ...input }) => {
    const user = await requireUser(ctx, token);
    const patch: Partial<typeof user> = { updatedAt: Date.now() };
    // Nom et entreprise montrés aux autres : jamais un numéro de téléphone (audit H1).
    if (input.displayName !== undefined) patch.displayName = cleanName(input.displayName);
    // Le numéro sert d'identifiant et n'est pas vérifié : un compte ne peut pas le changer lui-même (sinon il prendrait
    // celui d'un autre, audit C3). Le champ reste accepté pour les anciennes versions de l'application, s'il est inchangé.
    if (input.phone !== undefined && normalizePhone(input.phone) !== user.phoneKey) throw new ConvexError({ code: "phone_change_admin" });
    if (input.companyName !== undefined) patch.companyName = cleanCompany(input.companyName);
    if (input.lang !== undefined) patch.lang = input.lang;
    if (hasProfile(user, "transporter")) {
      if (input.vehicleCategories !== undefined) patch.vehicleCategories = [...new Set(input.vehicleCategories)];
      if (input.workZones !== undefined) patch.workZones = [...new Set(input.workZones)];
      if (input.capacityTons !== undefined) patch.capacityTons = Math.max(0, input.capacityTons);
    }
    if (hasProfile(user, "producer")) {
      if (input.mainZone !== undefined) patch.mainZone = input.mainZone ?? undefined;
      if (input.mainLocation !== undefined) patch.mainLocation = text(input.mainLocation, 120) || undefined;
    }
    if (hasProfile(user, "owner") && input.ownerZones !== undefined) patch.ownerZones = [...new Set(input.ownerZones)];
    await ctx.db.patch("users", user._id, patch);
    return publicUser({ ...user, ...patch });
  },
});

// « Ajouter une activité » : un compte (un numéro) peut être client, transporteur et propriétaire à la fois.
// Les réponses de l'étape d'accueil du profil sont enregistrées en même temps.
export const addProfile = mutation({
  args: {
    token: v.string(),
    profile: vProfile,
    vehicleCategories: v.optional(v.array(vCategory)),
    workZones: v.optional(v.array(vZone)),
    mainZone: v.optional(vZone),
    mainLocation: v.optional(v.string()),
    ownerZones: v.optional(v.array(vZone)),
  },
  handler: async (ctx, { token, profile, ...answers }) => {
    const user = await requireUser(ctx, token);
    if (user.role === "admin") throw new ConvexError({ code: "forbidden" });
    const profiles = await ensureProfiles(ctx, user);
    const patch: Partial<typeof user> = { profiles: profiles.includes(profile) ? profiles : [...profiles, profile], updatedAt: Date.now() };
    if (profile === "transporter") {
      if (answers.vehicleCategories) patch.vehicleCategories = [...new Set([...(user.vehicleCategories ?? []), ...answers.vehicleCategories])];
      if (answers.workZones) patch.workZones = [...new Set([...(user.workZones ?? []), ...answers.workZones])];
    }
    if (profile === "producer") {
      if (answers.mainZone) patch.mainZone = answers.mainZone;
      if (answers.mainLocation !== undefined) patch.mainLocation = text(answers.mainLocation, 120) || undefined;
    }
    if (profile === "owner" && answers.ownerZones) patch.ownerZones = [...new Set([...(user.ownerZones ?? []), ...answers.ownerZones])];
    await ctx.db.patch("users", user._id, patch);
    return publicUser({ ...user, ...patch });
  },
});

// Changer son PIN : l'ancien est exigé (essais comptés comme à la connexion), le nouveau suit les règles (6 chiffres,
// pas trivial). Les autres appareils sont déconnectés (audit H2 et H3).
export const changePin = mutation({
  args: { token: v.string(), currentPin: v.string(), newPin: v.string() },
  handler: async (ctx, { token, currentPin, newPin }): Promise<{ ok: true } | { ok: false; error: "invalid_credentials" | "locked" | "invalid_pin" | "weak_pin" }> => {
    const user = await requireUser(ctx, token);
    const now = Date.now();
    const key = `login:${user.phoneKey}`;
    if (await isLocked(ctx, key, now)) return { ok: false, error: "locked" };
    if (!(await verifyPassword(currentPin, user.passwordHash))) {
      await recordAttempt(ctx, key, LOGIN_LIMIT, now); // résultat, pas une erreur : l'essai raté reste compté
      return { ok: false, error: "invalid_credentials" };
    }
    const pinError = newPinError(newPin);
    if (pinError) return { ok: false, error: pinError };
    await ctx.db.patch("users", user._id, { passwordHash: await hashPassword(newPin), updatedAt: now });
    const current = await sha256(token);
    const sessions = await ctx.db.query("sessions").withIndex("by_userId", (q) => q.eq("userId", user._id)).take(100);
    for (const session of sessions) if (session.tokenHash !== current) await ctx.db.delete("sessions", session._id);
    return { ok: true };
  },
});

// --- Administration ---

export const list = query({
  args: { token: v.string(), role: v.optional(vRole) },
  handler: async (ctx, { token, role }) => {
    await requireUser(ctx, token, ["admin"]);
    // Filtre par profil d'activité (un compte peut en avoir plusieurs) ou admin.
    const users = await ctx.db.query("users").order("desc").take(1000);
    return users.filter((user) => !role || (role === "admin" ? user.role === "admin" : profilesOf(user).includes(role))).map(publicUser);
  },
});

export const setDisabled = mutation({
  args: { token: v.string(), userId: v.id("users"), disabled: v.boolean() },
  handler: async (ctx, { token, userId, disabled }) => {
    const admin = await requireUser(ctx, token, ["admin"]);
    if (admin._id === userId) throw new ConvexError({ code: "cannot_block_self" });
    const user = await ctx.db.get("users", userId);
    if (!user) throw new ConvexError({ code: "not_found" });
    await ctx.db.patch("users", userId, { disabled, updatedAt: Date.now() });
    if (disabled) {
      // Déconnexion immédiate sur tous les appareils.
      const sessions = await ctx.db.query("sessions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(100);
      for (const session of sessions) await ctx.db.delete("sessions", session._id);
    }
    return null;
  },
});

export const resetPin = mutation({
  args: { token: v.string(), userId: v.id("users"), pin: v.string() },
  handler: async (ctx, { token, userId, pin }) => {
    await requireUser(ctx, token, ["admin"]);
    const pinError = newPinError(pin);
    if (pinError) throw new ConvexError({ code: pinError });
    if (!(await ctx.db.get("users", userId))) throw new ConvexError({ code: "not_found" });
    await ctx.db.patch("users", userId, { passwordHash: await hashPassword(pin), updatedAt: Date.now() });
    return null;
  },
});

// Changement de numéro (le client appelle AgroTrucks, qui vérifie son identité). Les sessions ouvertes sont fermées.
export const adminSetPhone = mutation({
  args: { token: v.string(), userId: v.id("users"), phone: v.string() },
  handler: async (ctx, { token, userId, phone }) => {
    await requireUser(ctx, token, ["admin"]);
    const user = await ctx.db.get("users", userId);
    if (!user) throw new ConvexError({ code: "not_found" });
    if (!/^\+?[\d\s-]{7,20}$/.test(phone.trim())) throw new ConvexError({ code: "invalid_phone" });
    const phoneKey = normalizePhone(phone);
    if (phoneKey === user.phoneKey) return null;
    if (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", phoneKey)).unique()) throw new ConvexError({ code: "phone_taken" });
    await ctx.db.patch("users", userId, { phone: phone.trim(), phoneKey, updatedAt: Date.now() });
    const sessions = await ctx.db.query("sessions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(100);
    for (const session of sessions) await ctx.db.delete("sessions", session._id);
    return null;
  },
});

// Premier compte admin : `npx convex run users:bootstrapAdmin '{"phone":"...","pin":"...","displayName":"..."}'`.
// Refusé dès qu'un admin existe (les suivants sont promus depuis la base par un admin existant).
export const bootstrapAdmin = internalMutation({
  args: { phone: v.string(), pin: v.string(), displayName: v.string() },
  handler: async (ctx, { phone, pin, displayName }) => {
    if (await ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", "admin")).first()) throw new ConvexError({ code: "admin_exists" });
    const pinError = newPinError(pin);
    if (pinError) throw new ConvexError({ code: pinError });
    if (await ctx.db.query("users").withIndex("by_phoneKey", (q) => q.eq("phoneKey", normalizePhone(phone))).unique()) {
      throw new ConvexError({ code: "phone_taken" });
    }
    return ctx.db.insert("users", {
      phone: phone.trim(), phoneKey: normalizePhone(phone), passwordHash: await hashPassword(pin), role: "admin", displayName: cleanName(displayName),
    });
  },
});
