// Données de démonstration « location / vente » pour une base Convex LOCALE jetable : camions et engins, en
// location et en vente, avec photos (extérieur, cabine, pneus, compteur).
// Relançable : une annonce qui existe déjà (même nom) n'est pas recréée.
//
// Photos : PNG simples (scripts/png.mjs), inscrites comme dans l'application (contrôle des fichiers).
// Usage (Convex local lancé, comptes de test créés) :
//   node scripts/seed-marketplace.mjs            # http://127.0.0.1:3230 par défaut
//   CONVEX_URL=http://127.0.0.1:3230 node scripts/seed-marketplace.mjs
import { ConvexHttpClient } from "convex/browser";
import { anyApi as api } from "convex/server";
import { demoPhoto } from "./png.mjs";

const url = process.env.CONVEX_URL ?? "http://127.0.0.1:3230";
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) throw new Error(`Seed réservé à une base locale (reçu : ${url})`);
const client = new ConvexHttpClient(url);

// Relais protégé (convex/gateway.ts) : secret lu dans .env.local (base locale uniquement).
import { readFileSync } from "node:fs";
const SECRET = process.env.AGROTRUCKS_SERVER_SECRET
  ?? /^AGROTRUCKS_SERVER_SECRET=(.+)$/m.exec(readFileSync(new URL("../.env.local", import.meta.url), "utf8"))?.[1]?.trim();
if (!SECRET) throw new Error("AGROTRUCKS_SERVER_SECRET manquant (.env.local)");
const gateway = { secret: SECRET, ip: "seed-local-script" };

const login = async (phone, pin) => {
  const result = await client.mutation(api.gateway.login, { ...gateway, phone, pin });
  if (!result.ok) throw new Error(`${phone} : ${result.error}`);
  return result.token;
};
const signupOrLogin = async (args) => {
  const result = await client.mutation(api.gateway.signup, { ...gateway, lang: "fr", ...args });
  if (result.ok) return result.token;
  if (result.error === "phone_taken") return login(args.phone, args.pin);
  throw new Error(JSON.stringify(result));
};

// --- Photos de démonstration : PNG dessinés par scripts/png.mjs ---
// Envoi contrôlé (audit H4) : PNG, puis inscription de la photo au nom du compte (uploads.register).
async function upload(token, content) {
  const uploadUrl = await client.mutation(api.trucks.generateUploadUrl, { token });
  const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/png" }, body: content });
  const { storageId } = await response.json();
  await client.action(api.uploads.register, { token, storageId });
  return storageId;
}
const photosFor = (token, { color, vehicleClass }) =>
  Promise.all([0, 1, 2, 3].map((view) => upload(token, demoPhoto(color, vehicleClass, view))));

