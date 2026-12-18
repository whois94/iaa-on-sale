import test from 'node:test'
import assert from 'node:assert/strict'
import { collectAt, dispatch, hasTarget, start, status } from '../src/rules.ts'
import { canSend, lesson } from '../src/tutorial.ts'

function expectStep(s, number, targets) {
  const step = lesson(s)
  assert.equal(step?.number, number, 'tutorial step at ' + s.picked + '/72')
  assert.deepEqual(step.targets, targets)
  for (const column of s.queues.keys()) {
    assert.equal(canSend(step, column), targets.includes(column))
  }
}

// Advance only through real pickups. A delayed tap may come after all
// reachable merchandise has already been collected by the other trucks.
function collect(s, limit = Infinity) {
  while (s.picked < limit && hasTarget(s)) {
    const car = s.cars.findIndex(job => job && s.floor[0].includes(job.order.kind))
    const index = s.floor[0].indexOf(s.cars[car].order.kind)
    assert.ok(collectAt(s, car, index))
  }
}

function openPair() {
  const s = start(0)
  expectStep(s, 1, [0])
  assert.ok(dispatch(s, 0))
  for (let count = 1; count <= 3; count++) {
    expectStep(s, 1, [])
    collect(s, count)
    assert.equal(s.picked, count)
  }
  expectStep(s, 2, [1])
  assert.ok(dispatch(s, 1))
  for (let count = 4; count <= 8; count++) {
    expectStep(s, 2, [])
    collect(s, count)
    assert.equal(s.picked, count)
  }
  assert.equal(s.cars[0].done, 5)
  expectStep(s, 3, [0, 2])
  return s
}

for (const [first, second] of [[0, 2], [2, 0]]) {
  test(`tutorial accepts columns ${first + 1} then ${second + 1} with immediate or delayed taps`, () => {
    for (const before of [8, 9, 10]) {
      for (const waitBetween of [false, true]) {
        const s = openPair()
        collect(s, before)
        assert.equal(s.picked, before)
        expectStep(s, 3, [0, 2])
        assert.ok(dispatch(s, first))
        if (waitBetween) collect(s)
        expectStep(s, 3, [second])
        assert.ok(dispatch(s, second))
        expectStep(s, 3, [])
        collect(s, 18)
        expectStep(s, 3, [])
        collect(s)
        assert.equal(s.picked, 19)
        expectStep(s, 4, [1])

        assert.ok(dispatch(s, 1))
        assert.equal(s.cars[0].order.kind, 'tea')
        assert.equal(hasTarget(s), false)
        assert.equal(s.queues[1][0].kind, 'chips')
        expectStep(s, 4, [1])
        assert.ok(dispatch(s, 1))
        for (const count of [19, 24, 31]) {
          collect(s, count)
          assert.equal(s.picked, count)
          expectStep(s, 4, [])
        }
        collect(s)
        assert.equal(s.picked, 32)
        assert.deepEqual(s.cars, [null, null, null])
        assert.equal(lesson(s), null)
        for (const column of [2, 0, 2, 0, 2, 1]) {
          assert.ok(dispatch(s, column))
          collect(s)
          assert.equal(lesson(s), null)
        }
        assert.equal(status(s), 'won')
      }
    }
  })
}
