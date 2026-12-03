import { crc32, deflateSync } from 'node:zlib';
import sharp from 'sharp';

// Test pictures made on the fly with sharp (no binary files committed).

export const png = (width = 64, height = 64, color = '#c0552f') =>
  sharp({ create: { width, height, channels: 3, background: color } })
    .png()
    .toBuffer();

// A JPEG carrying private EXIF data (copyright text + GPS position) and a rotation flag.
export const jpegWithExif = (width = 200, height = 100, orientation?: number) =>
  sharp({ create: { width, height, channels: 3, background: '#336699' } })
    .jpeg()
    .withExif({
      IFD0: { Copyright: 'secret-copyright' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '33/1 35/1 0/1' },
    })
    .withMetadata(orientation ? { orientation } : {})
    .toBuffer();

export const webp = (width = 64, height = 64) =>
  sharp({ create: { width, height, channels: 3, background: '#228855' } })
    .webp()
    .toBuffer();

// A PNG of a few dozen bytes that DECLARES 10000 x 10000 pixels (100 million): an "image bomb".
// Only the header is real, so building it costs nothing; decoding it would eat gigabytes.
export function imageBomb(width = 10_000, height = 10_000): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([1, 0, 0, 0, 0], 8); // 1 bit per pixel, grayscale, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(10))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const tinyPdf = () => Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
