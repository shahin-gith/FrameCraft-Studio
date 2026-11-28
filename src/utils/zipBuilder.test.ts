import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZipUint8Array,
  crc32,
  deduplicateZipFilenames,
} from './zipBuilder';

test('crc32 matches standard IEEE 802.3 checksum for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('deduplicateZipFilenames disambiguates identical output names', () => {
  const entries = deduplicateZipFilenames([
    { filename: 'edited-passport-413x531.jpg', data: new Uint8Array([1]) },
    { filename: 'edited-passport-413x531.jpg', data: new Uint8Array([2]) },
    { filename: 'edited-passport-413x531.jpg', data: new Uint8Array([3]) },
  ]);

  assert.deepEqual(
    entries.map((e) => e.filename),
    [
      'edited-passport-413x531.jpg',
      'edited-passport-413x531-2.jpg',
      'edited-passport-413x531-3.jpg',
    ]
  );
});

test('buildZipUint8Array emits valid local file header, central directory, and EOCD signatures', () => {
  const payloadA = new TextEncoder().encode('hello');
  const payloadB = new TextEncoder().encode('world!');
  const zip = buildZipUint8Array([
    { filename: 'a.txt', data: payloadA },
    { filename: 'b.txt', data: payloadB },
  ]);

  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // First local file header signature PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // End of Central Directory signature PK\x05\x06 at tail - 22
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  // Entry count = 2
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);
});
