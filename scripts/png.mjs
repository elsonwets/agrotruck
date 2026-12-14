// Photos de démonstration en PNG (les envois sont contrôlés : JPEG, PNG ou WebP seulement, audit H4). Encodeur PNG
// minimal (zlib de Node), sans dépendance : ciel, sol, silhouette du véhicule à sa couleur, roues.
import { deflateSync } from "node:zlib";

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buffer) => { let c = 0xffffffff; for (const byte of buffer) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
const hex = (color) => [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));

// kind : "truck" (caisse + cabine) ou "machine" (corps + grande roue) ; view : 0 extérieur, 1 cabine, 2 pneus, 3 compteur.
export function demoPhoto(color, kind = "truck", view = 0, width = 600, height = 375) {
  const [r, g, b] = hex(color);
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const inCircle = (x, y, cx, cy, radius) => (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      let pixel = y < height * 0.7 ? [207, 232, 245] : [201, 166, 107]; // ciel, sol
      if (view === 1) pixel = y < height * 0.5 ? [191, 227, 242] : [r, g, b]; // cabine : pare-brise et tableau de bord
      else if (view === 2) { for (const cx of [150, 300, 450]) if (inCircle(x, y, cx, height * 0.55, 80)) pixel = inCircle(x, y, cx, height * 0.55, 40) ? [167, 173, 179] : [29, 29, 29]; }
      else if (view === 3) { pixel = [31, 31, 31]; if (inCircle(x, y, width / 2, height / 2, 130)) pixel = inCircle(x, y, width / 2, height / 2, 120) ? [11, 11, 11] : [119, 119, 119]; }
      else {
        const body = kind === "machine" ? x > 180 && x < 400 && y > 150 && y < 250 : x > 90 && x < 380 && y > 110 && y < 250;
        const cab = kind === "machine" ? x > 300 && x < 390 && y > 90 && y < 170 : x > 380 && x < 500 && y > 150 && y < 250;
        if (body) pixel = kind === "machine" ? [r, g, b] : [233, 228, 216];
        if (cab) pixel = [r, g, b];
        const wheels = kind === "machine" ? [[220, 260, 40], [360, 245, 60]] : [[150, 262, 30], [230, 262, 30], [450, 262, 30]];
        for (const [cx, cy, radius] of wheels) if (inCircle(x, y, cx, cy, radius)) pixel = inCircle(x, y, cx, cy, radius / 2) ? [154, 160, 166] : [34, 34, 34];
      }
      raw.set(pixel, y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2; // 8 bits, RVB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
