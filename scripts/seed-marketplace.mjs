// Données de démonstration « location / vente » pour une base Convex LOCALE jetable : camions et engins, en
// location et en vente, avec photos (dessins SVG : extérieur, cabine, pneus ou chenilles, compteur).
// Relançable : une annonce qui existe déjà (même nom) n'est pas recréée.
//
// Usage (Convex local lancé, comptes de test créés) :
//   node scripts/seed-marketplace.mjs            # http://127.0.0.1:3230 par défaut
//   CONVEX_URL=http://127.0.0.1:3230 node scripts/seed-marketplace.mjs
import { ConvexHttpClient } from "convex/browser";
import { anyApi as api } from "convex/server";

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

// --- Photos de démonstration ---
const W = 1200, H = 750;
const svg = (body, sky = "#cfe8f5") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="#f6efe0"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#s)"/>${body}</svg>`;
const label = (text) => `<rect x="40" y="${H - 90}" rx="14" width="${text.length * 19 + 40}" height="56" fill="#0f3d2e" opacity=".85"/><text x="60" y="${H - 52}" font-family="Arial" font-size="30" font-weight="700" fill="#fff">${text}</text>`;
const wheel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#222"/><circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="#9aa0a6"/><circle cx="${x}" cy="${y}" r="${r * 0.15}" fill="#444"/>`;
const tracks = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="70" rx="35" fill="#2b2b2b"/>${Array.from({ length: Math.floor(w / 60) }, (_, i) => `<circle cx="${x + 40 + i * 60}" cy="${y + 35}" r="18" fill="#6b6f73"/>`).join("")}`;
const ground = `<rect y="520" width="${W}" height="230" fill="#c9a66b"/><rect y="520" width="${W}" height="14" fill="#b38b4d"/><circle cx="1020" cy="120" r="60" fill="#ffd34d"/>`;
const drawings = {
  tracteur: (c) => `<rect x="380" y="300" width="300" height="170" rx="18" fill="${c}"/><rect x="560" y="200" width="160" height="150" rx="10" fill="${c}" stroke="#222" stroke-width="6"/><rect x="585" y="225" width="110" height="80" fill="#bfe3f2"/><rect x="420" y="250" width="22" height="60" fill="#333"/>${wheel(470, 500, 70)}${wheel(660, 470, 105)}`,
  pelle: (c) => `${tracks(260, 470, 420)}<rect x="290" y="340" width="360" height="130" rx="12" fill="${c}"/><rect x="300" y="250" width="150" height="110" rx="10" fill="${c}" stroke="#222" stroke-width="6"/><rect x="320" y="270" width="110" height="70" fill="#bfe3f2"/><path d="M600 360 L820 200 L850 230 L640 390 Z" fill="${c}"/><path d="M820 200 L950 380 L915 395 L800 235 Z" fill="${c}"/><path d="M905 380 l90 10 l-20 70 l-80 -30 z" fill="#555"/>`,
  chargeuse: (c) => `<rect x="330" y="330" width="380" height="150" rx="16" fill="${c}"/><rect x="380" y="220" width="170" height="140" rx="10" fill="${c}" stroke="#222" stroke-width="6"/><rect x="400" y="240" width="130" height="80" fill="#bfe3f2"/><path d="M700 380 L860 330 L870 360 L710 410 Z" fill="#444"/><path d="M850 300 h120 l-20 150 h-110 z" fill="#555"/>${wheel(420, 495, 75)}${wheel(640, 495, 75)}`,
  moissonneuse: (c) => `<rect x="300" y="260" width="460" height="230" rx="20" fill="${c}"/><rect x="520" y="170" width="170" height="130" rx="10" fill="${c}" stroke="#222" stroke-width="6"/><rect x="540" y="190" width="130" height="80" fill="#bfe3f2"/><rect x="760" y="400" width="240" height="70" rx="10" fill="#d9a400"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${770 + i * 28}" y="410" width="10" height="50" fill="#8a6a00"/>`).join("")}<rect x="260" y="230" width="140" height="30" fill="#444"/>${wheel(400, 500, 60)}${wheel(660, 480, 90)}`,
  camion: (c) => `<rect x="180" y="230" width="560" height="260" rx="8" fill="#e9e4d8" stroke="#555" stroke-width="5"/><path d="M745 290 h150 l90 90 v110 h-240z" fill="${c}"/><rect x="790" y="310" width="110" height="70" fill="#bfe3f2"/>${wheel(300, 515, 58)}${wheel(430, 515, 58)}${wheel(860, 515, 58)}`,
};
const exterior = (color, kind) => svg(`${ground}${(drawings[kind] ?? drawings.camion)(color)}${label("Extérieur")}`);
const cabin = (color) => svg(`
<rect width="${W}" height="${H}" fill="#3b3b3b"/><rect x="80" y="60" width="1040" height="300" rx="30" fill="#bfe3f2"/>
<rect x="0" y="380" width="${W}" height="370" fill="${color}"/><circle cx="420" cy="520" r="140" fill="none" stroke="#111" stroke-width="34"/>
<circle cx="420" cy="520" r="30" fill="#111"/><rect x="650" y="440" width="380" height="120" rx="14" fill="#222"/>
<circle cx="740" cy="500" r="40" fill="#0f3d2e"/><circle cx="900" cy="500" r="40" fill="#0f3d2e"/>${label("Cabine")}`, "#3b3b3b");
const tyres = (crawler) => svg(`<rect y="560" width="${W}" height="190" fill="#c9a66b"/>
${crawler ? `${tracks(120, 330, 960)}${tracks(120, 430, 960)}${label("Chenilles")}`
  : `${[300, 650, 1000].map((x) => `<circle cx="${x}" cy="420" r="160" fill="#1d1d1d"/>${Array.from({ length: 16 }, (_, i) => `<rect x="${x - 10}" y="262" width="20" height="34" fill="#3a3a3a" transform="rotate(${i * 22.5} ${x} 420)"/>`).join("")}<circle cx="${x}" cy="420" r="80" fill="#a7adb3"/><circle cx="${x}" cy="420" r="22" fill="#555"/>`).join("")}${label("Pneus")}`}`);
const meter = (value, unit) => svg(`
<rect width="${W}" height="${H}" fill="#1f1f1f"/><circle cx="600" cy="400" r="250" fill="#0b0b0b" stroke="#777" stroke-width="10"/>
${Array.from({ length: 11 }, (_, i) => `<rect x="596" y="170" width="8" height="40" fill="#eee" transform="rotate(${-135 + i * 27} 600 400)"/>`).join("")}
<rect x="594" y="230" width="12" height="180" fill="#e63b2e" transform="rotate(40 600 400)"/><circle cx="600" cy="400" r="22" fill="#ddd"/>
<rect x="440" y="500" width="320" height="70" rx="8" fill="#9fd4a8"/><text x="600" y="548" text-anchor="middle" font-family="Courier New" font-size="44" font-weight="700" fill="#111">${value} ${unit}</text>
${label("Compteur")}`, "#1f1f1f");

async function upload(token, content) {
  const uploadUrl = await client.mutation(api.trucks.generateUploadUrl, { token });
  const response = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/svg+xml" }, body: content });
  return (await response.json()).storageId;
}
const photosFor = (token, { color, category, vehicleClass, meter: value }) => {
  const unit = vehicleClass === "machine" ? "h" : "km";
  return Promise.all([exterior(color, category), cabin(color), tyres(category === "pelle"), meter(value.toLocaleString("fr-FR"), unit)].map((content) => upload(token, content)));
};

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
