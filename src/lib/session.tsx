import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Lang, Profile, Role } from "~/shared/domain";
import { clearQueryCache } from "./cached-query";
import { getOutbox, setOutboxAuth } from "./outbox-client";

const TOKEN_KEY = "agrotrucks.session";
const USER_KEY = "agrotrucks.session.user"; // dernière session connue : on reste connecté hors ligne
const SPACE_KEY = "agrotrucks.space"; // dernier espace ouvert (Client, Transporteur, Propriétaire)

export interface Session { userId: Id<"users">; role: Role; profiles: Profile[]; displayName: string }
// Espace = un profil d'activité, ou l'administration.
export type Space = Role;
type Status = "loading" | "authenticated" | "unauthenticated";

interface SessionValue {
  status: Status;
  session: Session | null;
  token: string | null;
  signIn: (token: string) => void;
  signOut: (lang: Lang) => Promise<void>;
  space: Space | null; // espace courant (pour « Mon espace » et la navigation)
  setSpace: (space: Space) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

// Espace d'accueil de chaque rôle.
export const homePath: Record<Space, "/$lang/admin" | "/$lang/transporter" | "/$lang/producer" | "/$lang/owner"> = {
  admin: "/$lang/admin",
  transporter: "/$lang/transporter",
  producer: "/$lang/producer",
  owner: "/$lang/owner",
};

// Espaces d'un compte : l'administration, ou ses profils d'activité.
export const spacesOf = (session: Session): Space[] => (session.role === "admin" ? ["admin"] : session.profiles);
export const canEnter = (session: Session, spaces: Space[]) => spaces.some((space) => spacesOf(session).includes(space));

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* stockage indisponible */ }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  // undefined = pas encore lu (rendu serveur et premier rendu client identiques : pas de décalage d'hydratation).
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [cached, setCached] = useState<Session | null>(null);
  const [storedSpace, setStoredSpace] = useState<Space | null>(null);
  const live = useQuery(api.auth.session, token ? { token } : "skip");
  const logoutMutation = useMutation(api.auth.logout);

  useEffect(() => {
    const stored = read(TOKEN_KEY);
    const user = read(USER_KEY);
    // Lecture unique au montage : localStorage n'existe pas côté serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(stored);
    if (stored && user) {
      const parsed = JSON.parse(user) as Session;
      // Session gardée avant les profils multiples : son rôle tient lieu de profil.
      setCached({ ...parsed, profiles: parsed.profiles ?? (parsed.role === "admin" ? [] : [parsed.role]) });
    }
    setStoredSpace(read(SPACE_KEY) as Space | null);
  }, []);

  // Synchronise le stockage du téléphone avec la réponse du serveur (système externe : pas d'état React ici).
  useEffect(() => {
    if (live === undefined) return;
    if (live === null) {
      // Jeton refusé par le serveur (expiré, compte bloqué, PIN réinitialisé) : on l'oublie, avec les données gardées
      // pour le hors-ligne et les actions en attente de ce compte (téléphone partagé, audit M9).
      write(TOKEN_KEY, null);
      write(USER_KEY, null);
      clearQueryCache();
      void getOutbox()?.clear().catch(() => null);
    } else {
      write(USER_KEY, JSON.stringify(live));
    }
  }, [live]);

  const signIn = useCallback((next: string) => {
    // Nouveau compte sur ce téléphone : rien de l'ancien ne reste lisible (les actions en attente d'un autre compte
    // sont refusées à l'envoi, voir outbox-client).
    clearQueryCache();
    write(TOKEN_KEY, next);
    setToken(next);
    setCached(null);
  }, []);

  const signOut = useCallback(async (lang: Lang) => {
    // Téléphone partagé : on envoie ce qui peut l'être, puis on efface la file, le cache et la session.
    const outbox = getOutbox();
    await outbox?.flush().catch(() => null);
    await outbox?.clear().catch(() => null);
    clearQueryCache();
    if (token) await logoutMutation({ token }).catch(() => null);
    write(TOKEN_KEY, null);
    write(USER_KEY, null);
    window.location.assign(`/${lang}`);
  }, [token, logoutMutation]);

  // Réponse du serveur si disponible ; sinon (hors ligne) la dernière session connue.
  const session = live !== undefined ? live : token ? cached : null;
  const status: Status = token === undefined ? "loading" : !token || live === null ? "unauthenticated" : session ? "authenticated" : "loading";

  const setSpace = useCallback((next: Space) => {
    write(SPACE_KEY, next);
    setStoredSpace(next);
  }, []);
  // Espace courant : le dernier ouvert s'il fait partie du compte, sinon le profil principal.
  const space: Space | null = !session ? null
    : storedSpace && spacesOf(session).includes(storedSpace) ? storedSpace
    : spacesOf(session).includes(session.role) ? session.role : spacesOf(session)[0] ?? session.role;

  const activeToken = live === null ? null : token ?? null;
  // Jeton ajouté par la file hors ligne au moment de l'envoi, pour ce compte seulement.
  const userId = session?.userId;
  useEffect(() => { setOutboxAuth(activeToken && userId ? { token: activeToken, userId } : null); }, [activeToken, userId]);
  const value = useMemo(() => ({ status, session, token: activeToken, signIn, signOut, space, setSpace }), [status, session, activeToken, signIn, signOut, space, setSpace]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}

// Jeton garanti (à utiliser sous SessionGate).
export function useToken(): string {
  const { token } = useSession();
  if (!token) throw new Error("useToken used without a session");
  return token;
}
