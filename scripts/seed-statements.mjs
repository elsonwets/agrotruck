// Données de démonstration des bilans pour une base Convex LOCALE jetable : transports livrés, locations et ventes
// conclues de juillet à décembre 2026, un contrat en cours, un annulé, un sans prix convenu, et un compte à trois
// profils (Fatu Sambú : transporteuse, cliente et propriétaire).
// À lancer après les autres seeds (comptes de test) et scripts/seed-marketplace.mjs. Une seule fois : relancé, il
// s'arrête si les contrats de démonstration existent déjà.
//
//   node scripts/seed-statements.mjs
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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
const root = fileURLToPath(new URL("..", import.meta.url));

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

const admin = await login("+245 955 000 001", "123456");
const aminata = await login("+245 955 000 002", "111111"); // cliente (coopérative)
const mamadu = await login("+245 955 000 003", "222222"); // transporteur (flotte)
const braima = await login("+245 955 000 005", "730291"); // propriétaire
const fatu = await signupOrLogin({
  role: "transporter", phone: "+245 955 000 006", pin: "584027", displayName: "Fatu Sambú", companyName: "Sambú Transportes e Locações",
  vehicleCategories: ["camionnette"], workZones: ["bissau", "biombo", "cacheu"],
});
for (const profile of ["producer", "owner"]) await client.mutation(api.users.addProfile, { token: fatu, profile, mainZone: "bissau", ownerZones: ["bissau", "biombo"] });

if ((await client.query(api.statements.mine, { token: fatu })).lines.length) {
  console.log("Contrats de démonstration déjà présents : rien à faire.");
  process.exit(0);
}

const day = (iso) => Date.parse(`${iso}T15:00:00Z`);
const backdated = { missions: [], deals: [] };

// --- Transports livrés ---
async function transport({ by, carrier, price, at, pickupZone = "bafata", dropoffZone = "bissau", vehicleCategory = "camion", product = "cashew", sacks = 200, deliver = true }) {
  const missionId = await client.mutation(api.missions.create, {
    token: by, vehicleCategory, pickupZone, pickupLocation: "Entrepôt", dropoffZone, dropoffLocation: "Marché", productType: product,
    quantitySacks: sacks, neededFrom: "2026-12-20", comment: "",
  });
  const offerId = await client.mutation(api.offers.send, { token: carrier, missionId, price, message: "" });
  await client.mutation(api.offers.choose, { token: by, offerId });
  if (deliver) {
    await client.mutation(api.missions.act, { token: carrier, missionId, action: "loaded" });
    await client.mutation(api.missions.act, { token: carrier, missionId, action: "delivered" });
  }
  backdated.missions.push({ id: missionId, at: day(at) });
  return missionId;
}
await transport({ by: aminata, carrier: mamadu, price: 420000, at: "2026-07-08" });
await transport({ by: aminata, carrier: mamadu, price: 450000, at: "2026-08-19" });
await transport({ by: aminata, carrier: mamadu, price: 380000, at: "2026-09-25", product: "rice" });
await transport({ by: aminata, carrier: mamadu, price: 520000, at: "2026-10-14" });
await transport({ by: aminata, carrier: mamadu, price: 470000, at: "2026-11-21" });
await transport({ by: aminata, carrier: mamadu, price: 490000, at: "2026-12-04" });
await transport({ by: aminata, carrier: mamadu, price: 300000, at: "2026-12-10", deliver: false }); // en cours
// Fatu transporte pour Aminata (camionnette, région de Bissau) et fait transporter ses propres récoltes par Mamadu.
await transport({ by: aminata, carrier: fatu, price: 95000, at: "2026-10-03", pickupZone: "bissau", dropoffZone: "biombo", vehicleCategory: "camionnette", product: "other", sacks: 40 });
await transport({ by: aminata, carrier: fatu, price: 110000, at: "2026-12-02", pickupZone: "bissau", dropoffZone: "biombo", vehicleCategory: "camionnette", product: "rice", sacks: 50 });
await transport({ by: fatu, carrier: mamadu, price: 260000, at: "2026-11-09", pickupZone: "oio", dropoffZone: "bissau" });

