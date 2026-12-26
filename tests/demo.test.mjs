import test from 'node:test'
import assert from 'node:assert/strict'
import { demoFetch, demoSession } from '../src/lib/demo.js'
import { dailyReport, localDay } from '../src/lib/daily.js'
import { moneyWaiting } from '../src/lib/money.js'

// Nothing in the demo may ever reach a server.
globalThis.fetch = () => { throw new Error('the demo went to the network') }
const base = 'https://real-project.example'
const call = async (method, path, body, accept) => {
  const res = await demoFetch(`${base}${path}`, { method, headers: accept ? { accept } : {}, body: body && JSON.stringify(body) })
  return { status: res.status, data: method === 'HEAD' ? null : await res.json(), range: res.headers.get('content-range') }
}
const all = async (table) => (await call('GET', `/rest/v1/${table}?select=*`)).data

test('the demo opens with a workshop, its owner, and work worth looking at', async () => {
  const [workshop] = await all('workshops'), jobs = await all('jobs')
  assert.equal(workshop.owner_id, JSON.parse(demoSession).user.id)
  assert.equal(jobs.filter(j => !j.archived).length, 8)
  const waiting = moneyWaiting({ jobs, quotes: await all('quotations'), lastStage: workshop.stages.at(-1).value })
  assert.deepEqual([waiting.owed.length, waiting.unanswered.length], [2, 2])
  // Letters real plates never use, and one car per plate.
  for (const j of jobs) assert.match(j.plate, /[IO]/)
  assert.equal(new Set(jobs.map(j => j.plate)).size, jobs.length)
})

test('changes stay, and a payment shows in the daily report', async () => {
  const car = (await call('GET', '/rest/v1/jobs?select=*&plate=eq.BOI5190')).data[0]
  const one = 'application/vnd.pgrst.object+json'
  const paid = await call('PATCH', `/rest/v1/jobs?id=eq.${car.id}&select=*`, { downpayment: 650, paid: true, payment_method: 'cash' }, one)
  assert.equal(paid.data.paid, true)
  const report = dailyReport({ jobs: await all('jobs'), payments: await all('payments'), date: localDay(Date.now()) })
  assert.ok(report.transactions.some(x => x.job.id === car.id && x.amt === 650))
  const added = await call('POST', '/rest/v1/jobs?select=*', { plate: 'TIO1', owner: 'A', car: 'Myvi', total_amount: 10 }, one)
  assert.equal((await call('GET', '/rest/v1/jobs?plate=eq.TIO1')).data[0].id, added.data.id)
  await call('DELETE', `/rest/v1/jobs?id=eq.${added.data.id}`)
  assert.equal((await call('GET', '/rest/v1/jobs?plate=eq.TIO1', null, one)).status, 406)
})

test('the customer page finds a car by its plate only', async () => {
  const track = async (args) => (await call('POST', '/rest/v1/rpc/track_jobs', { p_slug: 'contoh-demo', ...args })).data
  assert.equal((await track({ p_plate: 'VOI318' }))[0].owner, 'Mei Ling')
  assert.deepEqual(await track({ p_plate: 'VOI' }), [])
  assert.equal((await call('POST', '/rest/v1/rpc/workshop_public', { p_slug: 'someone-else' })).data, null)
})

test('what the demo cannot do says so instead of pretending', async () => {
  for (const [method, path] of [['POST', '/functions/v1/create-bill'], ['POST', '/rest/v1/feedback'], ['POST', '/rest/v1/rpc/join_workshop']]) {
    const { status, data } = await call(method, path, {})
    assert.equal(status, 400); assert.match(data.message, /bengkel contoh/)
  }
})
