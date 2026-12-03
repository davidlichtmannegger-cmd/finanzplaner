// Erzeugt die App-Symbole (schwarzer Grund, lila „A“) ohne Zusatzpakete: node tools/icons-bauen.js
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const AUS = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(AUS, { recursive: true });

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => (Array.from(buf).reduce((c, b) => CRC[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function block(art, daten) {
  const laenge = Buffer.alloc(4);
  laenge.writeUInt32BE(daten.length);
  const mitArt = Buffer.concat([Buffer.from(art, "ascii"), daten]);
  const pruef = Buffer.alloc(4);
  pruef.writeUInt32BE(crc32(mitArt));
  return Buffer.concat([laenge, mitArt, pruef]);
}

function png(groesse, rgba) {
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(groesse, 0);
  kopf.writeUInt32BE(groesse, 4);
  kopf[8] = 8;
  kopf[9] = 6;
  const roh = Buffer.alloc((groesse * 4 + 1) * groesse);
  for (let y = 0; y < groesse; y++) rgba.copy(roh, y * (groesse * 4 + 1) + 1, y * groesse * 4, (y + 1) * groesse * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    block("IHDR", kopf),
    block("IDAT", zlib.deflateSync(roh, { level: 9 })),
    block("IEND", Buffer.alloc(0)),
  ]);
}

function abstand(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

const STRICHE = [[0.5, 0.2, 0.28, 0.8], [0.5, 0.2, 0.72, 0.8], [0.36, 0.6, 0.64, 0.6]];

function zeichnen(groesse, massstab) {
  const bild = Buffer.alloc(groesse * groesse * 4);
  const halb = 0.05 * massstab;
  for (let y = 0; y < groesse; y++) {
    for (let x = 0; x < groesse; x++) {
      const px = (x + 0.5) / groesse;
      const py = (y + 0.5) / groesse;
      const naechster = Math.min(...STRICHE.map(([ax, ay, bx, by]) => abstand(
        (px - 0.5) / massstab + 0.5, (py - 0.5) / massstab + 0.5, ax, ay, bx, by)));
      const deckung = Math.max(0, Math.min(1, (halb / massstab - naechster) * groesse / 1.2 + 0.5));
      const i = (y * groesse + x) * 4;
      bild[i] = 11 + (167 - 11) * deckung;
      bild[i + 1] = 11 + (139 - 11) * deckung;
      bild[i + 2] = 12 + (250 - 12) * deckung;
      bild[i + 3] = 255;
    }
  }
  return bild;
}

for (const [name, groesse, massstab] of [["icon-192.png", 192, 1], ["icon-512.png", 512, 1], ["apple-touch-icon.png", 180, 1], ["maskable-512.png", 512, 0.8]]) {
  fs.writeFileSync(path.join(AUS, name), png(groesse, zeichnen(groesse, massstab)));
  console.log(`${name} geschrieben`);
}
