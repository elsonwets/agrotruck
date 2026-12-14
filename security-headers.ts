// En-têtes de sécurité HTTP (audit M8), utilisés par vite.config.ts (routeRules de Nitro).
//
// CSP : seules sources autorisées, le site lui-même, le backend Convex (requêtes, WebSocket, photos), les tuiles
// OpenStreetMap et les scripts Vercel Analytics / Speed Insights. 'unsafe-inline' reste nécessaire pour les scripts
// d'hydratation que TanStack Start écrit dans la page et pour les styles de Leaflet ; la CSP limite surtout où un
// script injecté pourrait envoyer des données (connect-src, img-src, form-action) et interdit l'encadrement du site.
// Évolution possible : un nonce par requête (TanStack Start sait le propager) pour retirer 'unsafe-inline' des scripts.

export const SECRET_LINK_PATHS = ["pt", "fr", "en"].flatMap((lang) => [`/${lang}/deal/**`, `/${lang}/track/**`]);

function convexOrigins(convexUrl: string | undefined): string[] {
  try {
    const url = new URL(convexUrl ?? "");
    const ws = `${url.protocol === "https:" ? "wss" : "ws"}://${url.host}`;
    return [url.origin, ws];
  } catch {
    return ["https://*.convex.cloud", "wss://*.convex.cloud"]; // URL inconnue au build : tout déploiement Convex
  }
}

export function contentSecurityPolicy(convexUrl: string | undefined): string {
  const [convexHttp, convexWs] = convexOrigins(convexUrl);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // challenges.cloudflare.com : anti-robot Turnstile (chargé seulement si ses clés sont définies).
    "script-src": ["'self'", "'unsafe-inline'", "https://va.vercel-scripts.com", "https://challenges.cloudflare.com"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", convexHttp, "https://tile.openstreetmap.org"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", convexHttp, convexWs, "https://va.vercel-scripts.com", "https://vitals.vercel-insights.com"],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "frame-src": ["https://challenges.cloudflare.com"],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
  };
  return Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export function securityHeaders(convexUrl: string | undefined): Record<string, string> {
  return {
    "content-security-policy": contentSecurityPolicy(convexUrl),
    "strict-transport-security": "max-age=63072000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)",
    "cross-origin-opener-policy": "same-origin",
  };
}
