import { useEffect, useRef } from "react";

// Anti-robot Cloudflare Turnstile, affiché seulement si VITE_TURNSTILE_SITE_KEY est défini (sinon rien : les limites
// par adresse IP du relais serveur restent actives). Le jeton obtenu est envoyé avec le formulaire (botToken).
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
export const botCheckEnabled = Boolean(SITE_KEY);

type Turnstile = { render: (element: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  loading ??= new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement("script"), { src: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", async: true, defer: true });
    script.onload = () => resolve();
    script.onerror = () => { loading = null; reject(new Error("turnstile")); };
    document.head.appendChild(script);
  });
  return loading;
}

export function BotCheck({ onToken, lang }: { onToken: (token: string | undefined) => void; lang: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!SITE_KEY || !ref.current) return;
    let id: string | undefined;
    const element = ref.current;
    loadScript().then(() => {
      id = window.turnstile?.render(element, {
        sitekey: SITE_KEY, language: lang, appearance: "interaction-only",
        callback: (token: string) => onToken(token), "expired-callback": () => onToken(undefined), "error-callback": () => onToken(undefined),
      });
    }, () => onToken(undefined));
    return () => { if (id) window.turnstile?.remove(id); };
  }, [onToken, lang]);
  return SITE_KEY ? <div ref={ref} className="min-h-0" /> : null;
}
