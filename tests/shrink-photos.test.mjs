import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backUp, listFiles, makeSmall, planWork, replace } from '../scripts/shrink-photos.mjs'

const OLD = '2026-06-01T00:00:00Z'
const fakeBucket = (entries, { failUploadAt = Infinity } = {}) => {
  const store = new Map(entries.map(([path, size, created = OLD]) => [path, { data: Buffer.alloc(size, 'o'), created }]))
  let uploads = 0
  return {
    store,
    async list(prefix) {
      const names = new Map()
      for (const [path, f] of store) {
        if (!path.startsWith(`${prefix}/`)) continue
        const [name, ...rest] = path.slice(prefix.length + 1).split('/')
        names.set(name, rest.length ? { name, id: null } : { name, id: path, created_at: f.created, metadata: { size: f.data.length } })
      }
      return { data: [...names.values()], error: null }
    },
    async download(path) { return { data: new Blob([store.get(path).data]), error: null } },
    async upload(path, data, opts) {
      if (++uploads > failUploadAt) return { data: null, error: new Error('network') }
      assert.equal(opts.upsert, true)
      store.set(path, { ...store.get(path), data }); return { data: {}, error: null }
    },
    async remove(paths) { paths.forEach(p => store.delete(p)); return { data: [], error: null } },
  }
}
const halve = async (data) => data.subarray(0, data.length / 2)
const tmp = () => mkdtempSync(join(tmpdir(), 'shrink-'))
const linked = new Set(['photos/j1/1.jpg', 'photos/j1/2.jpg', 'logos/w1/1.png'])
const start = (opts) => fakeBucket([
  ['photos/j1/1.jpg', 4000], ['photos/j1/2.jpg', 3000], ['logos/w1/1.png', 500],
  ['photos/gone/9.jpg', 2000], ['photos/j1/new.jpg', 1000, new Date().toISOString()]], opts)
const sizes = (b) => Object.fromEntries([...b.store].map(([p, f]) => [p, f.data.length]))
const run = async (bucket, dir) => {
  const { photos, leftovers } = planWork(await listFiles(bucket), linked)
  await backUp(bucket, [...photos, ...leftovers], dir)
  await replace(bucket, await makeSmall(photos, dir, halve), leftovers, dir)
}

test('shrinks linked photos, deletes old leftovers, leaves logos and fresh uploads alone', async () => {
  const bucket = start(), dir = tmp()
  await run(bucket, dir)
  assert.deepEqual(sizes(bucket), { 'photos/j1/1.jpg': 2000, 'photos/j1/2.jpg': 1500, 'logos/w1/1.png': 500, 'photos/j1/new.jpg': 1000 })
  assert.equal(readFileSync(join(dir, 'original/photos/j1/1.jpg')).length, 4000)
  assert.equal(readFileSync(join(dir, 'original/photos/gone/9.jpg')).length, 2000)
})

test('after an interruption a second run finishes without shrinking twice or losing an original', async () => {
  const bucket = start({ failUploadAt: 1 }), dir = tmp()
  await assert.rejects(run(bucket, dir), /network/)
  assert.ok(bucket.store.has('photos/gone/9.jpg'))   // nothing deleted before every upload worked
  const again = start(); again.store.clear(); bucket.store.forEach((v, k) => again.store.set(k, v))
  await run(again, dir); await run(again, dir)
  assert.equal(sizes(again)['photos/j1/1.jpg'], 2000)
  assert.equal(sizes(again)['photos/j1/2.jpg'], 1500)
  assert.equal(readFileSync(join(dir, 'original/photos/j1/1.jpg')).length, 4000)
})

test('refuses to run on missing links, a short download or a full page of results', async () => {
  assert.throws(() => planWork([{ path: 'photos/j1/1.jpg', size: 1, created: 0 }], new Set()), /refusing/)
  const bucket = start(), dir = tmp()
  await assert.rejects(backUp(bucket, [{ path: 'photos/j1/1.jpg', size: 9999 }], dir), /downloaded 4000 of 9999/)
  assert.equal(existsSync(join(dir, 'original/photos/j1/1.jpg')), false)
  await assert.rejects(listFiles({ list: async () => ({ data: Array(1000).fill({ name: 'x', id: '1', metadata: { size: 1 } }), error: null }) }), /1000\+ rows/)
})
