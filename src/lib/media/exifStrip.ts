export type SupportedImageFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'unknown';

export interface StripMetadataBytesResult {
  bytes: Uint8Array;
  format: SupportedImageFormat;
  stripped: boolean;
  removed: string[];
  hadExif: boolean;
  orientation: number;
}

export interface StripMetadataDataUrlResult {
  dataUrl: string;
  format: SupportedImageFormat;
  stripped: boolean;
  removed: string[];
  hadExif: boolean;
  orientation: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const PNG_METADATA_CHUNKS = new Set([
  'eXIf',
  'tEXt',
  'iTXt',
  'zTXt',
  'tIME',
  'iCCP',
  'pHYs',
  'oFFs',
  'sCAL',
  'caBX',
]);

const WEBP_METADATA_CHUNKS = new Set(['EXIF', 'XMP ', 'ICCP']);

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] +
    (bytes[offset + 1] << 8) +
    (bytes[offset + 2] << 16) +
    ((bytes[offset + 3] << 24) >>> 0)
  );
}

function writeUint32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], pos);
    pos += chunks[i].length;
  }
  return out;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const sub = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    bin += String.fromCharCode(...sub);
  }
  return btoa(bin);
}

export function detectImageFormat(bytes: Uint8Array): SupportedImageFormat {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return 'webp';
  }
  if (bytes.length >= 6) {
    const header = readAscii(bytes, 0, 6);
    if (header === 'GIF87a' || header === 'GIF89a') return 'gif';
  }
  return 'unknown';
}

function readOrientationFromExifPayload(bytes: Uint8Array, start: number, end: number): number {
  if (end - start < 14) return 1;
  if (readAscii(bytes, start, 6) !== 'Exif\0\0') return 1;
  const tiffStart = start + 6;
  const endianStr = readAscii(bytes, tiffStart, 2);
  const littleEndian = endianStr === 'II';
  if (!littleEndian && endianStr !== 'MM') return 1;
  const read16 = (off: number) =>
    littleEndian ? readUint16LE(bytes, off) : readUint16BE(bytes, off);
  const read32 = (off: number) =>
    littleEndian ? readUint32LE(bytes, off) : readUint32BE(bytes, off);

  if (tiffStart + 8 > end) return 1;
  if (read16(tiffStart + 2) !== 0x002a) return 1;
  const ifd0Offset = read32(tiffStart + 4);
  const ifdStart = tiffStart + ifd0Offset;
  if (ifdStart + 2 > end) return 1;
  const entryCount = read16(ifdStart);
  for (let i = 0; i < entryCount; i++) {
    const entryOff = ifdStart + 2 + i * 12;
    if (entryOff + 12 > end) break;
    const tag = read16(entryOff);
    if (tag === 0x0112) {
      const value = read16(entryOff + 8);
      if (value >= 1 && value <= 8) return value;
      return 1;
    }
  }
  return 1;
}

export function getJpegExifOrientation(bytes: Uint8Array): number {
  if (detectImageFormat(bytes) !== 'jpeg') return 1;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    const segLen = readUint16BE(bytes, offset + 2);
    if (segLen < 2 || offset + 2 + segLen > bytes.length) break;
    if (marker === 0xe1) {
      const orientation = readOrientationFromExifPayload(
        bytes,
        offset + 4,
        offset + 2 + segLen
      );
      if (orientation !== 1) return orientation;
    }
    offset += 2 + segLen;
  }
  return 1;
}

function classifyJpegMarker(marker: number, bytes: Uint8Array, payloadStart: number, payloadEnd: number): string {
  if (marker === 0xe1) {
    if (payloadEnd - payloadStart >= 6 && readAscii(bytes, payloadStart, 6) === 'Exif\0\0') {
      return 'EXIF';
    }
    if (payloadEnd - payloadStart >= 29 && readAscii(bytes, payloadStart, 29).startsWith('http://ns.adobe.com/xap/')) {
      return 'XMP';
    }
    return 'APP1';
  }
  if (marker === 0xe2) return 'ICC';
  if (marker === 0xed) return 'IPTC';
  if (marker === 0xfe) return 'COM';
  return `APP${marker - 0xe0}`;
}

