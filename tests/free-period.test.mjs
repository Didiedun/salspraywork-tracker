import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { LANDING } from '../src/landing/content.js'
import { LEGAL } from '../src/legal/content.js'

const folder = new URL('../supabase/migrations/', import.meta.url)
const read = (name) => readFileSync(new URL(name, folder), 'utf8')
// The rule in force is the newest one: migrations run in name order.
const rule = readdirSync(folder).sort().map(read).filter(sql => /FUNCTION (public\.)?set_workshop_trial\(\) RETURNS/.test(sql)).at(-1)

test('new workshops get 3 months free, the 11th gets 14 days, and older ones keep their year', async () => {
  const db = new PGlite()
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE workshops (id int PRIMARY KEY, plan text, early_bird boolean, trial_ends_at timestamptz, paid_until timestamptz);
    INSERT INTO workshops SELECT n, 'trial', true, '2027-07-10T00:00:00Z' FROM generate_series(1, 4) n;`)
  await db.exec(rule)
  await db.exec(`CREATE TRIGGER t BEFORE INSERT ON workshops FOR EACH ROW EXECUTE FUNCTION set_workshop_trial();`)
  // A browser may send its own values: they must not count.
  for (let n = 5; n <= 11; n++) await db.query("INSERT INTO workshops VALUES ($1, 'pro', true, '2099-01-01', '2099-01-01')", [n])
  const { rows } = await db.query(`SELECT id, plan, early_bird, paid_until,
    trial_ends_at = '2027-07-10T00:00:00Z' AS year, trial_ends_at BETWEEN now() + interval '3 months' - interval '1 minute' AND now() + interval '3 months' AS three,
    trial_ends_at BETWEEN now() + interval '14 days' - interval '1 minute' AND now() + interval '14 days' AS fortnight
    FROM workshops ORDER BY id`)
  assert.deepEqual(rows.map(r => r.year ? 'year' : r.three ? '3 months' : r.fortnight ? '14 days' : '?'),
    [...Array(4).fill('year'), ...Array(6).fill('3 months'), '14 days'])
  assert.deepEqual(rows.map(r => r.early_bird), [...Array(10).fill(true), false])
  assert.ok(rows.every(r => r.plan === 'trial' && r.paid_until === null))
  await db.close()
})

test('the website and the terms promise what the database gives', () => {
  const months = rule.match(/early_bird\s*:=\s*true;\s*NEW\.trial_ends_at\s*:=\s*now\(\) \+ interval '(\d+) months'/)[1]
  for (const [lang, unit] of [['ms', 'bulan'], ['en', 'months']]) {
    const c = LANDING[lang], early = [c.cta.early, c.price.early.title, c.price.early.unit, ...c.faq.flat().filter(x => /RM20/.test(x))]
    assert.ok(early.length >= 4)
    for (const text of early) assert.deepEqual([...text.matchAll(/\d+(?= (?:bulan|months|free months)\b)/g)].map(m => m[0]), [months], text)
    const terms = JSON.stringify(LEGAL).match(/\*\*Early bird\*\*[^"]*/g).find(x => x.includes(unit))
    assert.match(terms, new RegExp(`\\b${months} ${unit}\\b`))
  }
})