// --- Locations et ventes conclues ---
const photos = async (token, color) => Promise.all(["Extérieur", "Cabine", "Pneus"].map(async (label) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750"><rect width="1200" height="750" fill="#cfe8f5"/><rect y="520" width="1200" height="230" fill="#c9a66b"/><path d="M300 330 h360 l90 70 v110 h-450z" fill="${color}"/><circle cx="400" cy="515" r="55" fill="#222"/><circle cx="680" cy="515" r="55" fill="#222"/><text x="60" y="700" font-family="Arial" font-size="40" font-weight="700" fill="#0f3d2e">${label}</text></svg>`;
  const uploadUrl = await client.mutation(api.trucks.generateUploadUrl, { token });
  return (await (await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": "image/svg+xml" }, body: svg })).json()).storageId;
}));
const fatuListing = await client.mutation(api.trucks.create, {
  token: fatu, name: "Camionnette Mitsubishi L200 à louer", category: "camionnette", vehicleClass: "truck", listingMode: "rental", brand: "Mitsubishi",
  capacityTons: 1, zone: "bissau", location: "Bissau, Bairro de Ajuda", serviceZones: ["bissau", "biombo"], goods: ["Riz", "Légumes"], availability: "available",
  description: "Pick-up 4x4 pour livraisons autour de Bissau.", photoIds: await photos(fatu, "#7a5c2e"), condition: "good", year: 2016, meter: 186000, priceDay: 35000,
});
const braimaListings = await client.query(api.trucks.mine, { token: braima, scope: "marketplace" });
const listing = (name) => braimaListings.find((truck) => truck.name.startsWith(name))?._id;

async function deal({ truckId, by, phone, name, at, agreed, status = "closed", kind = "rental" }) {
  if (!truckId) return;
  const created = await client.mutation(api.gateway.createDeal, { ...gateway,
    truckId, clientName: name, clientPhone: phone, ...(by ? { token: by } : {}), ...(kind === "rental" ? { startDate: "2027-01-10", endDate: "2027-01-14" } : {}),
    message: "Demande de démonstration",
  });
  if (!created.ok) throw new Error(`demande ${name} : ${created.error}`);
  const { items } = await client.query(api.deals.adminList, { token: admin });
  const request = items.find((item) => item.truckId === truckId && item.clientPhone === phone && item.status !== "closed");
  const steps = status === "cancelled" ? ["contacted", "cancelled"] : status === "contract_ready" ? ["contacted", "contract_ready"] : ["contacted", "contract_ready", "closed"];
  for (const step of steps) await client.mutation(api.deals.adminUpdate, { token: admin, requestId: request._id, status: step, ...(agreed === undefined ? {} : { agreedPrice: agreed }) });
  backdated.deals.push({ id: request._id, at: day(at) });
}
await deal({ truckId: listing("Pelle hydraulique"), by: aminata, phone: "+245 955 000 002", name: "Aminata Baldé", at: "2026-08-05", agreed: 1000000 });
await deal({ truckId: listing("Moissonneuse"), by: aminata, phone: "+245 955 000 002", name: "Aminata Baldé", at: "2026-11-28", agreed: 900000 });
await deal({ truckId: listing("Tracteur Massey Ferguson 375"), by: fatu, phone: "+245 955 000 006", name: "Fatu Sambú", at: "2026-09-12", agreed: 14000000, kind: "sale" });
await deal({ truckId: listing("Camion benne Isuzu"), phone: "+245 977 888 999", name: "Ussumane Sanhá", at: "2026-10-22", agreed: 20500000, kind: "sale" });
await deal({ truckId: listing("Chargeuse Komatsu"), phone: "+245 966 444 555", name: "Construções Bafatá", at: "2026-12-06", agreed: undefined, kind: "sale" }); // conclue sans prix : signalée
await deal({ truckId: listing("Camion Mercedes"), by: fatu, phone: "+245 955 000 006", name: "Fatu Sambú", at: "2026-12-09", agreed: 340000, status: "contract_ready" }); // en cours
await deal({ truckId: fatuListing, by: aminata, phone: "+245 955 000 002", name: "Aminata Baldé", at: "2026-11-15", agreed: 175000 });
await deal({ truckId: fatuListing, phone: "+245 966 777 111", name: "Mário Có", at: "2026-12-08", agreed: 140000, status: "cancelled" });

// --- Dates réparties sur plusieurs mois (mutation interne, base locale seulement) ---
const run = spawnSync(process.execPath, [`${root}node_modules/convex/bin/main.js`, "run", "devSeed:backdate", JSON.stringify(backdated)], { cwd: root, encoding: "utf8" });
// Sous Windows, Node peut planter en quittant après une commande réussie : on juge sur la réponse affichée.
if (!/"missions":\s*\d+/.test(run.stdout)) throw new Error(run.stderr || run.stdout);
console.log("seed bilans ok", { transports: backdated.missions.length, locationsVentes: backdated.deals.length });