function stripJpegMetadata(bytes: Uint8Array): StripMetadataBytesResult {
  const parts: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const removed: string[] = [];
  let hadExif = false;
  let orientation = 1;
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      // Unexpected byte outside marker; keep remainder intact
      parts.push(bytes.subarray(offset));
      break;
    }
    // Skip fill bytes (0xFF padding)
    while (offset + 1 < bytes.length && bytes[offset + 1] === 0xff) {
      offset += 1;
    }
    if (offset + 1 >= bytes.length) {
      parts.push(bytes.subarray(offset));
      break;
    }
    const marker = bytes[offset + 1];

    // Start of Scan (entropy-coded image data through EOI)
    if (marker === 0xda || marker === 0xd9) {
      parts.push(bytes.subarray(offset));
      break;
    }

    // Standalone markers without length
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      parts.push(bytes.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }

    if (offset + 4 > bytes.length) {
      parts.push(bytes.subarray(offset));
      break;
    }

    const segLen = readUint16BE(bytes, offset + 2);
    const segEnd = offset + 2 + segLen;
    if (segLen < 2 || segEnd > bytes.length) {
      parts.push(bytes.subarray(offset));
      break;
    }

    // Strip APP1..APP15 (0xE1..0xEF) and COM (0xFE). Keep APP0 (JFIF) and all image segments.
    const shouldStrip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (shouldStrip) {
      const label = classifyJpegMarker(marker, bytes, offset + 4, segEnd);
      if (label === 'EXIF') {
        hadExif = true;
        const foundOri = readOrientationFromExifPayload(bytes, offset + 4, segEnd);
        if (foundOri !== 1) orientation = foundOri;
      }
      if (!removed.includes(label)) removed.push(label);
    } else {
      parts.push(bytes.subarray(offset, segEnd));
    }

    offset = segEnd;
  }

  return {
    bytes: removed.length > 0 ? concatUint8Arrays(parts) : bytes,
    format: 'jpeg',
    stripped: removed.length > 0,
    removed,
    hadExif,
    orientation,
  };
}

function stripPngMetadata(bytes: Uint8Array): StripMetadataBytesResult {
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]; // PNG signature
  const removed: string[] = [];
  let hadExif = false;
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) {
      parts.push(bytes.subarray(offset));
      break;
    }

    if (PNG_METADATA_CHUNKS.has(type)) {
      if (type === 'eXIf') hadExif = true;
      if (!removed.includes(type)) removed.push(type);
    } else {
      parts.push(bytes.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
    if (type === 'IEND') break;
  }

  if (offset < bytes.length && removed.length === 0) {
    return {
      bytes,
      format: 'png',
      stripped: false,
      removed: [],
      hadExif: false,
      orientation: 1,
    };
  }

  return {
    bytes: removed.length > 0 ? concatUint8Arrays(parts) : bytes,
    format: 'png',
    stripped: removed.length > 0,
    removed,
    hadExif,
    orientation: 1,
  };
}

function stripWebpMetadata(bytes: Uint8Array): StripMetadataBytesResult {
  const header = new Uint8Array(bytes.subarray(0, 12));
  const parts: Uint8Array[] = [header];
  const removed: string[] = [];
  let hadExif = false;
  let vp8xChunkRef: Uint8Array | null = null;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readAscii(bytes, offset, 4);
    const payloadSize = readUint32LE(bytes, offset + 4);
    const paddedSize = payloadSize + (payloadSize & 1);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > bytes.length) {
      parts.push(bytes.subarray(offset));
      break;
    }

    if (WEBP_METADATA_CHUNKS.has(fourCC)) {
      if (fourCC === 'EXIF') hadExif = true;
      const label = fourCC.trim();
      if (!removed.includes(label)) removed.push(label);
    } else {
      const chunkCopy =
        fourCC === 'VP8X' ? new Uint8Array(bytes.subarray(offset, chunkEnd)) : bytes.subarray(offset, chunkEnd);
      if (fourCC === 'VP8X') vp8xChunkRef = chunkCopy;
      parts.push(chunkCopy);
    }

    offset = chunkEnd;
  }

  if (removed.length === 0) {
    return {
      bytes,
      format: 'webp',
      stripped: false,
      removed: [],
      hadExif: false,
      orientation: 1,
    };
  }

  // Clear EXIF (0x08), XMP (0x04), and ICCP (0x20) flags in VP8X header if present
  if (vp8xChunkRef && vp8xChunkRef.length >= 9) {
    vp8xChunkRef[8] &= ~(0x08 | 0x04 | 0x20);
  }

  const out = concatUint8Arrays(parts);
  writeUint32LE(out, 4, out.length - 8);
  return {
    bytes: out,
    format: 'webp',
    stripped: true,
    removed,
    hadExif,
    orientation: 1,
  };
}

function skipGifSubBlocks(bytes: Uint8Array, offset: number): number {
  let pos = offset;
  while (pos < bytes.length) {
    const size = bytes[pos];
    pos += 1;
    if (size === 0) break;
    pos += size;
  }
  return Math.min(pos, bytes.length);
}

