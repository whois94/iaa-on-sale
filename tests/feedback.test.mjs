import test from 'node:test'
import assert from 'node:assert/strict'
import { start, dispatch, collectAt, hint } from '../src/rules.ts'
import { Feedback, floorChoice, chainWindow } from '../src/feedback.ts'

// Direct floor taps are safe only for a unique ticket. A hint must never
// dispatch the other column by taking the first matching index.
test('same-product floor taps preserve both queue choices and the hint', () => {
  const s = start(1),
    copy = structuredClone(s)
  const tip = hint(s)
  const choice = floorChoice(s, 'cola')
  assert.deepEqual(choice, { direct: null, options: [0, 2] })
  assert.deepEqual(
    choice.options.map((c) => s.queues[c][0].capacity),
    [4, 8],
  )
  assert.ok(choice.options.includes(tip.column))
  assert.deepEqual(s, copy)
  dispatch(s, 2)
  assert.equal(floorChoice(s, 'cola').direct, 0)
  assert.equal(floorChoice(s, 'jam').direct, 1)
  assert.deepEqual(floorChoice(s, 'milk'), { direct: null, options: [] })
})

test('a waiting order gets credit only when it reaches its newly exposed product', () => {
  const s = start(1)
  for (const c of [2, 1, 1]) dispatch(s, c)
  const fx = new Feedback()
  fx.update(s, [], 0, 0)
  assert.equal(fx.waiting, 2)
  let now = 0
  const take = (car, index) => {
    const p = collectAt(s, car, index)
    assert.ok(p)
    now += 0.3
    return fx.update(s, [{ ...p, time: 0 }], 0, now)
  }
  for (let i = 0; i < 4; i++) take(0, i)
  assert.equal(fx.waiting, 3)
  for (let i = 4; i < 8; i++) take(2, i)
  assert.equal(fx.relays, 0)
  assert.equal(fx.waiting, 0)
  fx.update(s, [], 2, now)
  assert.equal(fx.missed, 2)
  fx.update(s, [], 0, now)
  assert.equal(fx.returning, 2)
  assert.deepEqual(take(1, 0).arrivals, [{ car: 1, source: 'tea', target: 'jam' }])
  assert.equal(fx.returning, 0)
  assert.equal(take(1, 1).arrivals.length, 0)
  assert.deepEqual(take(0, 4).arrivals, [{ car: 0, source: 'tea', target: 'cola' }])
  assert.equal(fx.relays, 2)
  for (let i = 2; i < 4; i++) take(1, i)
  for (let i = 5; i < 8; i++) take(0, i)
  assert.equal(fx.best, 3)
  assert.ok(dispatch(s, 0))
  fx.update(s, [], 0, now)
  assert.equal(fx.waiting, 1)
  assert.equal(fx.relays, 2)
})

test('finish streak uses pickup timestamps, including simultaneous finishes, and expires', () => {
  const s = start(0),
    fx = new Feedback()
  const finish = (car, time) => ({ car, kind: 'milk', time, finished: true, cleared: false, index: 0 })
  assert.equal(fx.update(s, [finish(0, 0.01), finish(2, 0.01)], 0, 0).chain, 2)
  assert.equal(fx.update(s, [finish(1, 0.01)], 0, chainWindow + 0.1).chain, 1)
  assert.equal(fx.best, 2)
})
