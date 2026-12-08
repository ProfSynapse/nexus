/** Small, bounded PNG codec for masked edits. Web compression streams work on
 * desktop and mobile; no canvas color conversion or Node dependencies. */
export interface PngPixels { width: number; height: number; pixels: Uint8Array }
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_PIXELS = 2048 * 2048;

async function inflate(data: Uint8Array, maximum: number): Promise<Uint8Array> {
  const reader = new Blob([Uint8Array.from(data).buffer]).stream()
    .pipeThrough(new DecompressionStream('deflate')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maximum) { await reader.cancel(); throw new Error('PNG decompressed size exceeds its canvas'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c);
  return x <= y && x <= z ? a : y <= z ? b : c;
}

export async function decodeMaskPng(bytes: Uint8Array): Promise<PngPixels> {
  if (bytes.length < 33 || !SIGNATURE.every((v, i) => bytes[i] === v)) throw new Error('Masked editing requires PNG files');
  if (typeof DecompressionStream === 'undefined' || typeof CompressionStream === 'undefined') throw new Error('This device cannot process PNG masks; update the app or use a current desktop app');
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') throw new Error('PNG is missing its canvas header');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20), depth = bytes[24], color = bytes[25];
  if (!width || !height || width * height > MAX_PIXELS) throw new Error('Masked editing supports PNG canvases up to 4 megapixels');
  if (bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] !== 0) throw new Error('Use a non-interlaced PNG for masked editing');
  const channels = [1, 0, 3, 1, 2, 0, 4][color];
  if (!channels || ![1, 2, 4, 8].includes(depth) || (color !== 0 && color !== 3 && depth !== 8)) {
    throw new Error('Use an 8-bit RGB/RGBA or grayscale/indexed PNG for masked editing');
  }
  let palette: Uint8Array | undefined, alpha: Uint8Array | undefined;
  const compressed: Uint8Array[] = [];
  let compressedSize = 0;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const length = view.getUint32(pos);
    if (pos + 12 + length > bytes.length) throw new Error('Truncated PNG chunk');
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === 'PLTE') palette = data;
    if (type === 'tRNS') alpha = data;
    if (type === 'IDAT') { compressed.push(data); compressedSize += length; }
    pos += 12 + length;
    if (type === 'IEND') break;
  }
  const packed = new Uint8Array(compressedSize);
  let offset = 0;
  for (const c of compressed) { packed.set(c, offset); offset += c.length; }
  const stride = Math.ceil(width * channels * depth / 8), bpp = Math.max(1, Math.ceil(channels * depth / 8));
  const raw = await inflate(packed, (stride + 1) * height);
  if (raw.length !== (stride + 1) * height) throw new Error('Truncated PNG scanlines');
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('Invalid PNG scanline filter');
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x, left = x >= bpp ? rows[i - bpp] : 0;
      const up = y ? rows[i - stride] : 0, corner = y && x >= bpp ? rows[i - stride - bpp] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2) : paeth(left, up, corner);
      rows[i] = raw[y * (stride + 1) + 1 + x] + predictor;
    }
  }
  const pixels = new Uint8Array(width * height * 4);
  const maximumSample = (1 << depth) - 1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, p = y * stride + x * channels;
    const sample = depth === 8 ? rows[p] : (rows[y * stride + Math.floor(x * depth / 8)] >> (8 - depth - (x * depth % 8))) & maximumSample;
    let r: number, g: number, b: number, a = 255;
    if (color === 3) {
      if (!palette || sample * 3 + 2 >= palette.length) throw new Error('Invalid PNG palette');
      r = palette[sample * 3]; g = palette[sample * 3 + 1]; b = palette[sample * 3 + 2]; a = alpha?.[sample] ?? 255;
    } else if (color === 0 || color === 4) {
      r = g = b = Math.round(sample * 255 / maximumSample);
      if (color === 4) a = rows[p + 1];
      else if (alpha && sample === new DataView(alpha.buffer, alpha.byteOffset, alpha.byteLength).getUint16(0)) a = 0;
    } else {
      r = rows[p]; g = rows[p + 1]; b = rows[p + 2];
      if (color === 6) a = rows[p + 3];
      else if (alpha && alpha.length >= 6) {
        const t = new DataView(alpha.buffer, alpha.byteOffset, alpha.byteLength);
        if (r === t.getUint16(0) && g === t.getUint16(2) && b === t.getUint16(4)) a = 0;
      }
    }
    pixels.set([r, g, b, a], i);
  }
  return { width, height, pixels };
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const value of bytes) {
    c ^= value;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, bytes.length);
  out.set(new TextEncoder().encode(type), 4); out.set(bytes, 8);
  view.setUint32(bytes.length + 8, crc32(out.subarray(4, bytes.length + 8)));
  return out;
}

export async function encodeMaskPng(image: PngPixels): Promise<Buffer> {
  const { width, height, pixels } = image, stride = width * 4;
  if (pixels.length !== stride * height || !width || !height || width * height > MAX_PIXELS) throw new Error('Invalid PNG canvas');
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const stream = new Blob([raw.buffer]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0, width); view.setUint32(4, height); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from(SIGNATURE), Buffer.from(chunk('IHDR', header)), Buffer.from(chunk('IDAT', compressed)), Buffer.from(chunk('IEND', new Uint8Array()))]);
}

export async function loadMaskPair(baseBytes: Buffer, maskBytes: Buffer): Promise<{ base: PngPixels; mask: PngPixels }> {
  const base = await decodeMaskPng(baseBytes), mask = await decodeMaskPng(maskBytes);
  if (base.width !== mask.width || base.height !== mask.height) throw new Error('maskImage dimensions must match the reference PNG');
  let editable = false;
  for (let i = 0; i < base.pixels.length; i += 4) {
    if (base.pixels[i + 3] !== 255) throw new Error('Masked editing requires an opaque base PNG; Google rejects transparent base images');
    if (mask.pixels[i + 3] !== 255 || mask.pixels[i] !== mask.pixels[i + 1] || mask.pixels[i] !== mask.pixels[i + 2]) throw new Error('maskImage must be opaque grayscale: white edits, black preserves');
    editable ||= mask.pixels[i] > 127;
  }
  if (!editable) throw new Error('maskImage must contain at least one white editable pixel');
  return { base, mask };
}

export async function preserveUnmaskedPixels(pair: { base: PngPixels; mask: PngPixels }, output: Buffer): Promise<Buffer> {
  const result = await decodeMaskPng(output);
  if (result.width !== pair.base.width || result.height !== pair.base.height) throw new Error('Masked output canvas changed size; cannot preserve unmasked pixels');
  for (let i = 0; i < result.pixels.length; i += 4) if (pair.mask.pixels[i] <= 127) result.pixels.set(pair.base.pixels.subarray(i, i + 4), i);
  return encodeMaskPng(result);
}
