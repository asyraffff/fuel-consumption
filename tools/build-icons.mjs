// Draws the Fuel Log logo (a fuel gauge whose needle is a drop of petrol) as SVG files.
//
// Usage:  node tools/build-icons.mjs
//
// Writes icons/icon.svg (rounded corners, used inside the app and as the browser tab icon) and icons/icon-full.svg
// (square, drawn smaller so phones can crop it to any shape). The PNGs in icons/ are exports of these two:
//   icon.svg       -> icon-192-v2.png, icon-512-v2.png
//   icon-full.svg  -> icon-maskable-512-v2.png, apple-touch-icon-v2.png (180 px)
// If the logo changes again, give the PNGs a new number (-v3) here, in index.html, manifest.webmanifest, sw.js and js/app.js:
// phones with the app installed only fetch a new icon when its file name changes.
import { writeFileSync } from 'node:fs';

const YELLOW = '#ffc629', PETROL = '#0b2e38', RED = '#ff6b57', WHITE = '#ffffff';
const CX = 256, CY = 276, R = 162, STROKE = 50;
const at = deg => { const a = (deg - 90) * Math.PI / 180; return `${(CX + R * Math.cos(a)).toFixed(1)} ${(CY + R * Math.sin(a)).toFixed(1)}`; };
const arc = (from, to, colour) => `<path d="M${at(from)} A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)}" fill="none" stroke="${colour}" stroke-width="${STROKE}" stroke-linecap="round"/>`;
const drop = `<path d="M0 -146 C17 -96 62 -46 62 0 A62 62 0 1 1 -62 0 C-62 -46 -17 -96 0 -146Z" transform="translate(${CX - 4} ${CY + 14}) rotate(38)" fill="${WHITE}"/>`;
const mark = arc(-120, 120, YELLOW) + arc(-120, -90, RED) + drop;
const svg = (corner, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${corner}" fill="${PETROL}"/>` +
  `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${mark}</g></svg>\n`;

const out = new URL('../icons/', import.meta.url);
writeFileSync(new URL('icon.svg', out), svg(116, 1));
writeFileSync(new URL('icon-full.svg', out), svg(0, 0.82));
console.log('Wrote icons/icon.svg and icons/icon-full.svg');
