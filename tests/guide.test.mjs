import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import * as i18n from '../src/i18n.js'
import { GUIDE, NEW_FEATURES, WORKER_GUIDE } from '../src/lib/guide.js'

const texts = i18n.translations ?? i18n.default ?? Object.values(i18n).find(v => v?.ms && v?.en)
const dir = new URL('../src/components/', import.meta.url)
const source = readdirSync(dir).map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n')
const routes = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')

test('every guide text exists in both languages', () => {
  const keys = [...GUIDE, WORKER_GUIDE].flatMap(({ page, title, steps }) =>
    [title, `guide_${page}`, ...steps.flatMap(s => [`guide_${page}_${s.key}`, `guide_${page}_${s.key}_d`])])
    .concat(NEW_FEATURES.flatMap(k => [`new_${k}`, `new_${k}_d`]))
  for (const lang of ['ms', 'en']) assert.deepEqual(keys.filter(k => !texts[lang][k]), [], lang)
})
test('every step points at something that is still in the app', () => {
  for (const { page, steps } of [...GUIDE, WORKER_GUIDE]) for (const { key, at } of steps) {
    const names = [...at.matchAll(/data-tour="([^"]+)"|#([\w-]+)|\.([\w-]+)/g)].map(m => m[1] ? `data-tour="${m[1]}"` : m[2] ? `id="${m[2]}"` : m[3])
    assert.ok(names.length && names.every(n => source.includes(n)), `${page} ${key}: ${at}`)
  }
})
test('every page in the guide can be opened', () => {
  for (const { to } of GUIDE) assert.ok(routes.includes(`path="${to}"`), to)
})
