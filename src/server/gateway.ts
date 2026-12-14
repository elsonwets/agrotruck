import { ConvexHttpClient } from "convex/browser";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";

// Relais serveur (TanStack Start / Nitro, fonction Vercel) pour l'inscription, la connexion et les demandes de
// location / achat : calcule une empreinte de l'adresse IP, vérifie l'anti-robot puis appelle convex/gateway.ts avec
// le secret partagé. Le jeton de session reste créé et gardé comme avant (le serveur ne garde rien).

type GatewayName = "signup" | "login" | "createDeal";

const MAX_BODY = 16_000; // octets
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// Adresse IP du visiteur. Sur Vercel, x-real-ip / x-forwarded-for sont posés par la plateforme (fiables) ; en local,
// une valeur fixe suffit (les limites restent actives, pour une seule adresse).
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-vercel-forwarded-for") ?? headers.get("x-real-ip") ?? headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "local";
}

// Empreinte de l'IP (Convex ne reçoit jamais l'adresse elle-même) : SHA-256 de « secret + IP », 32 caractères.
export async function ipFingerprint(ip: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}:${ip}`));
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Anti-robot Cloudflare Turnstile, actif seulement quand TURNSTILE_SECRET_KEY est défini (et la clé publique
// VITE_TURNSTILE_SITE_KEY côté site). Sans clés : pas de vérification, les limites par IP restent.
export async function verifyBot(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== "string" || !token) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, ...(ip !== "local" ? { remoteip: ip } : {}) }),
    });
    return Boolean(((await response.json()) as { success?: boolean }).success);
  } catch {
    return false;
  }
}

export async function relay(request: Request, name: GatewayName): Promise<Response> {
  const secret = process.env.AGROTRUCKS_SERVER_SECRET ?? "";
  const convexUrl = process.env.VITE_CONVEX_URL ?? (import.meta.env.VITE_CONVEX_URL as string | undefined);
  if (secret.length < 32 || !convexUrl) return json({ ok: false, error: "unavailable" }, 503);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ ok: false, error: "invalid_request" }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
  } catch {
    return json({ ok: false, error: "invalid_request" }, 400);
  }
  const ip = clientIp(request.headers);
  const { botToken, ...args } = body;
  if (!(await verifyBot(botToken, ip))) return json({ ok: false, error: "bot_check" }, 403);
  try {
    const client = new ConvexHttpClient(convexUrl);
    const result = await client.mutation(api.gateway[name], { ...args, secret, ip: await ipFingerprint(ip, secret) } as never);
    return json(result);
  } catch (error) {
    // Arguments invalides (validateurs Convex) ou relais refusé : jamais le détail au visiteur.
    const code = error instanceof ConvexError && typeof (error.data as { code?: unknown })?.code === "string" ? (error.data as { code: string }).code : "invalid_request";
    return json({ ok: false, error: code === "forbidden" ? "unavailable" : code }, code === "forbidden" ? 503 : 400);
  }
}