function stripGifMetadata(bytes: Uint8Array): StripMetadataBytesResult {
  if (bytes.length < 13) {
    return { bytes, format: 'gif', stripped: false, removed: [], hadExif: false, orientation: 1 };
  }
  const packed = bytes[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
  let offset = 13 + gctSize;
  if (offset > bytes.length) {
    return { bytes, format: 'gif', stripped: false, removed: [], hadExif: false, orientation: 1 };
  }

  const parts: Uint8Array[] = [bytes.subarray(0, offset)];
  const removed: string[] = [];

  while (offset < bytes.length) {
    const introducer = bytes[offset];
    if (introducer === 0x3b) {
      // Trailer
      parts.push(bytes.subarray(offset, offset + 1));
      break;
    }

    if (introducer === 0x21 && offset + 1 < bytes.length) {
      const label = bytes[offset + 1];
      if (label === 0xfe) {
        // Comment extension
        const end = skipGifSubBlocks(bytes, offset + 2);
        if (!removed.includes('COM')) removed.push('COM');
        offset = end;
        continue;
      }
      if (label === 0xff && offset + 2 < bytes.length) {
        const blockSize = bytes[offset + 2];
        const appId = readAscii(bytes, offset + 3, blockSize);
        const end = skipGifSubBlocks(bytes, offset + 2);
        const isAnimExtension = appId === 'NETSCAPE2.0' || appId === 'ANIMEXTS1.0';
        if (!isAnimExtension) {
          const tag = appId.startsWith('XMP') ? 'XMP' : 'APP';
          if (!removed.includes(tag)) removed.push(tag);
          offset = end;
          continue;
        }
        parts.push(bytes.subarray(offset, end));
        offset = end;
        continue;
      }
      // Other extensions (Graphic Control, Plain Text)
      const end = skipGifSubBlocks(bytes, offset + 2);
      parts.push(bytes.subarray(offset, end));
      offset = end;
      continue;
    }

    if (introducer === 0x2c && offset + 10 <= bytes.length) {
      // Image descriptor
      const imgPacked = bytes[offset + 9];
      const hasLct = (imgPacked & 0x80) !== 0;
      const lctSize = hasLct ? 3 * (1 << ((imgPacked & 0x07) + 1)) : 0;
      let pos = offset + 10 + lctSize;
      if (pos >= bytes.length) {
        parts.push(bytes.subarray(offset));
        break;
      }
      pos += 1; // LZW minimum code size
      const end = skipGifSubBlocks(bytes, pos);
      parts.push(bytes.subarray(offset, end));
      offset = end;
      continue;
    }

    // Unknown structure: preserve remainder
    parts.push(bytes.subarray(offset));
    break;
  }

  return {
    bytes: removed.length > 0 ? concatUint8Arrays(parts) : bytes,
    format: 'gif',
    stripped: removed.length > 0,
    removed,
    hadExif: false,
    orientation: 1,
  };
}

/**
 * Strips EXIF, GPS, XMP, IPTC, ICC, comments, and ancillary metadata from
 * JPEG, PNG, WebP, and GIF byte arrays without re-encoding pixels.
 */
export function stripImageMetadataBytes(bytes: Uint8Array): StripMetadataBytesResult {
  const format = detectImageFormat(bytes);
  try {
    if (format === 'jpeg') return stripJpegMetadata(bytes);
    if (format === 'png') return stripPngMetadata(bytes);
    if (format === 'webp') return stripWebpMetadata(bytes);
    if (format === 'gif') return stripGifMetadata(bytes);
  } catch {
    // Fall through safely
  }
  return {
    bytes,
    format,
    stripped: false,
    removed: [],
    hadExif: false,
    orientation: 1,
  };
}

/**
 * Strips metadata from a base64 `data:image/...` URL. Returns non-image or
 * non-base64 inputs unchanged.
 */
export function stripImageMetadata(dataUrl: string): StripMetadataDataUrlResult {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return {
      dataUrl,
      format: 'unknown',
      stripped: false,
      removed: [],
      hadExif: false,
      orientation: 1,
    };
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) {
    return {
      dataUrl,
      format: 'unknown',
      stripped: false,
      removed: [],
      hadExif: false,
      orientation: 1,
    };
  }
  try {
    const mime = match[1];
    const bytes = decodeBase64ToBytes(match[2]);
    const res = stripImageMetadataBytes(bytes);
    if (!res.stripped) {
      return {
        dataUrl,
        format: res.format,
        stripped: false,
        removed: [],
        hadExif: res.hadExif,
        orientation: res.orientation,
      };
    }
    return {
      dataUrl: `data:${mime};base64,${encodeBytesToBase64(res.bytes)}`,
      format: res.format,
      stripped: true,
      removed: res.removed,
      hadExif: res.hadExif,
      orientation: res.orientation,
    };
  } catch {
    return {
      dataUrl,
      format: 'unknown',
      stripped: false,
      removed: [],
      hadExif: false,
      orientation: 1,
    };
  }
}

/**
 * Reads metadata presence from a base64 `data:image/...` URL without altering it.
 */
export function inspectImageMetadata(dataUrl: string): Omit<StripMetadataDataUrlResult, 'dataUrl'> {
  const res = stripImageMetadata(dataUrl);
  return {
    format: res.format,
    stripped: res.stripped,
    removed: res.removed,
    hadExif: res.hadExif,
    orientation: res.orientation,
  };
}
