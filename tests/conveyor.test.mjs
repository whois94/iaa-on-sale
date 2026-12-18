import test from 'node:test'
import assert from 'node:assert/strict'
import { collectPasses, missedTrucks } from '../src/conveyor.ts'
import { dispatch, start, status } from '../src/rules.ts'
import { BELT_SPEED } from '../src/belt.ts'
import { advance, cycleWidth } from '../src/track.ts'

const halfWidth = 7.04
const phaseAt = (x) => 0.5 + x / cycleWidth(halfWidth)
const move = (lane, dt) => {
  lane.phases = lane.phases.map((p) => (p === null ? null : advance(p, dt, halfWidth)))
  lane.shiftLeft = Math.max(0, lane.shiftLeft - dt)
}

test('late arrival of the only matching product forces a full lap, not a deadlock', () => {
  const state = start(0)
  for (const i of [0, 1, 2]) dispatch(state, i)
  state.floor = [['milk'], ['tea']]
  const x = -3.8
  const lane = {
    phases: [phaseAt(x - 0.04 * BELT_SPEED), 0.6, 0.8],
    targets: [x],
    halfWidth,
    shiftLeft: 0.05,
  }
  assert.deepEqual(collectPasses(state, lane, 0.1), [])
  move(lane, 0.1)
  assert.equal(missedTrucks(state, lane), 1)
  assert.equal(status(state), 'playing')
  const lap = cycleWidth(halfWidth) / BELT_SPEED
  let elapsed = 0.1
  while (elapsed + 0.1 < lap) {
    assert.deepEqual(collectPasses(state, lane, 0.1), [])
    move(lane, 0.1)
    elapsed += 0.1
  }
  assert.equal(missedTrucks(state, lane), 0)
  const hits = collectPasses(state, lane, 0.15)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].car, 0)
  assert.ok(Math.abs(elapsed + hits[0].time - (lap + 0.04)) < 1e-9)
})

test('a row that arrives partway through a frame allows only subsequent crossings', () => {
  const state = start(0)
  dispatch(state, 0)
  dispatch(state, 1)
  state.floor = [['milk', 'oats']]
  const lane = {
    phases: [phaseAt(-2 - 0.01 * BELT_SPEED), phaseAt(2 - 0.12 * BELT_SPEED), null],
    targets: [-2, 2],
    halfWidth,
    shiftLeft: 0.06,
  }
  const hits = collectPasses(state, lane, 0.15)
  assert.deepEqual(
    hits.map((p) => [p.car, p.index]),
    [[1, 1]],
  )
  assert.deepEqual(state.floor[0], ['milk', null])
})

test('two different trucks can pick independently in one frame even if one fills up', () => {
  const state = start(0)
  dispatch(state, 0)
  dispatch(state, 1)
  state.cars[1].done = state.cars[1].order.capacity - 1
  state.floor = [
    ['milk', 'oats'],
    ['milk', 'oats'],
  ]
  const lane = {
    phases: [phaseAt(-2 - 0.13 * BELT_SPEED), phaseAt(2 - 0.04 * BELT_SPEED), null],
    targets: [-2, 2],
    halfWidth,
    shiftLeft: 0,
  }
  const hits = collectPasses(state, lane, 0.15)
  assert.deepEqual(
    hits.map((p) => [p.car, p.index, p.finished, p.cleared]),
    [
      [1, 1, true, false],
      [0, 0, false, true],
    ],
  )
  assert.deepEqual(state.floor, [['milk', 'oats']])
})
