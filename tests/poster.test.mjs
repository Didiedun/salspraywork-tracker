import test from 'node:test'
import assert from 'node:assert/strict'
import { boxes, cover } from '../src/lib/poster.js'

test('photos fill their box without stretching', () => {
  assert.deepEqual(cover(1600, 1200, 400, 300), [0, 0, 1600, 1200])
  assert.deepEqual(cover(1600, 1000, 500, 500), [300, 0, 1000, 1000])
  assert.deepEqual(cover(1000, 1600, 500, 500), [0, 300, 1000, 1000])
})
test('upright photos sit side by side, wide photos are stacked', () => {
  const upright = { width: 1200, height: 1600 }, wide = { width: 1600, height: 1200 }
  assert.equal(boxes([upright, upright])[1][1], 0)
  assert.equal(boxes([wide, wide])[1][0], 0)
})
