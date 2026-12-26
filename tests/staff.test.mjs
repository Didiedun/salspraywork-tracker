import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { daysUntil, employerShare, endsIn, matchesStaff, missingFields, openLogins, staffSummary, statusOf, tenure } from '../src/lib/staff.js'

const now = new Date(2026, 11, 26, 15, 30)
const full = { name: 'Contoh', ic_number: '900101-01-0000', phone: '010-000 0000', position: 'Tukang cat', start_date: '2026-06-02',
  bank_name: 'Maybank', bank_account: '1', epf_number: '1', socso_number: '1', basic_salary: 3000, status: 'active', employment_status: 'permanent' }

test('status: left wins, and rows from before the update count as permanent', () => {
  assert.equal(statusOf({ status: 'inactive', employment_status: 'contract' }), 'left')
  assert.equal(statusOf({ status: 'active' }), 'permanent')
})
test('a login is open by mistake only when everyone on it has left', () => {
  const all = [{ user_id: 'a', status: 'inactive' }, { user_id: 'b', status: 'inactive' }, { user_id: 'b', status: 'active' }, { user_id: 'c', status: 'active' }, { user_id: null, status: 'inactive' }]
  const open = (staff, ...ids) => openLogins(staff, ids.map(user_id => ({ user_id }))).map(l => l.user_id)
  assert.deepEqual(open(all, 'a', 'b', 'c', 'new'), ['a'])
  assert.deepEqual(open(all), [])
  assert.deepEqual(open(all.map(e => ({ ...e, status: 'inactive' })), 'b'), ['b'])
})
test('time worked counts whole months and stops on the last day', () => {
  assert.deepEqual(tenure('2026-06-02', null, now), { years: 0, months: 6 })
  assert.deepEqual(tenure('2024-11-27', null, now), { years: 2, months: 0 })
  assert.deepEqual(tenure('2026-07-20', '2026-11-08', now), { years: 0, months: 3 })
  assert.equal(tenure('2027-02-01', null, now), null)
  assert.equal(tenure(null), null)
})
test('contract end: today is 0, past is negative, permanent and left staff are ignored', () => {
  assert.equal(daysUntil('2026-12-26', now), 0)
  assert.equal(endsIn({ employment_status: 'contract', contract_end: '2026-12-20' }, now), -6)
  assert.equal(endsIn({ employment_status: 'permanent', contract_end: '2026-12-30' }, now), null)
  assert.equal(endsIn({ status: 'inactive', employment_status: 'contract', contract_end: '2026-12-30' }, now), null)
})
test('a record is complete only when pay and the statutory files can be made from it', () => {
  assert.deepEqual(missingFields(full), [])
  assert.deepEqual(missingFields({ ...full, ic_number: ' ', basic_salary: 0 }), ['basic_salary', 'ic_number'])
  assert.deepEqual(missingFields({ ...full, epf_number: null, is_epf: false }), [])
  assert.deepEqual(missingFields({ ...full, employment_status: 'contract' }), ['contract_end'])
})
test('monthly cost adds the employer share and leaves out people who have left', () => {
  assert.equal(employerShare({ ...full, basic_salary: 6000 }), 720 + 104.15 + 11.9)
  const s = staffSummary([full, { ...full, status: 'inactive' }, { ...full, employment_status: 'contract', contract_end: '2027-02-23', phone: '' }], now)
  assert.equal(s.active, 2); assert.equal(s.salary, 6000); assert.equal(s.incomplete, 1)
  assert.equal(s.ending.length, 1); assert.equal(s.ending[0].days, 59)
  assert.equal(s.total, s.salary + s.share)
})
test('search finds a name, position, staff number, or part of a phone or IC number', () => {
  const e = { ...full, staff_no: 'S-07' }
  for (const q of ['', 'cont', 'CAT', 's-07', '0100000', '900101']) assert.ok(matchesStaff(e, q), q)
  assert.ok(!matchesStaff(e, 'zzz')); assert.ok(!matchesStaff({ name: 'A' }, '12345'))
})
test('the change log hides identity and bank numbers, and workers may only change their own details', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261226150000_staff_records.sql', import.meta.url), 'utf8')
  assert.match(sql, /ARRAY\['ic_number', 'phone', 'epf_number', 'socso_number', 'bank_name', 'bank_account'\]/)
  assert.match(sql, /n\.key IN \('ic_number', 'epf_number', 'socso_number', 'bank_account', 'photo'\) THEN '\{\}'/)
  assert.match(sql, /REVOKE ALL ON public\.employee_changes FROM anon, authenticated/)
})
