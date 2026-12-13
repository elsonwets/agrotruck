import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv } from "vite";
import { securityHeaders, SECRET_LINK_PATHS } from "./security-headers";

// TanStack Start (rendu serveur pour le SEO) ; Nitro produit la sortie Vercel quand le build tourne sur Vercel.
// En-têtes de sécurité (audit M8), seulement pour le build (en développement, Vite a besoin de ses scripts et de sa
// connexion de rechargement) :
// - sur Vercel, des routes de la configuration de sortie, avec `continue: true` (les routes d'en-têtes que Nitro tire
//   de `routeRules` n'ont pas ce drapeau et arrêteraient le routage) : elles s'appliquent aux pages, aux fichiers et
//   aux réponses des fonctions ;
// - ailleurs (serveur Node : `pnpm build && pnpm start`), par les `routeRules` de Nitro.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // Variables du serveur (relais /api : AGROTRUCKS_SERVER_SECRET, TURNSTILE_SECRET_KEY) lues depuis .env.local en
  // développement ; sur Vercel, elles viennent des variables d'environnement du projet (jamais exposées au navigateur).
  for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ""))) {
    if (!key.startsWith("VITE_") && process.env[key] === undefined && /^(AGROTRUCKS_|TURNSTILE_)/.test(key)) process.env[key] = value;
  }
  const headers = securityHeaders(env.VITE_CONVEX_URL);
  // Liens secrets (suivi d'une demande, lien conducteur) : jamais envoyés à un autre site.
  const secretHeaders = { ...headers, "referrer-policy": "no-referrer" };
  const build = command === "build";
  const onVercel = Boolean(process.env.VERCEL) || Boolean(process.env.NITRO_PRESET?.startsWith("vercel"));
  const routeRules = build && !onVercel
    ? { "/**": { headers }, ...Object.fromEntries(SECRET_LINK_PATHS.map((path) => [path, { headers: secretHeaders }])) }
    : {};
  const vercelRoutes = build
    ? [
        { src: "/(.*)", headers, continue: true },
        ...SECRET_LINK_PATHS.map((path) => ({ src: path.replace("/**", "/(.*)"), headers: secretHeaders, continue: true })),
      ]
    : [];
  return {
    server: { port: 3000 },
    resolve: { tsconfigPaths: true },
    plugins: [tailwindcss(), tanstackStart(), nitro({ routeRules, vercel: { config: { version: 3, routes: vercelRoutes } } }), viteReact()],
  };
});
