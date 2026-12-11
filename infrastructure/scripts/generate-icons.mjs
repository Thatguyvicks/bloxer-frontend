import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas(width, height) {
  return { width, height, data: Buffer.alloc(width * height * 4) };
}

function setPixel(c, x, y, [r, g, b, a = 255]) {
  if (x < 0 || y < 0 || x >= c.width || y >= c.height) return;
  const i = (Math.floor(y) * c.width + Math.floor(x)) * 4;
  const alpha = a / 255;
  const dstA = c.data[i + 3] / 255;
  const outA = alpha + dstA * (1 - alpha);
  if (outA === 0) return;
  c.data[i] = Math.round((r * alpha + c.data[i] * dstA * (1 - alpha)) / outA);
  c.data[i + 1] = Math.round((g * alpha + c.data[i + 1] * dstA * (1 - alpha)) / outA);
  c.data[i + 2] = Math.round((b * alpha + c.data[i + 2] * dstA * (1 - alpha)) / outA);
  c.data[i + 3] = Math.round(outA * 255);
}

function roundedRect(c, x0, y0, w, h, radius, color) {
  const x1 = x0 + w;
  const y1 = y0 + h;
  for (let y = Math.floor(y0); y < y1; y++) {
    for (let x = Math.floor(x0); x < x1; x++) {
      const cx = Math.min(Math.max(x, x0 + radius), x1 - radius);
      const cy = Math.min(Math.max(y, y0 + radius), y1 - radius);
      if (Math.hypot(x - cx, y - cy) <= radius) setPixel(c, x, y, color);
    }
  }
}

function circle(c, cx, cy, r, color) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (Math.hypot(x - cx, y - cy) <= r) setPixel(c, x, y, color);
    }
  }
}

function gradientBackground(c, top, bottom) {
  for (let y = 0; y < c.height; y++) {
    const t = y / (c.height - 1);
    const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
    const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
    const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
    for (let x = 0; x < c.width; x++) setPixel(c, x, y, [r, g, b, 255]);
  }
}

function drawLogo(c, cx, cy, size, alpha = 255) {
  const s = size;
  const white = [255, 255, 255, alpha];
  const grey = [196, 196, 196, alpha];
  const ink = [18, 18, 18, alpha];
  // Ground shadow.
  roundedRect(c, cx - s * 0.42, cy + s * 0.34, s * 0.84, s * 0.08, s * 0.04, [255, 255, 255, Math.round(alpha * 0.16)]);
  // Blocky Kenney-style character (left).
  const ux = cx - s * 0.18;
  roundedRect(c, ux - s * 0.13, cy - s * 0.34, s * 0.26, s * 0.24, s * 0.05, white); // head
  roundedRect(c, ux - s * 0.07, cy - s * 0.27, s * 0.04, s * 0.05, s * 0.01, ink); // eyes
  roundedRect(c, ux + s * 0.03, cy - s * 0.27, s * 0.04, s * 0.05, s * 0.01, ink);
  roundedRect(c, ux - s * 0.14, cy - s * 0.08, s * 0.28, s * 0.26, s * 0.04, white); // torso
  roundedRect(c, ux - s * 0.13, cy + s * 0.16, s * 0.10, s * 0.20, s * 0.03, grey); // legs
  roundedRect(c, ux + s * 0.03, cy + s * 0.16, s * 0.10, s * 0.20, s * 0.03, grey);
  roundedRect(c, ux + s * 0.12, cy - s * 0.06, s * 0.18, s * 0.08, s * 0.03, white); // punching arm
  // Cube being hit (right).
  const bx = cx + s * 0.30;
  const by = cy - s * 0.10;
  const bs = s * 0.30;
  roundedRect(c, bx, by, bs, bs, s * 0.04, grey);
  roundedRect(c, bx + bs * 0.47, by, bs * 0.06, bs, s * 0.01, ink);
  roundedRect(c, bx, by + bs * 0.47, bs, bs * 0.06, s * 0.01, ink);
  // Impact spark.
  circle(c, bx + bs * 0.5, by - s * 0.03, s * 0.035, white);
  circle(c, bx + bs * 0.5, by - s * 0.03, s * 0.015, ink);
}

