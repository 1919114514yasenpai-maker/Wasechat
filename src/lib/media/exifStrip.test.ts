import {
  detectImageFormat,
  getJpegExifOrientation,
  stripImageMetadata,
  stripImageMetadataBytes,
} from './exifStrip';

function concat(...arrays: Uint8Array[]): Uint8Array {
  const len = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(len);
  let p = 0;
  for (const a of arrays) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

function ascii(str: string): Uint8Array {
  return Uint8Array.from(str, (c) => c.charCodeAt(0));
}

function u16be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 8) & 0xff, n & 0xff]);
}

function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

function u32le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

function buildExifSegment(orientation = 1): Uint8Array {
  // Minimal Exif APP1 with TIFF MM header and 1 IFD0 entry for Orientation (0x0112)
  const payload = concat(
    ascii('Exif\0\0'),
    ascii('MM'),
    u16be(0x002a),
    u32be(8),
    u16be(1),
    u16be(0x0112), // Orientation tag
    u16be(3), // SHORT
    u32be(1),
    u16be(orientation),
    u16be(0),
    u32be(0)
  );
  return concat(new Uint8Array([0xff, 0xe1]), u16be(payload.length + 2), payload);
}

describe('exifStrip', () => {
  test('strips EXIF, XMP, ICC, and COM from JPEG while preserving JFIF and scan data', () => {
    const app0 = concat(new Uint8Array([0xff, 0xe0]), u16be(7), ascii('JFIF\0'));
    const app1Exif = buildExifSegment(6);
    const xmpPayload = ascii('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>');
    const app1Xmp = concat(new Uint8Array([0xff, 0xe1]), u16be(xmpPayload.length + 2), xmpPayload);
    const app2Icc = concat(new Uint8Array([0xff, 0xe2]), u16be(6), ascii('ICCP'));
    const comSeg = concat(new Uint8Array([0xff, 0xfe]), u16be(7), ascii('hello'));
    const sos = new Uint8Array([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
    const jpeg = concat(new Uint8Array([0xff, 0xd8]), app0, app1Exif, app1Xmp, app2Icc, comSeg, sos);

    expect(detectImageFormat(jpeg)).toBe('jpeg');
    expect(getJpegExifOrientation(jpeg)).toBe(6);

    const res = stripImageMetadataBytes(jpeg);
    expect(res.format).toBe('jpeg');
    expect(res.stripped).toBe(true);
    expect(res.hadExif).toBe(true);
    expect(res.orientation).toBe(6);
    expect(res.removed).toEqual(expect.arrayContaining(['EXIF', 'XMP', 'ICC', 'COM']));

    // Re-running should find nothing left to strip
    const second = stripImageMetadataBytes(res.bytes);
    expect(second.stripped).toBe(false);
    expect(second.hadExif).toBe(false);
    expect(second.bytes).toEqual(concat(new Uint8Array([0xff, 0xd8]), app0, sos));
  });

  test('strips eXIf, tEXt, iTXt, and tIME chunks from PNG while preserving IHDR/IDAT/IEND', () => {
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chunk = (type: string, data: Uint8Array) =>
      concat(u32be(data.length), ascii(type), data, new Uint8Array([0, 0, 0, 0]));

    const ihdr = chunk('IHDR', new Uint8Array(13));
    const exif = chunk('eXIf', ascii('MM\0*'));
    const text = chunk('tEXt', ascii('Author\0Alice'));
    const itxt = chunk('iTXt', ascii('XML:com.adobe.xmp\0\0\0\0\0<x/>'));
    const time = chunk('tIME', new Uint8Array(7));
    const idat = chunk('IDAT', new Uint8Array([1, 2, 3, 4]));
    const iend = chunk('IEND', new Uint8Array(0));

    const png = concat(sig, ihdr, exif, text, itxt, time, idat, iend);
    const res = stripImageMetadataBytes(png);

    expect(res.format).toBe('png');
    expect(res.stripped).toBe(true);
    expect(res.hadExif).toBe(true);
    expect(res.removed).toEqual(expect.arrayContaining(['eXIf', 'tEXt', 'iTXt', 'tIME']));
    expect(res.bytes).toEqual(concat(sig, ihdr, idat, iend));
  });

  test('strips EXIF, XMP, and ICCP chunks from WebP and clears VP8X flags', () => {
    const chunk = (fourCC: string, payload: Uint8Array) => {
      const pad = payload.length & 1 ? new Uint8Array([0]) : new Uint8Array(0);
      return concat(ascii(fourCC), u32le(payload.length), payload, pad);
    };

    const vp8xPayload = new Uint8Array(10);
    vp8xPayload[0] = 0x08 | 0x04 | 0x20 | 0x10; // EXIF | XMP | ICCP | Alpha
    const vp8x = chunk('VP8X', vp8xPayload);
    const vp8 = chunk('VP8 ', new Uint8Array([9, 8, 7, 6]));
    const exif = chunk('EXIF', ascii('ExifData'));
    const xmp = chunk('XMP ', ascii('<x/>'));
    const body = concat(ascii('WEBP'), vp8x, vp8, exif, xmp);
    const webp = concat(ascii('RIFF'), u32le(body.length), body);

    const res = stripImageMetadataBytes(webp);
    expect(res.format).toBe('webp');
    expect(res.stripped).toBe(true);
    expect(res.hadExif).toBe(true);
    expect(res.removed).toEqual(expect.arrayContaining(['EXIF', 'XMP']));
    // Alpha flag preserved, EXIF/XMP/ICCP cleared
    expect(res.bytes[20]).toBe(0x10);
    // RIFF size updated
    const newRiffSize =
      res.bytes[4] | (res.bytes[5] << 8) | (res.bytes[6] << 16) | ((res.bytes[7] << 24) >>> 0);
    expect(newRiffSize).toBe(res.bytes.length - 8);
  });

  test('strips GIF comment and non-animation application extension while keeping NETSCAPE2.0', () => {
    const header = concat(ascii('GIF89a'), new Uint8Array([1, 0, 1, 0, 0x00, 0, 0]));
    const netscapeApp = concat(
      new Uint8Array([0x21, 0xff, 0x0b]),
      ascii('NETSCAPE2.0'),
      new Uint8Array([0x03, 0x01, 0x00, 0x00, 0x00])
    );
    const comment = concat(new Uint8Array([0x21, 0xfe, 0x03]), ascii('gps'), new Uint8Array([0x00]));
    const xmpApp = concat(
      new Uint8Array([0x21, 0xff, 0x0b]),
      ascii('XMP DataXMP'),
      new Uint8Array([0x02, 0x61, 0x62, 0x00])
    );
    const trailer = new Uint8Array([0x3b]);

    const gif = concat(header, netscapeApp, comment, xmpApp, trailer);
    const res = stripImageMetadataBytes(gif);
    expect(res.format).toBe('gif');
    expect(res.stripped).toBe(true);
    expect(res.removed).toEqual(expect.arrayContaining(['COM', 'XMP']));
    expect(res.bytes).toEqual(concat(header, netscapeApp, trailer));
  });

  test('stripImageMetadata strips base64 data URLs and leaves non-image inputs untouched', () => {
    const sos = new Uint8Array([0xff, 0xda, 0x00, 0x02, 0xaa, 0xff, 0xd9]);
    const jpeg = concat(new Uint8Array([0xff, 0xd8]), buildExifSegment(1), sos);
    const dataUrl = `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`;

    const res = stripImageMetadata(dataUrl);
    expect(res.stripped).toBe(true);
    expect(res.hadExif).toBe(true);
    expect(res.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);

    const checkAgain = stripImageMetadata(res.dataUrl);
    expect(checkAgain.stripped).toBe(false);

    const nonImage = 'https://example.com/photo.jpg';
    expect(stripImageMetadata(nonImage).dataUrl).toBe(nonImage);
  });
});
