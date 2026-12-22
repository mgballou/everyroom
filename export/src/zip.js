// Packs a few files into one .zip with no compression, so that a web page can offer one download.

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** files: a list of { name, bytes }. */
export function zip(files) {
  const parts = [], list = [];
  let at = 0;
  const add = (to, sizes, name, bytes) => {
    const head = new Uint8Array(sizes.reduce((sum, [width]) => sum + width, 0)), view = new DataView(head.buffer);
    let i = 0;
    for (const [width, value] of sizes) {
      if (width === 4) view.setUint32(i, value, true); else view.setUint16(i, value, true);
      i += width;
    }
    to.push(head, name, bytes);
    return head.length + name.length + bytes.length;
  };
  // Version 2.0, names in UTF-8, no compression, and 1 January 1980, so that the same files give the same zip.
  const common = (name, bytes) => [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, name.length], [2, 0]];
  const none = new Uint8Array(0);
  let listed = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name), start = at;
    at += add(parts, [[4, 0x04034b50], ...common(name, file.bytes)], name, file.bytes);
    listed += add(list, [[4, 0x02014b50], [2, 20], ...common(name, file.bytes), [2, 0], [2, 0], [2, 0], [4, 0], [4, start]], name, none);
  }
  const end = [];
  add(end, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, listed], [4, at], [2, 0]], none, none);
  const all = [...parts, ...list, ...end], out = new Uint8Array(all.reduce((sum, b) => sum + b.length, 0));
  let i = 0;
  for (const b of all) { out.set(b, i); i += b.length; }
  return out;
}
