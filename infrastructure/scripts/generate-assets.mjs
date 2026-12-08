import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const packs = path.join(root, 'backend/assets/packs');
const essential = path.join(packs, 'essential');
const expansion = path.join(packs, 'expansion');
fs.rmSync(packs, { recursive: true, force: true });
fs.mkdirSync(path.join(essential, 'models'), { recursive: true });
fs.mkdirSync(path.join(essential, 'textures'), { recursive: true });
fs.mkdirSync(path.join(essential, 'audio'), { recursive: true });
fs.mkdirSync(path.join(essential, 'config'), { recursive: true });
fs.mkdirSync(path.join(expansion, 'textures'), { recursive: true });
fs.mkdirSync(path.join(expansion, 'audio'), { recursive: true });

// ---------- PNG encoder (textures) ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const tb = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tb, data])));
  return Buffer.concat([len, tb, data, crc]);
};
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function texture(name, base, variance, seed, tile = 4) {
  const size = 64;
  const data = Buffer.alloc(size * size * 4);
  const rnd = seeded(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (rnd() - 0.5) * variance;
      const grid = ((x + y) % tile === 0 ? 8 : 0) + (x % tile === 0 ? 6 : 0);
      data[i] = Math.max(0, Math.min(255, base[0] + n + grid));
      data[i + 1] = Math.max(0, Math.min(255, base[1] + n + grid));
      data[i + 2] = Math.max(0, Math.min(255, base[2] + n + grid));
      data[i + 3] = 255;
    }
  }
  return encodePng(size, size, data);
}

const textures = {
  'textures/grass.png': texture('grass', [74, 142, 78], 46, 11, 6),
  'textures/sand.png': texture('sand', [205, 176, 118], 30, 23, 5),
  'textures/wood.png': texture('wood', [146, 99, 58], 24, 37, 4),
  'textures/metal.png': texture('metal', [132, 142, 156], 22, 41, 8),
  'textures/concrete.png': texture('concrete', [130, 130, 136], 20, 53, 7),
  'textures/snow.png': texture('snow', [226, 236, 248], 12, 67, 9),
};
for (const [rel, buf] of Object.entries(textures)) {
  const target = rel.includes('snow') ? expansion : essential;
  fs.writeFileSync(path.join(target, rel), buf);
}

// ---------- WAV audio (original procedural cues) ----------
function wav(samples, sampleRate = 22050) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(s * 32767))), i * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function tone({ seconds = 0.5, from = 440, to = 440, decay = 3, volume = 0.4, harmonics = 1, noise = 0, seed = 1 }) {
  const rate = 22050;
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  const rnd = seeded(seed);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const p = i / n;
    const freq = from + (to - from) * p;
    phase += (2 * Math.PI * freq) / rate;
    let s = 0;
    for (let h = 1; h <= harmonics; h++) s += Math.sin(phase * h) / h;
    s *= Math.exp(-decay * t);
    if (noise) s += (rnd() - 0.5) * noise * Math.exp(-decay * 4 * t);
    out[i] = s * volume;
  }
  return out;
}

const audio = {
  'audio/footstep.wav': wav(tone({ seconds: 0.12, from: 160, to: 90, decay: 26, volume: 0.55, noise: 0.7 })),
  'audio/jump.wav': wav(tone({ seconds: 0.28, from: 320, to: 660, decay: 9, volume: 0.4, harmonics: 2 })),
  'audio/coin.wav': wav(tone({ seconds: 0.32, from: 880, to: 1320, decay: 7, volume: 0.35, harmonics: 3, seed: 5 })),
  'audio/click.wav': wav(tone({ seconds: 0.06, from: 1400, to: 900, decay: 45, volume: 0.3, harmonics: 2 })),
};
for (const [rel, buf] of Object.entries(audio)) fs.writeFileSync(path.join(essential, rel), buf);

const ambient = new Float32Array(22050 * 4);
for (let i = 0; i < ambient.length; i++) {
  const t = i / 22050;
  ambient[i] =
    0.08 * Math.sin(2 * Math.PI * 110 * t) +
    0.05 * Math.sin(2 * Math.PI * 164.8 * t) +
    0.035 * Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(t * 0.5));
}
fs.writeFileSync(path.join(essential, 'audio/ambient.wav'), wav(ambient));

const expansionMusic = new Float32Array(22050 * 6);
for (let i = 0; i < expansionMusic.length; i++) {
  const t = i / 22050;
  const step = Math.floor(t / 0.5) % 4;
  const freqs = [261.6, 329.6, 392, 523.2];
  expansionMusic[i] = 0.09 * Math.sin(2 * Math.PI * freqs[step] * t) * (0.5 + 0.5 * Math.exp(-(t % 0.5) * 3));
}
fs.writeFileSync(path.join(expansion, 'audio/loops.wav'), wav(expansionMusic));

