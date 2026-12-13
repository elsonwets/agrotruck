import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { looksLikePhone } from "../../src/shared/contacts";

// Noms affichés aux autres utilisateurs (catalogue, missions, offres, messagerie). Un numéro de téléphone ne doit
// jamais servir de nom : avant l'audit (H1), un compte inscrit sans nom prenait son numéro comme nom.

const MEMBER = { pt: "Membro", fr: "Membre", en: "Member" } as const;

// Nom neutre d'un compte : « Membro #4F2A » (4 derniers caractères de l'identifiant).
export const neutralName = (user: Pick<Doc<"users">, "_id" | "lang">) => `${MEMBER[user.lang ?? "pt"]} #${user._id.slice(-4).toUpperCase()}`;

// Nom à montrer aux autres : l'entreprise, sinon le nom, jamais un numéro (garde-fou pour les anciens comptes).
export function safeName(user: Pick<Doc<"users">, "_id" | "lang" | "displayName" | "companyName">): string {
  if (user.companyName && !looksLikePhone(user.companyName)) return user.companyName;
  return looksLikePhone(user.displayName) ? neutralName(user) : user.displayName;
}

// Nom saisi (inscription, profil) : obligatoire, 80 caractères au plus, sans numéro de téléphone.
export function cleanName(value: string | undefined): string {
  const name = value?.trim().slice(0, 80) ?? "";
  if (!name) throw new ConvexError({ code: "invalid_name" });
  if (looksLikePhone(name)) throw new ConvexError({ code: "name_has_phone" });
  return name;
}

// Entreprise (facultative) : vide = absente, jamais un numéro.
export function cleanCompany(value: string | undefined): string | undefined {
  const company = value?.trim().slice(0, 80) || undefined;
  if (company && looksLikePhone(company)) throw new ConvexError({ code: "name_has_phone" });
  return company;
}
