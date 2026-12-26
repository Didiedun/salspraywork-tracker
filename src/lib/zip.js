// A zip without compression: photos are compressed already, and this needs no library.
// ponytail: no zip64, so at most 65,535 files and 4 GB.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n })
const crc32 = (bytes) => { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0 }

// files: [[name, Uint8Array | string]]
export function zip(files, now = new Date()) {
  const text = new TextEncoder(), parts = [], index = []
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate()
  const record = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); let at = 0; for (const [n, value] of fields) { n === 4 ? v.setUint32(at, value, true) : v.setUint16(at, value, true); at += n } return new Uint8Array(v.buffer) }
  let offset = 0
  for (const [path, content] of files) {
    const name = text.encode(path), data = typeof content === 'string' ? text.encode(content) : content
    // 0x0800: the name is UTF-8. Then: stored, time, date, checksum, both sizes, name length, no extra field.
    const shared = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]]
    parts.push(record(30, [[4, 0x04034b50], ...shared]), name, data)
    index.push(record(46, [[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name)
    offset += 30 + name.length + data.length
  }
  const size = index.reduce((s, p) => s + p.length, 0)
  return new Blob([...parts, ...index, record(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]])], { type: 'application/zip' })
}
