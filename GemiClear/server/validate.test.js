import test from 'node:test';
import assert from 'node:assert';
import { sniff } from './validate.js';

test('accepts supported signatures', () => {
  assert.equal(sniff(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])), 'image/png');
  assert.equal(sniff(Buffer.from([255, 216, 255, 224, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.equal(sniff(Buffer.from('RIFF0000WEBP')), 'image/webp');
});
test('rejects other data', () => {
  assert.equal(sniff(Buffer.from('<svg></svg>....')), null);
  assert.equal(sniff(Buffer.alloc(0)), null);
});
