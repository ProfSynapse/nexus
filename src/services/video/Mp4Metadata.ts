/** Container measurements only: one video sample is one encoded frame. No decoding or fps guesses. */
export interface VideoMetadata {
  durationSeconds: number;
  frameCount: number;
  frameRate: number;
  variableFrameRate: boolean;
  width: number;
  height: number;
  editListPresent: boolean;
}

export function isVideoMetadata(value: unknown): value is VideoMetadata {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return ['durationSeconds', 'frameCount', 'frameRate', 'width', 'height'].every(key => typeof v[key] === 'number' && Number.isFinite(v[key]) && v[key] > 0) &&
    Number.isSafeInteger(v.frameCount) && typeof v.variableFrameRate === 'boolean' && typeof v.editListPresent === 'boolean';
}

interface Box { type: string; start: number; end: number }

export function readMp4Metadata(data: ArrayBuffer): VideoMetadata {
  const view = new DataView(data);
  const u32 = (at: number): number => view.getUint32(at);
  const text = (at: number): string => String.fromCharCode(...new Uint8Array(data, at, 4));
  const boxes = (start: number, end: number): Box[] => {
    const result: Box[] = [];
    while (start < end) {
      if (end - start < 8) throw new Error('Truncated MP4 box header.');
      let size = u32(start), header = 8;
      if (size === 1) {
        if (end - start < 16) throw new Error('Truncated MP4 extended size.');
        size = u32(start + 8) * 4294967296 + u32(start + 12);
        header = 16;
      } else if (size === 0) size = end - start;
      if (!Number.isSafeInteger(size) || size < header || size > end - start) throw new Error('Invalid MP4 box size.');
      result.push({ type: text(start + 4), start: start + header, end: start + size });
      start += size;
    }
    return result;
  };
  const children = (box: Box): Box[] => boxes(box.start, box.end);
  const find = (items: Box[], type: string): Box => {
    const hits = items.filter(box => box.type === type);
    if (hits.length !== 1) throw new Error(`MP4 requires exactly one ${type} box.`);
    return hits[0];
  };
  const need = (box: Box, size: number): void => {
    if (box.end - box.start < size) throw new Error(`Truncated MP4 ${box.type}.`);
  };
  const root = boxes(0, data.byteLength);
  const ftyp = find(root, 'ftyp'); need(ftyp, 8);
  const moov = find(root, 'moov');
  if (root.some(b => b.type === 'moof') || children(moov).some(b => b.type === 'mvex')) {
    throw new Error('Fragmented MP4 is not supported. Export a non-fragmented MP4 with a complete sample table.');
  }
  const tracks = children(moov).filter(b => b.type === 'trak').filter(track => {
    const mdia = find(children(track), 'mdia');
    const hdlr = find(children(mdia), 'hdlr'); need(hdlr, 12);
    return text(hdlr.start + 8) === 'vide';
  });
  const track = find(tracks, 'trak');
  const mdia = find(children(track), 'mdia');
  const mdhd = find(children(mdia), 'mdhd'); need(mdhd, 24);
  const version = view.getUint8(mdhd.start);
  if (version > 1) throw new Error('Unsupported MP4 mdhd version.');
  if (version === 1) need(mdhd, 36);
  const timescale = u32(mdhd.start + (version === 1 ? 20 : 12));
  const stbl = find(children(find(children(mdia), 'minf')), 'stbl');
  const tables = children(stbl);
  const stts = find(tables, 'stts'); need(stts, 8);
  const entryCount = u32(stts.start + 4);
  if (!entryCount || entryCount > (stts.end - stts.start - 8) / 8) throw new Error('Invalid MP4 stts entries.');
  let count = 0, ticks = 0, firstDelta = 0, variable = false;
  for (let i = 0; i < entryCount; i++) {
    const at = stts.start + 8 + i * 8;
    const n = u32(at), delta = u32(at + 4);
    if (!n || !delta) throw new Error('Invalid zero MP4 sample count or duration.');
    if (i === 0) firstDelta = delta;
    else if (delta !== firstDelta) variable = true;
    count += n; ticks += n * delta;
  }
  const sizes = tables.filter(b => b.type === 'stsz' || b.type === 'stz2');
  if (sizes.length !== 1) throw new Error('MP4 needs one stsz or stz2 sample-count table.');
  const sizesBox = sizes[0]; need(sizesBox, 12);
  const sampleCount = u32(sizesBox.start + 8);
  const bits = sizesBox.type === 'stsz' ? (u32(sizesBox.start + 4) === 0 ? 32 : 0) : view.getUint8(sizesBox.start + 7);
  if (sizesBox.type === 'stz2' && ![4, 8, 16].includes(bits)) throw new Error('Invalid MP4 stz2 field size.');
  if (Math.ceil(sampleCount * bits / 8) > sizesBox.end - sizesBox.start - 12 || sampleCount !== count) {
    throw new Error('MP4 sample count and timing tables disagree or are truncated.');
  }
  const stsd = find(tables, 'stsd'); need(stsd, 8);
  const descriptions = boxes(stsd.start + 8, stsd.end);
  if (u32(stsd.start + 4) !== 1 || descriptions.length !== 1) throw new Error('Multiple MP4 sample descriptions are not supported.');
  const sample = descriptions[0]; need(sample, 28);
  if (!['avc1', 'avc3', 'hvc1', 'hev1', 'av01', 'vp09', 'mp4v'].includes(sample.type)) throw new Error(`Unsupported MP4 video codec ${sample.type}.`);
  const width = view.getUint16(sample.start + 24), height = view.getUint16(sample.start + 26);
  if (!timescale || !width || !height || !count || !Number.isSafeInteger(ticks)) throw new Error('Invalid MP4 video timing or dimensions.');
  return {
    durationSeconds: ticks / timescale,
    frameCount: sampleCount,
    frameRate: count * timescale / ticks,
    variableFrameRate: variable,
    width, height,
    editListPresent: children(track).some(b => b.type === 'edts'),
  };
}

export function videoTimingWarnings(source: VideoMetadata | undefined, output: VideoMetadata | undefined): string[] {
  const warnings: string[] = [];
  if (source && output) {
    if (source.frameCount !== output.frameCount) warnings.push(`Frame count differs: source ${source.frameCount}, output ${output.frameCount}. Frame-exact alignment is lost.`);
    if (Math.abs(source.frameRate - output.frameRate) > 0.00001) warnings.push(`Frame rate differs: source ${source.frameRate} fps, output ${output.frameRate} fps.`);
    if (Math.abs(source.durationSeconds - output.durationSeconds) > 0.001) warnings.push(`Duration differs: source ${source.durationSeconds}s, output ${output.durationSeconds}s.`);
  }
  if (source?.variableFrameRate || output?.variableFrameRate) warnings.push('Variable sample timing: frameRate is the measured average, not a constant cadence.');
  if (source?.editListPresent || output?.editListPresent) warnings.push('MP4 edit list present: measurements describe the encoded video sample table; presentation may trim or offset samples.');
  return warnings;
}
