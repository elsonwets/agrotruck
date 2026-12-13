import type { MutationCtx } from "../_generated/server";

// Limite de tentatives. Les mutations Convex sont des transactions sérialisables : le compteur ne peut pas être
// contourné par des requêtes simultanées. Les appelants ne lèvent pas d'erreur après un échec, sinon la
// transaction serait annulée et la tentative ne serait pas comptée.

// maxLockMinutes : blocage progressif (audit H2). Chaque nouveau blocage dans les 24 h quadruple la durée du précédent,
// jusqu'à ce plafond : 15 min, 1 h, puis 4 h. Le compteur repart de zéro après une connexion réussie, ou après un jour
// sans blocage (purge du cron). Un PIN de 4 chiffres demande alors des mois au lieu de jours.
export interface AttemptLimit { max: number; windowMinutes: number; lockMinutes: number; maxLockMinutes?: number }

export const LOGIN_LIMIT: AttemptLimit = { max: 5, windowMinutes: 15, lockMinutes: 15, maxLockMinutes: 240 }; // numéro + IP
// Garde-fous larges (audit M2) : un numéro, tous appareils confondus ; une adresse IP, tous numéros confondus.
export const LOGIN_PHONE_LIMIT: AttemptLimit = { max: 30, windowMinutes: 24 * 60, lockMinutes: 60 };
export const LOGIN_IP_LIMIT: AttemptLimit = { max: 30, windowMinutes: 15, lockMinutes: 15, maxLockMinutes: 240 };
// Inscriptions par adresse IP (essais, réussis ou non) ; demandes de location / achat par adresse IP.
export const SIGNUP_IP_LIMIT: AttemptLimit = { max: 20, windowMinutes: 60, lockMinutes: 60 };
export const DEAL_IP_LIMIT: AttemptLimit = { max: 20, windowMinutes: 60, lockMinutes: 60 };
// Inscriptions réussies pour tout le site (anti-robot). Plafond relevé (60 → 300 par 10 min) : le verrou global
// pouvait bloquer toutes les inscriptions (audit M1) ; un vrai filtre anti-robot demande un relais serveur.
export const SIGNUP_LIMIT: AttemptLimit = { max: 300, windowMinutes: 10, lockMinutes: 10 };

const MINUTE = 60_000;

async function find(ctx: MutationCtx, key: string) {
  return ctx.db.query("attempts").withIndex("by_key", (q) => q.eq("key", key)).unique();
}

export async function isLocked(ctx: MutationCtx, key: string, now: number): Promise<boolean> {
  const record = await find(ctx, key);
  return Boolean(record?.lockedUntil && record.lockedUntil > now);
}

export async function recordAttempt(ctx: MutationCtx, key: string, limit: AttemptLimit, now: number): Promise<void> {
  const record = await find(ctx, key);
  const fresh = !record || now - record.since > limit.windowMinutes * MINUTE;
  const count = (fresh ? 0 : record.count) + 1;
  const strikes = record?.strikes ?? 0;
  const lockMinutes = Math.min(limit.lockMinutes * 4 ** strikes, limit.maxLockMinutes ?? limit.lockMinutes);
  const next = count >= limit.max
    ? { key, count: 0, since: now, lockedUntil: now + lockMinutes * MINUTE, strikes: limit.maxLockMinutes ? strikes + 1 : undefined }
    : { key, count, since: fresh ? now : record.since, lockedUntil: record?.lockedUntil, strikes: record?.strikes };
  if (record) await ctx.db.replace("attempts", record._id, next);
  else await ctx.db.insert("attempts", next);
}

export async function clearAttempts(ctx: MutationCtx, key: string): Promise<void> {
  const record = await find(ctx, key);
  if (record) await ctx.db.delete("attempts", record._id);
}

// Tous les compteurs de connexion d'un numéro (couples numéro + IP, garde-fou du numéro), ex. après une
// réinitialisation du PIN par l'admin.
export async function clearLoginLocks(ctx: MutationCtx, phoneKey: string): Promise<void> {
  for (const prefix of [`login:${phoneKey}:`, `login-all:${phoneKey}`]) {
    const records = await ctx.db.query("attempts").withIndex("by_key", (q) => q.gte("key", prefix).lt("key", `${prefix}\uffff`)).take(200);
    for (const record of records) await ctx.db.delete("attempts", record._id);
  }
}
