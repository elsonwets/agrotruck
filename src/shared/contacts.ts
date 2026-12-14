// Coordonnées dans un texte libre (nom, message, annonce) : AgroTrucks est l'intermédiaire, les numéros, liens et
// e-mails tapés pour se contacter en direct sont repérés ici (audit H1 et M7). Partagé par Convex et l'interface.

// Suite de chiffres avec séparateurs (espaces, points, tirets, parenthèses, barres), avec ou sans +245 / 00245.
const DIGIT_RUN = /(?:\+|\b00)?\d(?:[\s.\-()/]{0,2}\d)+/g;
const digitsIn = (text: string) => text.replace(/\D/g, "").length;

// Un nom n'a aucune raison de contenir 6 chiffres à la suite : c'est alors (presque toujours) un numéro.
export function looksLikePhone(text: string | undefined): boolean {
  if (!text) return false;
  return (text.match(DIGIT_RUN) ?? []).some((run) => digitsIn(run) >= 6);
}

export const MASK = "[…]";

// Prix suivi de sa devise : jamais masqué, même long (ex. « 120 000 000 FCFA »).
const CURRENCY_AFTER = /^\s*(?:f\s?cfa|cfa|xof|fcfa|f\b|francs?)/i;
const URL = /\b(?:https?:\/\/|www\.)\S+|\b(?:wa\.me|t\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\/?\S*/gi;
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;

// Masque les numéros de téléphone (9 chiffres ou plus, ou tout numéro écrit avec +/00), les liens et les e-mails.
// Les prix et les quantités courantes (moins de 9 chiffres, ou suivis de FCFA) restent lisibles.
export function maskContacts(text: string): { text: string; masked: boolean } {
  let masked = false;
  const hide = () => { masked = true; return MASK; };
  let result = text.replace(URL, hide).replace(EMAIL, hide);
  result = result.replace(DIGIT_RUN, (run, offset: number, whole: string) => {
    const digits = digitsIn(run);
    const international = /^(?:\+|00)/.test(run) && digits >= 7;
    if (!international && digits < 9) return run;
    if (CURRENCY_AFTER.test(whole.slice(offset + run.length))) return run;
    return hide();
  });
  return { text: result, masked };
}
