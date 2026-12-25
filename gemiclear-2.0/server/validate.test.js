import test from 'node:test';
import assert from 'node:assert';
import { sniff, sniffVideo, validateRect } from './validate.js';

test('accepts supported image signatures', () => {
  assert.equal(sniff(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])), 'image/png');
  assert.equal(sniff(Buffer.from([255, 216, 255, 224, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.equal(sniff(Buffer.from('RIFF0000WEBP')), 'image/webp');
});

test('rejects unsupported image data', () => {
  assert.equal(sniff(Buffer.from('<svg></svg>....')), null);
  assert.equal(sniff(Buffer.alloc(0)), null);
});

test('accepts supported video signatures', () => {
  const mp4 = Buffer.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const mov = Buffer.from([0, 0, 0, 0x14, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20]);
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(sniffVideo(mp4), 'video/mp4');
  assert.equal(sniffVideo(mov), 'video/quicktime');
  assert.equal(sniffVideo(webm), 'video/webm');
});

test('rejects unsupported video data', () => {
  assert.equal(sniffVideo(Buffer.from('not a video file')), null);
  assert.equal(sniffVideo(Buffer.alloc(4)), null);
});

test('validates FFmpeg bounding boxes', () => {
  assert.deepEqual(validateRect({ x: '10', y: '20', w: '100', h: '50' }), { x: 10, y: 20, w: 100, h: 50 });
  assert.equal(validateRect({ x: -5, y: 10, w: 100, h: 50 }), null);
  assert.equal(validateRect({ x: 10, y: 10, w: 2, h: 50 }), null);
  assert.equal(validateRect({ x: 'abc', y: 10, w: 50, h: 50 }), null);
});
