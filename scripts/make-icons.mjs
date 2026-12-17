/**
 * Generates PNG app icons without any external dependencies.
 * Usage: node scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS_DIR = join(ROOT, 'icons');

/* ------------------------------ PNG encoding ------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // no filter
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------- Scene math ------------------------------- */

const inRoundedRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  if (x >= x0 + r && x <= x1 - r) return true;
  if (y >= y0 + r && y <= y1 - r) return true;
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const BG_A = hex('#6366f1');
const BG_B = hex('#4338ca');
const BODY = hex('#ffffff');
const DISPLAY = hex('#312e81');
const KEYS = hex('#6366f1');
const EQUALS = hex('#4f46e5');

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Color at normalized point (x, y) in [0, 1].
 * @param {number} x @param {number} y
 * @param {{ rounded: boolean }} opts
 * @returns {[number, number, number, number] | null}
 */
function sampleScene(x, y, { rounded }) {
  if (rounded && !inRoundedRect(x, y, 0, 0, 1, 1, 0.225)) return null;

  // Diagonal gradient background
  const t = Math.min(1, Math.max(0, (x + y) / 2));
  const bg = [
    lerp(BG_A[0], BG_B[0], t),
    lerp(BG_A[1], BG_B[1], t),
    lerp(BG_A[2], BG_B[2], t),
  ];

  // Soft highlight in the top-left
  const d = Math.hypot(x - 0.18, y - 0.12);
  const glow = Math.max(0, 1 - d / 0.75) * 0.16;
  const base = [
    lerp(bg[0], 255, glow),
    lerp(bg[1], 255, glow),
    lerp(bg[2], 255, glow),
  ];

  // Calculator body
  if (inRoundedRect(x, y, 0.27, 0.17, 0.73, 0.83, 0.075)) {
    // Display
    if (inRoundedRect(x, y, 0.325, 0.235, 0.675, 0.365, 0.032)) {
      return [...DISPLAY, 255];
    }
    // Keypad: 2 columns x 2 rows
    const keys = [
      [0.335, 0.425, 0.475, 0.535],
      [0.525, 0.425, 0.665, 0.535],
      [0.335, 0.585, 0.475, 0.695],
      [0.525, 0.585, 0.665, 0.695],
    ];
    for (let i = 0; i < keys.length; i += 1) {
      const [x0, y0, x1, y1] = keys[i];
      if (inRoundedRect(x, y, x0, y0, x1, y1, 0.028)) {
        return [...(i === 3 ? EQUALS : KEYS), 255];
      }
    }
    return [...BODY, 255];
  }

  return [...base, 255];
}

/** Render one icon with 4x4 supersampling for smooth edges. */
function renderIcon(size, { rounded }) {
  const pixels = Buffer.alloc(size * size * 4);
  const SS = 4;
  const inv = 1 / (SS * SS);

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          const c = sampleScene(x, y, { rounded });
          if (!c) continue;
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }

      const alpha = a * inv;
      const idx = (py * size + px) * 4;
      if (alpha > 0) {
        pixels[idx] = Math.round(r / a);
        pixels[idx + 1] = Math.round(g / a);
        pixels[idx + 2] = Math.round(b / a);
        pixels[idx + 3] = Math.round(alpha);
      }
    }
  }

  return encodePng(size, size, pixels);
}

/* --------------------------------- Output --------------------------------- */

mkdirSync(ICONS_DIR, { recursive: true });

const targets = [
  { dir: ICONS_DIR, file: 'icon-192.png', size: 192, rounded: true },
  { dir: ICONS_DIR, file: 'icon-512.png', size: 512, rounded: true },
  { dir: ICONS_DIR, file: 'icon-maskable-512.png', size: 512, rounded: false },
  { dir: ICONS_DIR, file: 'apple-touch-icon.png', size: 180, rounded: false },
  // Android launcher icons (legacy densities; API 26+ uses the adaptive icon XML)
  { dir: join(ROOT, 'android/app/src/main/res/mipmap-mdpi'), file: 'ic_launcher.png', size: 48, rounded: true },
  { dir: join(ROOT, 'android/app/src/main/res/mipmap-hdpi'), file: 'ic_launcher.png', size: 72, rounded: true },
  { dir: join(ROOT, 'android/app/src/main/res/mipmap-xhdpi'), file: 'ic_launcher.png', size: 96, rounded: true },
  { dir: join(ROOT, 'android/app/src/main/res/mipmap-xxhdpi'), file: 'ic_launcher.png', size: 144, rounded: true },
  { dir: join(ROOT, 'android/app/src/main/res/mipmap-xxxhdpi'), file: 'ic_launcher.png', size: 192, rounded: true },
];

for (const { dir, file, size, rounded } of targets) {
  mkdirSync(dir, { recursive: true });
  const png = renderIcon(size, { rounded });
  const outPath = join(dir, file);
  writeFileSync(outPath, png);
  console.log(`wrote ${outPath.slice(ROOT.length + 1)} (${size}x${size}, ${(png.length / 1024).toFixed(1)} KB)`);
}
