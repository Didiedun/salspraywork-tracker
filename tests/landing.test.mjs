import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { LANDING } from '../src/landing/content.js'
import { planPrices, TRIAL_LIMITS } from '../src/lib/plan.js'

const file = (p) => new URL(`../${p}`, import.meta.url)
const shape = (v) => typeof v === 'function' ? 'fn' : Array.isArray(v) ? v.map(shape)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v

test('both languages say the same things', () => assert.deepEqual(shape(LANDING.en), shape(LANDING.ms)))

test('advertised prices and limits are the ones the system charges', () => {
  for (const c of Object.values(LANDING)) {
    for (const [offer, workshop] of [['early', { early_bird: true }], ['trial', {}]]) {
      const { monthly, annual } = planPrices(workshop), said = c.price[offer].then
      for (const amount of [monthly, annual, monthly * 12 - annual]) assert.match(said, new RegExp(`RM${amount}\\b`))
      assert.match(c.price[offer].title, new RegExp(`RM${monthly}\\b`))
    }
    for (const limit of Object.values(TRIAL_LIMITS)) assert.match(c.price.trial.note, new RegExp(`\\b${limit}\\b`))
  }
})

test('every picture exists and is light enough for a phone', () => {
  for (const [lang, c] of Object.entries(LANDING)) for (const name of Object.keys(c.alt)) {
    const path = file(`public/landing/${name}-${lang}.webp`)
    assert.ok(existsSync(path), `${name}-${lang}`)
    assert.ok(statSync(path).size < 120_000, `${name}-${lang} is too big`)
  }
  assert.match(readFileSync(file('index.html'), 'utf8'), /og:image" content="https:\/\/digitaldepot\.my\/landing\/share\.jpg"/)
  assert.ok(statSync(file('public/landing/share.jpg')).size < 300_000) // WhatsApp ignores bigger ones
})
