/**
 * Draws square artwork from shapes and colors, for screenshots and demos that
 * must not show anyone's covers or photos. A name always gives the same picture.
 *
 *   node --no-warnings scripts/generate-sample-art.mts <folder> <name>...
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 600;
/** Samples per pixel side, which smooths the edges. */
const SAMPLES = 3;

type Color = [number, number, number];
/** Points run from 0 to 1 across the picture. */
type Shape = { color: Color; covers: (x: number, y: number) => boolean };

const PALETTES = [
  ['#1d3557', '#457b9d', '#a8dadc', '#f1faee', '#e63946'],
  ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'],
  ['#2b2d42', '#8d99ae', '#edf2f4', '#ef233c', '#ffb703'],
  ['#3a0ca3', '#7209b7', '#f72585', '#4cc9f0', '#ffd166'],
  ['#0b3d2e', '#1f7a5c', '#9bc53d', '#fde74c', '#fa7921'],
  ['#231942', '#5e548e', '#9f86c0', '#e0b1cb', '#f7d488'],
].map(palette =>
  palette.map(hex =>
    [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)),
  ),
) as Color[][];

/** Repeatable numbers from 0 to 1. */
function randomFrom(seed: string): () => number {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)] as T;
}

function shapeFrom(random: () => number, color: Color): Shape {
  const cx = 0.15 + random() * 0.7;
  const cy = 0.15 + random() * 0.7;
  const r = 0.14 + random() * 0.3;
  const turn = random() * Math.PI * 2;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  /** The point as seen from the shape's center, turned with the shape. */
  const local = (x: number, y: number): [number, number] => [
    (x - cx) * cos + (y - cy) * sin,
    (y - cy) * cos - (x - cx) * sin,
  ];
  const kinds: Shape['covers'][] = [
    // Circle.
    (x, y) => Math.hypot(x - cx, y - cy) < r,
    // Half circle.
    (x, y) => Math.hypot(x - cx, y - cy) < r && local(x, y)[1] < 0,
    // Ring.
    (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) < r * 0.16,
    // Triangle.
    (x, y) => {
      const [u, v] = local(x, y);
      return v < r / 2 && Math.abs(u) * Math.sqrt(3) < v + r;
    },
    // Bar.
    (x, y) => {
      const [u, v] = local(x, y);
      return Math.abs(u) < r * 1.6 && Math.abs(v) < r * 0.2;
    },
    // Stripes.
    (x, y) => {
      const [u, v] = local(x, y);
      return Math.hypot(u, v) < r && Math.floor(v / (r / 4)) % 2 === 0;
    },
  ];
  return { color, covers: pick(random, kinds) };
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

export function sampleArt(name: string): Buffer {
  const random = randomFrom(name);
  const palette = [...pick(random, PALETTES)];
  const [background] = palette.splice(
    Math.floor(random() * palette.length),
    1,
  ) as [Color];
  const shapes = Array.from({ length: 4 + Math.floor(random() * 3) }, (_, i) =>
    shapeFrom(random, palette[i % palette.length] as Color),
  );

  // Each row starts with its filter byte, left at 0.
  const rows = Buffer.alloc((SIZE * 3 + 1) * SIZE);
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const sum: Color = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = (px + (sx + 0.5) / SAMPLES) / SIZE;
          const y = (py + (sy + 0.5) / SAMPLES) / SIZE;
          const top = shapes.findLast(shape => shape.covers(x, y));
          const [red, green, blue] = top?.color ?? background;
          sum[0] += red;
          sum[1] += green;
          sum[2] += blue;
        }
      }
      sum.forEach((total, channel) => {
        rows[py * (SIZE * 3 + 1) + 1 + px * 3 + channel] = Math.round(
          total / SAMPLES ** 2,
        );
      });
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // red, green, blue
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const [folder, ...names] = process.argv.slice(2);
if (!folder || names.length === 0) {
  console.error('Usage: generate-sample-art.mts <folder> <name>...');
  process.exit(1);
}
mkdirSync(folder, { recursive: true });
for (const name of names) {
  const file = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  writeFileSync(join(folder, `${file}.png`), sampleArt(name));
}