// --- Annonces ---
const owner = await signupOrLogin({ role: "owner", phone: "+245 955 000 005", pin: "730291", displayName: "Braima Djaló", companyName: "Djaló Locações", ownerZones: ["bissau", "biombo", "oio"] });
const common = { goods: [], availability: "available", description: "" };
const listings = [
  // Location d'engins
  { name: "Pelle hydraulique Caterpillar 320D", vehicleClass: "machine", category: "pelle", listingMode: "rental", brand: "Caterpillar", model: "320D", capacityTons: 0,
    zone: "bissau", location: "Bissau, zone industrielle", serviceZones: ["bissau", "biombo", "oio"], condition: "good", year: 2012, meter: 6800,
    conditionNotes: "Chenilles changées en 2025, godet de 1 m³. Petite fuite d'huile surveillée.", priceDay: 250000, priceWeek: 1500000, negotiable: true,
    description: "Pelle de 20 t pour terrassement, fossés et canaux d'irrigation. Location avec ou sans conducteur.", color: "#f2b705" },
  { name: "Moissonneuse-batteuse Claas Dominator", vehicleClass: "machine", category: "moissonneuse", listingMode: "rental", brand: "Claas", model: "Dominator 98",
    capacityTons: 0, zone: "bafata", location: "Bafatá", serviceZones: ["bafata", "gabu", "oio"], condition: "fair", year: 2008, meter: 3100,
    conditionNotes: "Coupe de 4,5 m. Courroies neuves, carrosserie marquée.", priceDay: 180000, negotiable: false,
    description: "Pour la récolte du riz de bas-fond et du riz pluvial. Disponible d'octobre à janvier.", color: "#3c8d2f" },
  // Vente d'engins
  { name: "Tracteur Massey Ferguson 375 à vendre", vehicleClass: "machine", category: "tracteur", listingMode: "sale", brand: "Massey Ferguson", model: "375",
    capacityTons: 0, zone: "oio", location: "Mansôa", serviceZones: ["oio", "bissau", "cacheu"], condition: "good", year: 2016, meter: 5200,
    conditionNotes: "Embrayage refait en 2026, pneus arrière à 70 %.", salePrice: 14500000, negotiable: true,
    description: "Tracteur 75 ch, vendu avec charrue à disques. Papiers en règle.", color: "#c8102e" },
  { name: "Chargeuse Komatsu WA320 à vendre", vehicleClass: "machine", category: "chargeuse", listingMode: "sale", brand: "Komatsu", model: "WA320",
    capacityTons: 0, zone: "bissau", location: "Bissau, Safim", serviceZones: ["bissau", "biombo"], condition: "needs_repair", year: 2006, meter: 9400,
    conditionNotes: "Boîte de vitesses à réviser ; moteur et hydraulique en bon état.", salePrice: 32000000, negotiable: true,
    description: "Chargeuse sur pneus, godet de 2,5 m³. Visible sur rendez-vous.", color: "#f2b705" },
  // Vente de camions
  { name: "Camion benne Isuzu FVZ 15 t à vendre", vehicleClass: "truck", category: "camion", listingMode: "sale", brand: "Isuzu", model: "FVZ", capacityTons: 15,
    zone: "gabu", location: "Gabú", serviceZones: ["gabu", "bafata", "bissau"], condition: "good", year: 2013, meter: 410000, plate: "GB-33-71-DD",
    conditionNotes: "Benne refaite, pneus avant neufs.", salePrice: 21000000, negotiable: false,
    description: "Camion benne pour sable, gravier et récoltes en vrac.", color: "#1d4e89" },
];

const existing = await client.query(api.trucks.mine, { token: owner, scope: "marketplace" });
const ids = {};
for (const { color, ...listing } of listings) {
  const found = existing.find((truck) => truck.name === listing.name);
  ids[listing.name] = found?._id ?? await client.mutation(api.trucks.create, {
    token: owner, ...common, ...listing, photoIds: await photosFor(owner, { color, ...listing }),
  });
}

// --- Demandes sur les engins : une location avec fourchette (sans compte), un achat d'un client connecté ---
const clientToken = await login("+245 955 000 002", "111111");
const requests = await Promise.all([
  client.mutation(api.gateway.createDeal, { ...gateway, truckId: ids["Pelle hydraulique Caterpillar 320D"], clientName: "Ussumane Sanhá", clientPhone: "+245 977 555 666", clientZone: "oio",
    startDate: "2027-01-20", endDate: "2027-01-24", message: "Creuser un canal d'irrigation près de Mansôa.", offerMin: 200000, offerMax: 230000 }),
  client.mutation(api.gateway.createDeal, { ...gateway, truckId: ids["Tracteur Massey Ferguson 375 à vendre"], clientName: "Aminata Baldé", clientPhone: "+245 955 000 002", clientZone: "bafata",
    message: "La charrue est-elle comprise dans le prix ?", token: clientToken }),
]);
console.log("seed location / vente ok", { annonces: Object.keys(ids).length, demandes: requests.map((request) => request.ok) });