// ---------- Minimal GLB boxes (real glTF binary) ----------
function boxGlb(w, h, d) {
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  const faces = [
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((face, fi) => {
    face.v.forEach((v) => {
      positions.push(...v);
      normals.push(...face.n);
    });
    const o = fi * 4;
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const posBuf = Buffer.alloc(positions.length * 4);
  positions.forEach((v, i) => posBuf.writeFloatLE(v, i * 4));
  const normBuf = Buffer.alloc(normals.length * 4);
  normals.forEach((v, i) => normBuf.writeFloatLE(v, i * 4));
  const idxBuf = Buffer.alloc(indices.length * 2);
  indices.forEach((v, i) => idxBuf.writeUInt16LE(v, i * 2));
  const bin = Buffer.concat([posBuf, normBuf, idxBuf]);
  const gltf = {
    asset: { version: '2.0', generator: 'Bloxer procedural exporter' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'BloxerBox' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.1, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: posBuf.length, byteLength: normBuf.length, target: 34962 },
      { buffer: 0, byteOffset: posBuf.length + normBuf.length, byteLength: idxBuf.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: [-hx, -hy, -hz], max: [hx, hy, hz] },
      { bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  };
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  while (jsonBuf.length % 4 !== 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' ')]);
  let binBuf = bin;
  while (binBuf.length % 4 !== 0) binBuf = Buffer.concat([binBuf, Buffer.alloc(1)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
}

fs.writeFileSync(path.join(essential, 'models/crate.glb'), boxGlb(1, 1, 1));
fs.writeFileSync(path.join(essential, 'models/platform.glb'), boxGlb(4, 0.5, 4));
fs.writeFileSync(path.join(essential, 'models/character.glb'), boxGlb(1, 2, 0.6));

// ---------- Config / library manifests ----------
const { STOCK_ASSETS, INITIAL_SCENE, DEFAULT_WORLD, ANIMATION_NAMES, DEFAULT_WALLET_PACKAGES } = await import(
  path.join(root, 'shared/dist/index.js')
);

const engineConfig = {
  version: '1.0.0',
  generatedAt: new Date().toISOString(),
  quality: {
    low: { pixelRatio: 0.75, shadows: false, antialias: false, drawDistance: 90, maxRemotePlayers: 12 },
    medium: { pixelRatio: 1, shadows: true, shadowMap: 1024, antialias: true, drawDistance: 150, maxRemotePlayers: 20 },
    high: { pixelRatio: Math.min(2, 2), shadows: true, shadowMap: 2048, antialias: true, drawDistance: 260, maxRemotePlayers: 32 },
  },
  animations: ANIMATION_NAMES,
  defaultWorld: DEFAULT_WORLD,
  initialScene: INITIAL_SCENE,
  controls: {
    desktop: { forward: 'W', back: 'S', left: 'A', right: 'D', jump: 'Space', sprint: 'Shift', interact: 'E' },
    mobile: { joystick: true, jumpButton: true, cameraDrag: true },
  },
  currencyPackages: DEFAULT_WALLET_PACKAGES,
  stockLibraryVersion: '1.0.0',
};
fs.writeFileSync(path.join(essential, 'config/engine.json'), JSON.stringify(engineConfig, null, 2));
fs.writeFileSync(path.join(essential, 'config/stock-library.json'), JSON.stringify({ assets: STOCK_ASSETS }, null, 2));
fs.writeFileSync(path.join(essential, 'config/animation-presets.json'), JSON.stringify({ presets: ['idle', 'walk', 'run', 'jump'], fps: 30, note: 'Procedural joint animation presets used by the Bloxer player' }, null, 2));
fs.writeFileSync(path.join(essential, 'config/LICENSE.txt'), 'All Bloxer stock resources are original works generated for this platform and may be used inside Bloxer games. No third-party or copyrighted assets are included.\n');

fs.writeFileSync(
  path.join(essential, 'pack.json'),
  JSON.stringify({ id: 'essential', name: 'Bloxer Essentials', description: 'Engine configuration, characters, core textures, sounds and the stock model library needed to play and start creating.', essential: true }, null, 2),
);
fs.writeFileSync(
  path.join(expansion, 'pack.json'),
  JSON.stringify({ id: 'expansion', name: 'Creator Expansion', description: 'Optional extra textures, music loop and environment presets. Safe to download later.', essential: false }, null, 2),
);
fs.writeFileSync(
  path.join(expansion, 'textures/extra-patterns.png'),
  texture('pattern', [90, 70, 160], 36, 91, 3),
);

const total = (dir) => {
  let sum = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else sum += fs.statSync(p).size;
    }
  };
  walk(dir);
  return sum;
};
console.log('essential pack', (total(essential) / 1024).toFixed(1), 'KB');
console.log('expansion pack', (total(expansion) / 1024).toFixed(1), 'KB');
