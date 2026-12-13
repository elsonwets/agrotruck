import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { loginArgs, loginHandler, signupArgs, signupHandler } from "./auth";
import { createArgs, createHandler } from "./deals";

// Relais serveur (audit H2, M1, M2) : Convex ne voit pas l'adresse IP du visiteur. Le site appelle ces mutations
// depuis ses routes serveur (/api/auth/*, /api/deals, voir src/server/gateway.ts), qui calculent une empreinte de
// l'IP, vérifient l'anti-robot puis transmettent avec le secret partagé AGROTRUCKS_SERVER_SECRET. Sans ce secret,
// impossible de s'inscrire, de se connecter ou d'envoyer une demande de location / achat directement à Convex.

const vGateway = { secret: v.string(), ip: v.string() };

// Comparaison en temps constant (la durée ne révèle pas le début du secret).
function sameSecret(given: string, expected: string): boolean {
  let diff = given.length ^ expected.length;
  for (let index = 0; index < expected.length; index++) diff |= (given.charCodeAt(index) || 0) ^ expected.charCodeAt(index);
  return diff === 0;
}

export function checkGateway(secret: string, ip: string): string {
  const expected = process.env.AGROTRUCKS_SERVER_SECRET ?? "";
  // Secret absent ou trop court sur le déploiement : tout est refusé (jamais d'ouverture par défaut).
  if (expected.length < 32 || !sameSecret(secret, expected)) throw new ConvexError({ code: "forbidden" });
  if (!/^[\w-]{8,128}$/.test(ip)) throw new ConvexError({ code: "forbidden" });
  return ip;
}

export const signup = mutation({
  args: { ...vGateway, ...signupArgs },
  handler: (ctx, { secret, ip, ...args }) => signupHandler(ctx, args, checkGateway(secret, ip)),
});

export const login = mutation({
  args: { ...vGateway, ...loginArgs },
  handler: (ctx, { secret, ip, ...args }) => loginHandler(ctx, args, checkGateway(secret, ip)),
});

export const createDeal = mutation({
  args: { ...vGateway, ...createArgs },
  handler: (ctx, { secret, ip, ...args }) => createHandler(ctx, args, checkGateway(secret, ip)),
});
