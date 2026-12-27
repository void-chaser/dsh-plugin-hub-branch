'use strict';
// Strict pure-Node PNG decoder and pixel variety verifier (adapted from R15A.2 verified png.cjs).
// Rejects 24-byte header-only stubs, bad CRC32, truncated IDAT/IEND, malformed zlib, or blank images.
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_PIXELS = 100000000;
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function reject(code) {
  return { ok: false, code };
}

function decodePng(buf) {
  if (!Buffer.isBuffer(buf)) return reject('PNG_NOT_BUFFER');
  if (buf.length > MAX_BYTES) return reject('PNG_TOO_LARGE');
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) return reject('PNG_SIGNATURE');
  let pos = 8;
  let ihdr = null;
  let idatClosed = false;
  let sawIdat = false;
  let sawIend = false;
  const idat = [];
  while (pos < buf.length) {
    if (pos + 12 > buf.length) return reject('PNG_TRUNCATED_CHUNK');
    const len = buf.readUInt32BE(pos);
    if (len > 0x7fffffff || pos + 12 + len > buf.length) return reject('PNG_CHUNK_BOUNDS');
    const typeBuf = buf.subarray(pos + 4, pos + 8);
    const type = typeBuf.toString('latin1');
    if (!/^[A-Za-z]{4}$/.test(type)) return reject('PNG_CHUNK_TYPE');
    const data = buf.subarray(pos + 8, pos + 8 + len);
    const expected = buf.readUInt32BE(pos + 8 + len);
    if (crc32(buf.subarray(pos + 4, pos + 8 + len)) !== expected) return reject('PNG_CRC:' + type);
    pos += 12 + len;
    if (!ihdr) {
      if (type !== 'IHDR' || len !== 13) return reject('PNG_IHDR_NOT_FIRST');
      const width = data.readUInt32BE(0);
      const height = data.readUInt32BE(4);
      const bitDepth = data[8];
      const colorType = data[9];
      const compression = data[10];
      const filter = data[11];
      const interlace = data[12];
      if (!width || !height || width * height > MAX_PIXELS) return reject('PNG_DIMENSIONS');
      if (!DEPTHS[colorType] || !DEPTHS[colorType].includes(bitDepth)) return reject('PNG_COLOR_DEPTH');
      if (compression !== 0 || filter !== 0 || interlace !== 0) return reject('PNG_UNSUPPORTED_ENCODING');
      if (colorType === 3) return reject('PNG_PALETTE_UNSUPPORTED');
      ihdr = { width, height, bitDepth, colorType, bytesPerPixel: Math.ceil(CHANNELS[colorType] * bitDepth / 8) };
      continue;
    }
    if (type === 'IHDR') return reject('PNG_DUPLICATE_IHDR');
    if (sawIend) return reject('PNG_DATA_AFTER_IEND');
    if (type === 'IDAT') {
      if (idatClosed) return reject('PNG_NONCONTIGUOUS_IDAT');
      sawIdat = true;
      idat.push(data);
    } else {
      if (sawIdat) idatClosed = true;
      if (type === 'IEND') {
        if (len !== 0) return reject('PNG_IEND_LENGTH');
        sawIend = true;
      }
    }
  }
  if (!sawIend || pos !== buf.length) return reject('PNG_IEND_MISSING_OR_TRAILING_BYTES');
  if (!sawIdat) return reject('PNG_IDAT_MISSING');
  const stride = Math.ceil(ihdr.width * CHANNELS[ihdr.colorType] * ihdr.bitDepth / 8);
  const expectedLen = (stride + 1) * ihdr.height;
  if (!Number.isSafeInteger(expectedLen) || expectedLen > MAX_BYTES * 4) return reject('PNG_DECODED_SIZE');
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expectedLen + 1 });
  } catch (error) {
    return reject('PNG_ZLIB:' + (error.code || error.message));
  }
  if (raw.length !== expectedLen) return reject('PNG_SCANLINE_LENGTH');
  for (let row = 0; row < ihdr.height; row++) {
    if (raw[row * (stride + 1)] > 4) return reject('PNG_FILTER_TYPE_ROW_' + row);
  }
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { ok: true, ...ihdr, stride, decodedBytes: expectedLen, raw, sha256 };
}

function pixelVariety(decoded) {
  if (!decoded || !decoded.ok || decoded.bitDepth !== 8 || ![2, 6].includes(decoded.colorType)) return null;
  const bpp = decoded.bytesPerPixel;
  const stride = decoded.stride;
  const raw = decoded.raw;
  const prior = Buffer.alloc(stride);
  const colors = new Set();
  for (let y = 0; y < decoded.height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = prior[x];
      const c = x >= bpp ? prior[x - bpp] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = Math.floor((a + b) / 2);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
      }
      row[x] = (row[x] + add) & 0xff;
    }
    for (let x = 0; x < decoded.width; x++) {
      const p = x * bpp;
      colors.add(
        bpp === 4
          ? ((row[p] << 24) | (row[p + 1] << 16) | (row[p + 2] << 8) | row[p + 3]) >>> 0
          : ((row[p] << 16) | (row[p + 1] << 8) | row[p + 2]),
      );
      if (colors.size >= 4) break;
    }
    if (colors.size >= 4) return colors.size;
    prior.set(row);
  }
  return colors.size;
}

module.exports = { SIG, crc32, decodePng, pixelVariety };
