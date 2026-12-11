import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SpaceShell } from "~/components/layout/space-shell";
import { useLang, useT } from "~/lib/i18n";
import { canEnter, homePath, spacesOf, useSession, type Space } from "~/lib/session";

function Waiting({ text }: { text: string }) {
  return <p className="container-page py-24 text-center text-muted">{text}</p>;
}

// Page réservée à un ou plusieurs espaces (profils d'activité ou admin) : sinon, retour à la connexion ou à son
// propre espace. Les droits sont aussi vérifiés par Convex ; ceci n'est que la navigation.
export function SessionGate({ roles, children }: { roles: Space[]; children: React.ReactNode }) {
  const { status, session, space } = useSession();
  const navigate = useNavigate();
  const lang = useLang();
  const t = useT();
  const allowed = session ? canEnter(session, roles) : false;
  const home = homePath[space ?? session?.role ?? "producer"];

  useEffect(() => {
    if (status === "unauthenticated") void navigate({ to: "/$lang/login", params: { lang }, replace: true });
    if (status === "authenticated" && session && !allowed) void navigate({ to: home, params: { lang }, replace: true });
  }, [status, session, allowed, navigate, lang, home]);

  if (status !== "authenticated" || !session || !allowed) return <Waiting text={t.space.checking} />;
  // Page d'un seul espace : c'est l'espace affiché. Page commune (profil) : l'espace courant.
  const shown = roles.length === 1 ? roles[0]! : space && roles.includes(space) ? space : spacesOf(session).find((other) => roles.includes(other)) ?? roles[0]!;
  return <SpaceShell space={shown}>{children}</SpaceShell>;
}

// Connexion et inscription : un compte déjà connecté est envoyé vers son espace.
export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { status, session, space } = useSession();
  const navigate = useNavigate();
  const lang = useLang();
  const t = useT();

  useEffect(() => {
    if (session) void navigate({ to: homePath[space ?? session.role], params: { lang }, replace: true });
  }, [session, space, navigate, lang]);

  if (session) return <Waiting text={t.auth.alreadyLoggedIn} />;
  // Pendant la lecture de la session, le formulaire reste affiché (rendu serveur utile) mais inactif.
  return <div aria-busy={status === "loading"}>{children}</div>;
}
