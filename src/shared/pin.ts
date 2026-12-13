// Règles du PIN (audit H2). Un PIN de 4 chiffres se devine en quelques jours malgré le blocage : les nouveaux PIN ont
// 6 chiffres et ne peuvent pas être triviaux. Les anciens PIN (4 ou 5 chiffres, ou triviaux) marchent toujours :
// on demande d'en choisir un nouveau à la connexion, sans bloquer personne.

export const PIN_LENGTH = 6;
const NEW_PIN = /^\d{6}$/;

// PIN les plus essayés en premier par un attaquant (en plus des suites et des répétitions détectées plus bas).
const COMMON = new Set(["112233", "121212", "123123", "123321", "147258", "159753", "101010", "102030", "010203", "789456", "456123", "111222", "100200", "202020", "696969", "131313", "123654", "147852", "258369", "741852", "963852", "246810"]);

export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true; // 000000, 111111…
  const steps = [...pin].slice(1).map((digit, index) => (Number(digit) - Number(pin[index]) + 10) % 10);
  if (steps.every((step) => step === 1) || steps.every((step) => step === 9)) return true; // 123456, 654321, 890123…
  if (/^(\d\d)\1+$/.test(pin) || /^(\d{3})\1$/.test(pin)) return true; // 121212, 123123
  return COMMON.has(pin);
}

// PIN choisi (inscription, changement, réinitialisation par l'admin).
export function newPinError(pin: string): "invalid_pin" | "weak_pin" | null {
  if (!NEW_PIN.test(pin)) return "invalid_pin";
  return isWeakPin(pin) ? "weak_pin" : null;
}

// PIN accepté à la connexion mais à remplacer (ancien format ou trivial).
export const needsPinUpgrade = (pin: string) => newPinError(pin) !== null;
