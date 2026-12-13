import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";

// Appels du site vers son relais serveur (routes /api/…) au lieu de Convex directement, pour l'inscription, la
// connexion et les demandes de location / achat (limites par adresse IP, anti-robot). Hors ligne, l'appel échoue
// comme avant (message « connexion nécessaire ») ; la file d'attente hors ligne ne concerne pas ces actions.

type Results = {
  "auth/signup": FunctionReturnType<typeof api.gateway.signup>;
  "auth/login": FunctionReturnType<typeof api.gateway.login>;
  deals: FunctionReturnType<typeof api.gateway.createDeal>;
};

export async function callGateway<Path extends keyof Results>(path: Path, body: Record<string, unknown>): Promise<Results[Path]> {
  const response = await fetch(`/api/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => null)) as Results[Path] | { ok: false; error: string } | null;
  if (data && typeof data === "object" && "ok" in data) return data as Results[Path];
  throw new Error(`gateway ${response.status}`);
}
