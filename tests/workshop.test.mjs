import test from 'node:test'
import assert from 'node:assert/strict'
import { bankLine, isAccountNumber, webLink } from '../src/lib/workshop.js'

test('only https links reach the customer page', () => {
  assert.equal(webLink('g.page/r/abc/review'), 'https://g.page/r/abc/review')
  assert.equal(webLink(' http://g.page/r/abc '), 'https://g.page/r/abc')
  for (const bad of ['', null, 'javascript:alert(1)', 'data:text/html,x', 'review', 'https://']) assert.equal(webLink(bad), null, String(bad))
})
test('bank details show only with an account number', () => {
  assert.equal(bankLine({ bank_name: 'Maybank', bank_account: '5140 1234', bank_holder: 'A' }), 'Maybank · 5140 1234 · A')
  assert.equal(bankLine({ bank_name: 'Maybank' }), '')
  assert.equal(bankLine(null), '')
  assert.ok(isAccountNumber('5140-1234 5678')); assert.ok(!isAccountNumber('Maybank 5140'))
})
