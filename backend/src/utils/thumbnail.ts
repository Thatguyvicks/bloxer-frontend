/**
 * Deterministic SVG thumbnails for games that were published without an image.
 * Data URIs keep the API self-contained (no storage/CDN dependency) and render
 * identically on web and inside the Capacitor WebView.
 */
/**
 * Bloxer's identity is monochrome, so generated art uses only black, white and
 * grey. Each entry is [background, mid tone, highlight].
 */
const PALETTES = [
  ['#050505', '#3a3a3a', '#f2f2f2'],
  ['#0b0b0b', '#4a4a4a', '#ffffff'],
  ['#111111', '#525252', '#e5e5e5'],
  ['#161616', '#5c5c5c', '#fafafa'],
  ['#0d0d0d', '#444444', '#d4d4d4'],
  ['#1a1a1a', '#666666', '#ffffff'],
  ['#080808', '#383838', '#ededed'],
  ['#000000', '#2e2e2e', '#f5f5f5'],
];

function hash(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0;
  }
  return result;
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function fallbackThumbnail(title: string, category = 'Game'): string {
  const seed = hash(`${title}:${category}`);
  const [dark, mid, light] = PALETTES[seed % PALETTES.length]!;
  const safeTitle = escapeXml(title.slice(0, 34));
  const safeCategory = escapeXml(category.slice(0, 22).toUpperCase());
  const tilt = (seed % 20) - 10;
  const shapes = Array.from({ length: 5 }, (_, index) => {
    const size = 60 + ((seed >> (index * 3)) % 150);
    const x = 70 + ((seed >> (index * 4)) % 500);
    const y = 40 + ((seed >> (index * 2)) % 260);
    const opacity = 0.06 + (index % 3) * 0.04;
    return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${Math.round(size * 0.18)}" fill="#fff" opacity="${opacity.toFixed(2)}" transform="rotate(${tilt + index * 7} ${x + size / 2} ${y + size / 2})"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></linearGradient>
<radialGradient id="glow" cx="0.8" cy="0.15" r="0.9"><stop stop-color="${light}" stop-opacity="0.55"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="640" height="360" fill="url(#bg)"/>
<rect width="640" height="360" fill="url(#glow)"/>
${shapes}
<circle cx="544" cy="74" r="44" fill="${light}" opacity="0.32"/>
<circle cx="544" cy="74" r="66" fill="none" stroke="${light}" stroke-opacity="0.22" stroke-width="3"/>
<rect x="32" y="236" width="${Math.min(300, 22 + safeCategory.length * 13)}" height="30" rx="15" fill="#fff" opacity="0.14"/>
<text x="48" y="257" fill="#fff" fill-opacity="0.85" font-family="sans-serif" font-size="15" font-weight="700" letter-spacing="1.5">${safeCategory}</text>
<text x="32" y="312" fill="#fff" font-family="sans-serif" font-size="34" font-weight="800">${safeTitle}</text>
<g transform="translate(584 312)"><circle r="22" fill="#fff" opacity="0.9"/><path d="M-5 -9 L10 0 L-5 9 Z" fill="${dark}"/></g>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
