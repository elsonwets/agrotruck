// Hachage des PIN / mots de passe et jetons de session, avec Web Crypto (disponible dans le runtime Convex).

// Coût du hachage (audit M10) : 310 000 itérations (100 000 avant). L'OWASP recommande 600 000 pour PBKDF2-SHA256,
// mais une connexion qui re-hache un ancien PIN ferait alors deux calculs de ~0,3 s dans une mutation Convex (limite
// d'une seconde). Le poivre ci-dessous compense : sans lui, une copie de la base ne suffit pas à retrouver les PIN.
const ITERATIONS = 310_000;
const encoder = new TextEncoder();

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => new Uint8Array(hex.match(/.{2}/g)?.map((pair) => parseInt(pair, 16)) ?? []);

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return toHex(buffer);
}

async function pbkdf2(secret: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

// Poivre (audit M10) : secret de la variable d'environnement Convex PIN_PEPPER, jamais en base. Le PIN est d'abord
// passé dans un HMAC-SHA256 avec ce secret : un PIN de 4 à 6 chiffres ne se devine plus à partir d'une copie de la
// base seule. Sans PIN_PEPPER (développement, tests), les empreintes restent au format « pbkdf2 » sans poivre.
// Ne jamais changer ni perdre PIN_PEPPER une fois défini : tous les PIN poivrés deviendraient invalides.
async function pepper(secret: string): Promise<string | null> {
  const value = process.env.PIN_PEPPER;
  if (!value) return null;
  const key = await crypto.subtle.importKey("raw", encoder.encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(secret)));
}

// Formats stockés : pbkdf2$<itérations>$<sel hex>$<empreinte hex> (sans poivre) ou pbkdf2p$… (avec poivre).
export async function hashPassword(secret: string): Promise<string> {
  const salt = fromHex(randomHex(16));
  const peppered = await pepper(secret);
  const scheme = peppered ? "pbkdf2p" : "pbkdf2";
  return `${scheme}$${ITERATIONS}$${toHex(salt)}$${toHex(await pbkdf2(peppered ?? secret, salt, ITERATIONS))}`;
}

// Empreinte d'un format plus ancien (moins d'itérations, ou sans poivre alors que PIN_PEPPER est défini) : à refaire
// après une connexion réussie, sans rien demander à l'utilisateur.
export function needsRehash(stored: string): boolean {
  const [scheme, iterations] = stored.split("$");
  return Number(iterations) < ITERATIONS || (scheme === "pbkdf2" && Boolean(process.env.PIN_PEPPER));
}

export async function verifyPassword(secret: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, expected] = stored.split("$");
  if ((scheme !== "pbkdf2" && scheme !== "pbkdf2p") || !iterations || !salt || !expected) return false;
  const input = scheme === "pbkdf2p" ? await pepper(secret) : secret;
  if (input === null) return false; // empreinte poivrée mais PIN_PEPPER absent
  const actual = toHex(await pbkdf2(input, fromHex(salt), Number(iterations)));
  // Comparaison en temps constant.
  let difference = actual.length ^ expected.length;
  for (let index = 0; index < Math.min(actual.length, expected.length); index++) difference |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  return difference === 0;
}

// Empreinte d'un secret inconnu : la connexion d'un numéro sans compte fait le même calcul qu'une vraie vérification,
// le temps de réponse ne révèle pas si le compte existe (audit H2).
export const DUMMY_HASH = "pbkdf2$310000$8468e0e54ef2e0116209ad79cb488044$ac9a0d20bb5e7b4c1413e7767af3e6e16690134b448cedeacac5e83c9191aeaa";

export function newSessionToken(): string {
  return randomHex(32);
}

export async function sha256(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}
