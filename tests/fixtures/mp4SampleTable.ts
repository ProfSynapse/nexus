/** Synthetic container tables, no user footage and no generated media. */
const concat = (...parts: Uint8Array[]): Uint8Array => {
  const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
};
const word = (n: number): Uint8Array => { const bytes = new Uint8Array(4); new DataView(bytes.buffer).setUint32(0, n); return bytes; };
const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);
export const mp4Box = (type: string, ...parts: Uint8Array[]): Uint8Array => {
  const payload = concat(...parts);
  return concat(word(payload.length + 8), ascii(type), payload);
};

export function sampleMp4(frames = 121, fps = 30, options: { variable?: boolean; compact?: boolean; audioFirst?: boolean; version1?: boolean; editList?: boolean; width?: number; height?: number } = {}): ArrayBuffer {
  const mdhd = new Uint8Array(options.version1 ? 36 : 24);
  const mdhdView = new DataView(mdhd.buffer);
  mdhd[0] = options.version1 ? 1 : 0;
  mdhdView.setUint32(options.version1 ? 20 : 12, fps * 1000);
  const sample = new Uint8Array(78);
  new DataView(sample.buffer).setUint16(24, options.width ?? 1280);
  new DataView(sample.buffer).setUint16(26, options.height ?? 720);
  const stts = options.variable ? concat(word(0), word(2), word(frames - 1), word(1000), word(1), word(2000)) : concat(word(0), word(1), word(frames), word(1000));
  const stsz = options.compact ? mp4Box('stz2', word(0), word(8), word(frames), new Uint8Array(frames)) : mp4Box('stsz', word(0), word(1), word(frames));
  const hdlr = mp4Box('hdlr', word(0), word(0), ascii('vide'));
  const track = mp4Box('trak', ...(options.editList ? [mp4Box('edts', mp4Box('elst', word(0), word(0)))] : []), mp4Box('mdia', mp4Box('mdhd', mdhd), hdlr, mp4Box('minf', mp4Box('stbl', mp4Box('stts', stts), stsz, mp4Box('stsd', word(0), word(1), mp4Box('avc1', sample))))));
  const audio = mp4Box('trak', mp4Box('mdia', mp4Box('hdlr', word(0), word(0), ascii('soun'))));
  return concat(mp4Box('ftyp', ascii('isom'), word(0)), mp4Box('moov', ...(options.audioFirst ? [audio] : []), track)).buffer;
}