function writeIcon(size, file, maskable = false) {
  const c = createCanvas(size, size);
  const pad = maskable ? 0 : size * 0.06;
  const radius = maskable ? 0 : size * 0.22;
  if (maskable) gradientBackground(c, [0, 0, 0], [42, 42, 42]);
  else roundedRect(c, pad, pad, size - pad * 2, size - pad * 2, radius, [10, 10, 10, 255]);
  // inner gradient panel
  const inner = createCanvas(size, size);
  gradientBackground(inner, [20, 20, 20], [52, 52, 52]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.min(Math.max(x, pad + radius), size - pad - radius);
      const cy = Math.min(Math.max(y, pad + radius), size - pad - radius);
      const inside = maskable || Math.hypot(x - cx, y - cy) <= radius;
      if (inside) {
        const i = (y * size + x) * 4;
        setPixel(c, x, y, [inner.data[i], inner.data[i + 1], inner.data[i + 2], 255]);
      }
    }
  }
  drawLogo(c, size / 2, size / 2 + (maskable ? 0 : size * 0.01), size * (maskable ? 0.52 : 0.56));
  fs.writeFileSync(file, encodePng(size, size, c.data));
  console.log('wrote', path.relative(root, file), `${size}x${size}`);
}

function writeSplash(size, file) {
  const c = createCanvas(size, size);
  gradientBackground(c, [0, 0, 0], [38, 38, 38]);
  circle(c, size * 0.8, size * 0.2, size * 0.3, [255, 255, 255, 22]);
  circle(c, size * 0.2, size * 0.85, size * 0.24, [255, 255, 255, 14]);
  drawLogo(c, size / 2, size * 0.47, size * 0.18);
  // block wordmark
  const barW = size * 0.055;
  const gap = size * 0.022;
  const totalW = barW * 5 + gap * 4;
  const startX = size / 2 - totalW / 2;
  const baseY = size * 0.6;
  const bars = [0.9, 0.55, 0.7, 0.45, 0.62];
  bars.forEach((hFactor, i) => {
    roundedRect(c, startX + i * (barW + gap), baseY - size * 0.055 * hFactor, barW, size * 0.055 * hFactor, barW * 0.28, [255, 255, 255, 230]);
  });
  fs.writeFileSync(file, encodePng(size, size, c.data));
  console.log('wrote', path.relative(root, file), `${size}x${size}`);
}

const iconsDir = path.join(root, 'frontend/public/icons');
fs.mkdirSync(iconsDir, { recursive: true });
writeIcon(192, path.join(iconsDir, 'icon-192.png'));
writeIcon(512, path.join(iconsDir, 'icon-512.png'));
writeIcon(512, path.join(iconsDir, 'maskable-512.png'), true);
writeIcon(180, path.join(iconsDir, 'apple-touch-icon.png'));
writeIcon(64, path.join(iconsDir, 'favicon-64.png'));
writeIcon(1024, path.join(iconsDir, 'icon-1024.png'));
writeSplash(1920, path.join(iconsDir, 'splash.png'));

// Capacitor's Android template ships placeholder launcher artwork. Generate
// density-specific legacy icons plus the foreground layer used by Android's
// adaptive launcher icon, which is referenced by the app manifest.
const androidRes = path.join(root, 'frontend/android/app/src/main/res');
const launcherDensities = [
  ['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192],
];
for (const [density, size] of launcherDensities) {
  const dir = path.join(androidRes, `mipmap-${density}`);
  fs.mkdirSync(dir, { recursive: true });
  writeIcon(size, path.join(dir, 'ic_launcher.png'));
  writeIcon(size, path.join(dir, 'ic_launcher_round.png'));
  const foregroundSize = Math.round(size * 2.25);
  const foreground = createCanvas(foregroundSize, foregroundSize);
  drawLogo(foreground, foregroundSize / 2, foregroundSize / 2, foregroundSize * 0.55);
  fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), encodePng(foregroundSize, foregroundSize, foreground.data));
}
fs.writeFileSync(path.join(androidRes, 'values/ic_launcher_background.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#000000</color>\n</resources>\n');

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0a0a0a"/><g fill="#fff"><rect x="14" y="16" width="12" height="11" rx="2"/><rect x="15" y="29" width="12" height="13" rx="2"/><rect x="16" y="44" width="4" height="7" rx="1"/><rect x="22" y="44" width="4" height="7" rx="1"/><rect x="26" y="30" width="8" height="4" rx="1"/></g><rect x="36" y="26" width="16" height="16" rx="2" fill="#b4b4b4"/><path d="M44 26v16M36 34h16" stroke="#141414" stroke-width="1.4"/><circle cx="44" cy="23" r="2.5" fill="#fff"/></svg>`;
fs.writeFileSync(path.join(root, 'frontend/public/favicon.svg'), faviconSvg);

const manifest = {
  name: 'Bloxer — Play. Create. Connect.',
  short_name: 'Bloxer',
  description: 'A creator-first multiplayer gaming platform. Build worlds with the Bloxer Studio and play with friends.',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'any',
  background_color: '#000000',
  theme_color: '#000000',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
fs.writeFileSync(path.join(root, 'frontend/public/manifest.webmanifest'), JSON.stringify(manifest, null, 2));
console.log('icons generated');
