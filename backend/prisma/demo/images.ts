import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import sharp from 'sharp';

// Pictures for the demo. Real photos from infra/demo/photos/ if the team added some (the loader
// uses whatever is there), otherwise small generated placeholders. Either way the bytes go through
// the REAL upload pipeline (lib/files.ts): resized, converted to WebP, metadata removed.

const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

// In Docker the folder is mounted at /app/demo-photos (docker-compose.yml, DEMO_PHOTOS_DIR); outside
// Docker it is the folder of the repository. The tests point it to an empty folder.
export function photosFolder(): string {
  return process.env.DEMO_PHOTOS_DIR ?? resolve(process.cwd(), '../infra/demo/photos');
}

export function realPhotoFiles(folder = photosFolder()): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => PHOTO_EXTENSIONS.has(extname(name).toLowerCase()))
    .sort()
    .map((name) => join(folder, name));
}

// One colour per category, only from the site palette (red, green, black). Index = position in CATEGORY_KEYS.
const COLORS = [
  '#c1272d',
  '#006233',
  '#222524',
  '#a31f25',
  '#0b8a4a',
  '#373b39',
  '#d8343a',
  '#004a27',
  '#121413',
  '#84191e',
  '#2f7d55',
  '#4d524f',
  '#5a1114',
  '#00703a',
];

// A coloured background with a few simple shapes. `seed` changes the shapes so photos of the same
// category do not look identical. No text: no font is needed inside the container.
export async function placeholderPhoto(colorIndex: number, seed: number): Promise<Buffer> {
  const color = COLORS[colorIndex % COLORS.length]!;
  const w = 400;
  const h = 300;
  const cx = 120 + ((seed * 53) % 160);
  const r = 50 + ((seed * 17) % 40);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="${color}"/>
    <circle cx="${cx}" cy="150" r="${r}" fill="#ffffff" fill-opacity="0.35"/>
    <rect x="${40 + ((seed * 31) % 200)}" y="190" width="140" height="70" rx="12" fill="#000000" fill-opacity="0.18"/>
    <circle cx="${w - 60}" cy="50" r="22" fill="#ffffff" fill-opacity="0.6"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// A simple head-and-shoulders silhouette on a coloured background.
export async function placeholderAvatar(colorIndex: number): Promise<Buffer> {
  const color = COLORS[colorIndex % COLORS.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
    <rect width="256" height="256" fill="${color}"/>
    <circle cx="128" cy="100" r="46" fill="#ffffff" fill-opacity="0.85"/>
    <ellipse cx="128" cy="240" rx="86" ry="72" fill="#ffffff" fill-opacity="0.85"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// Hands out photos: the real ones in turn when they exist, else generated placeholders.
export class PhotoSource {
  private files = realPhotoFiles();
  private next = 0;

  get realCount() {
    return this.files.length;
  }

  async take(colorIndex: number): Promise<Buffer> {
    const index = this.next++;
    if (this.files.length > 0) return readFile(this.files[index % this.files.length]!);
    return placeholderPhoto(colorIndex, index);
  }
}

// A tiny but valid one-page PDF written by hand (one line of text), for the chat attachment demo.
export function demoPdf(line: string): Buffer {
  const stream = `BT /F1 18 Tf 50 100 Td (${line}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
