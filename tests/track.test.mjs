import test from 'node:test'
import assert from 'node:assert/strict'
import { BELT_SPEED, beltPosition } from '../src/belt.ts'
import { advance, enter, positionX, cycleWidth, crossings } from '../src/track.ts'

const widths = [7.04, 7.5, 8, 9]
test('trucks cross a single straight belt and wrap only beyond the right edge', () => {
  for (const half of widths) {
    const dt = 1 / 60
    let phase = enter([], half)
    let wraps = 0
    const point = beltPosition(0)
    for (let i = 0; i < 1200; i++) {
      const x = positionX(phase, half)
      phase = advance(phase, dt, half)
      const next = beltPosition(positionX(phase, half))
      assert.equal(next.z, point.z)
      assert.equal(next.y, point.y)
      const dx = next.x - x
      if (dx < 0) {
        assert.ok(x > half + 1 && next.x < -half - 1)
        wraps++
      }
      assert.ok(Math.abs(dx + (dx < 0 ? cycleWidth(half) : 0) - BELT_SPEED * dt) < 1e-10)
    }
    assert.ok(wraps >= 3)
  }
})
test('a newly dispatched truck never overlaps an earlier one, including at the seam', () => {
  for (const half of widths) {
    const width = cycleWidth(half)
    for (let a = 0; a < 100; a++) {
      for (let b = 0; b < 100; b++) {
        const others = [a / 100, b / 100]
        const phase = enter(others, half)
        assert.ok(phase <= 0)
        for (const old of others) {
          const d = Math.abs(phase - old) % 1
          assert.ok(Math.min(d, 1 - d) * width >= 3 - 1e-9)
        }
      }
    }
  }
})

test('rapid dispatch queues behind the seam, then each truck passes the first column once', () => {
  for (const half of widths) {
    const width = cycleWidth(half)
    const first = enter([], half)
    const second = enter([first], half)
    const third = enter([first, second], half)
    assert.ok(third < second && second < first && first <= 0)
    const phases = [first, second, third]
    const lap = width / BELT_SPEED
    const x = -5.432
    const events = crossings(phases, [x], lap, half)
    assert.deepEqual(
      events.map((e) => e.car),
      [0, 1, 2],
    )
    for (const { car, time } of events) {
      assert.ok(positionX(phases[car], half) < -half - 1)
      assert.ok(Math.abs(positionX(advance(phases[car], time, half), half) - x) < 1e-10)
    }
    const approaching = 0.97
    const queued = enter([approaching], half)
    const last = enter([approaching, queued], half)
    assert.ok(last < queued && queued < 0)
    for (let i = 0; i < 720; ++i) {
      const xs = [approaching, queued, last]
        .map((p) => positionX(advance(p, i / 60, half), half))
        .sort((a, b) => a - b)
      assert.ok(xs[1] - xs[0] >= 3 - 1e-9 && xs[2] - xs[1] >= 3 - 1e-9)
    }
  }
})

test('a missed package waits for the next pass, even as the row changes', () => {
  const half = 7.04
  const width = cycleWidth(half)
  const start = 0.61
  const x = positionX(start, half) - 0.013
  const untilReturn = (width - 0.013) / BELT_SPEED
  const time = untilReturn - 0.001
  assert.deepEqual(crossings([start], [x], time, half), [])
  const back = advance(start, time, half)
  const result = crossings([back], [x], 0.002, half)
  assert.equal(result.length, 1)
  assert.ok(Math.abs(result[0].time - 0.001) < 1e-10)
})

test('only crossed targets are reported in time order for all active trucks', () => {
  const half = 7.5
  const width = cycleWidth(half)
  const phases = [0.5 - 4 / width, null, 0.5 + 1 / width]
  const events = crossings(phases, [-4.01, -3.9, null, 1.04, 3.7], 0.15, half)
  assert.deepEqual(
    events.map(({ car, index }) => [car, index]),
    [
      [2, 3],
      [0, 1],
    ],
  )
  assert.ok(Math.abs(events[0].time - 0.04 / BELT_SPEED) < 1e-10)
  assert.ok(Math.abs(events[1].time - 0.1 / BELT_SPEED) < 1e-10)
})

test('a crossing exactly on a tick boundary is collected once, including across a wrap', () => {
  for (const half of widths) {
    for (const x of [-5.412, 0, 5.387]) {
      const target = 0.5 + x / cycleWidth(half)
      const phase = target > 0.5 ? 0.5 : 0.9
      const dt = ((target - phase + (phase > target ? 1 : 0)) * cycleWidth(half)) / BELT_SPEED
      const events = crossings([phase], [x], dt, half)
      assert.equal(events.length, 1)
      assert.ok(Math.abs(events[0].time - dt) < 1e-10)
      const split = advance(phase, dt, half)
      assert.deepEqual(crossings([split], [x], 0.1, half), [])
      assert.deepEqual(crossings([target], [x], 0.1, half), [])
      assert.deepEqual(crossings([target], [x], 0, half), [])
    }
  }
})

test('high speeds and dropped frames preserve the same crossings over multiple laps', () => {
  const half = 7.04
  const width = cycleWidth(half)
  const targets = [-5.43, -3.87, -2.35, -0.76, 0.73, 2.28, 3.91, 5.417]
  const phases = [0.95, 0.4, -0.25]
  const total = (width / BELT_SPEED) * 3.14
  const whole = crossings(phases, targets, total, half)
  assert.ok(whole.length >= 64)
  for (const dt of [1 / 60, 2 / 60, 6 / 60, 0.15]) {
    let now = 0
    let positions = phases
    const split = []
    while (now < total) {
      const step = Math.min(dt, total - now)
      const events = crossings(positions, targets, step, half)
      split.push(...events.map((e) => ({ ...e, time: e.time + now })))
      positions = positions.map((p) => advance(p, step, half))
      now += step
    }
    assert.equal(split.length, whole.length)
    split.forEach(({ car, index, time }, i) => {
      assert.equal(car, whole[i].car)
      assert.equal(index, whole[i].index)
      assert.ok(Math.abs(time - whole[i].time) < 1e-9)
    })
  }
})
