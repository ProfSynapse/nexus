/** Goes red if sample counts are replaced by rounded duration*fps or audio timing. */
import { readMp4Metadata, videoTimingWarnings } from '../../src/services/video/Mp4Metadata';
import { mp4Box, sampleMp4 } from '../fixtures/mp4SampleTable';

describe('MP4 video sample measurements', () => {
  it('reads 121 samples at 30fps, including a fractional last second', () => {
    expect(readMp4Metadata(sampleMp4(121, 30, { audioFirst: true }))).toMatchObject({ frameCount: 121, frameRate: 30, durationSeconds: 121 / 30, width: 1280, height: 720, variableFrameRate: false });
  });
  it('reads version-1 media timing and compact sample sizes', () => {
    expect(readMp4Metadata(sampleMp4(97, 24, { version1: true, compact: true }))).toMatchObject({ frameCount: 97, frameRate: 24 });
  });
  it('reports variable timing and edit lists without inventing a constant cadence', () => {
    const source = readMp4Metadata(sampleMp4(121, 30, { variable: true, editList: true }));
    expect(source).toMatchObject({ frameCount: 121, variableFrameRate: true, editListPresent: true, durationSeconds: 122 / 30 });
    expect(videoTimingWarnings(source, undefined).join(' ')).toMatch(/Variable.*edit list/s);
  });
  it('warns about a one-frame mismatch even at the same fps', () => {
    expect(videoTimingWarnings(readMp4Metadata(sampleMp4(121)), readMp4Metadata(sampleMp4(120))).join(' ')).toContain('source 121, output 120');
  });
  it('rejects fragmented, truncated, missing, and corrupt boxes', () => {
    expect(() => readMp4Metadata(mp4Box('moof').buffer)).toThrow();
    expect(() => readMp4Metadata(sampleMp4().slice(0, -1))).toThrow();
    const corrupt = sampleMp4(); new DataView(corrupt).setUint32(0, 0xffffffff);
    expect(() => readMp4Metadata(corrupt)).toThrow('box size');
  });
  it('rejects a disagreeing sample-count table', () => {
    const bytes = new Uint8Array(sampleMp4());
    const at = Buffer.from(bytes).indexOf('stsz');
    new DataView(bytes.buffer).setUint32(at + 12, 120);
    expect(() => readMp4Metadata(bytes.buffer)).toThrow('disagree');
  });
});
