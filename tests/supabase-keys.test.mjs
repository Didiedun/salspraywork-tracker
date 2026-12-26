import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { publishableKey, secretKey } from '../supabase/functions/_shared/keys.ts'

const env = (vars) => (key) => vars[key]

test('new Supabase keys win, old ones are only a fallback', () => {
  const old = { SUPABASE_ANON_KEY: 'old-anon', SUPABASE_SERVICE_ROLE_KEY: 'old-service' }
  const both = env({
    ...old,
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}',
    SUPABASE_SECRET_KEYS: '{"other":"no","default":"sb_secret_x"}',
  })
  assert.equal(publishableKey(both), 'sb_publishable_x')
  assert.equal(secretKey(both), 'sb_secret_x')
  for (const broken of [undefined, '', '{}', 'null', 'not json']) {
    assert.equal(secretKey(env({ ...old, SUPABASE_SECRET_KEYS: broken })), 'old-service')
  }
  assert.throws(() => secretKey(env({})), /SUPABASE_SECRET_KEYS/)
})

test('no function reads an old key directly', () => {
  const files = readdirSync('supabase/functions', { recursive: true }).filter(f => f.endsWith('.ts') && !f.endsWith('keys.ts'))
  assert.ok(files.length > 5)
  for (const f of files) assert.doesNotMatch(readFileSync(`supabase/functions/${f}`, 'utf8'), /SUPABASE_(ANON|SERVICE_ROLE)_KEY/, f)
})
