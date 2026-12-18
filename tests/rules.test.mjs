import test from 'node:test'
import { alternateLinks, challenges, routes } from './routes.mjs'
import { analyzeChallenge } from '../tools/challenge-analysis.mjs'
import assert from 'node:assert/strict'
import {
  available,
  collectAt,
  dispatch,
  dispatchGroup,
  hasTarget,
  hint,
  layoutSeed,
  levelNames,
  levelRows,
  levelStock,
  requestedLevel,
  reviewDispatches,
  start,
  status,
} from '../src/rules.ts'

test('the five levels retain their layout seeds and accept old challenge links', () => {
  assert.deepEqual(levelNames, ['清晨上新', '接力补货', '四路竞单', '双线补货', '联单调度'])
  assert.deepEqual(levelNames.map((_, i) => layoutSeed(i)), [0, 1, 5, 6, 7])
  assert.deepEqual(['1', '2', '3', '4', '5'].map(requestedLevel), [0, 1, 2, 3, 4])
  assert.deepEqual(['6', '7', '8'].map(requestedLevel), [2, 3, 4])
  for (const value of [null, '', '0', '-1', '2.5', '9', 'NaN']) {
    assert.equal(requestedLevel(value), 0)
  }
  assert.throws(() => start(5), RangeError)
})

// Exercise both extremes of delivery order. Filling the truck with the most free
// space first releases a slot as late as possible. The belt itself is tested apart.
function crossing(s, mostSpaceFirst = true) {
  const space = (j) => j.order.capacity - j.done
  const cars = s.cars
    .map((job, car) => ({ job, car }))
    .filter(({ job }) => job)
    .sort((a, b) => (mostSpaceFirst ? 1 : -1) * (space(b.job) - space(a.job)))
  for (const { car } of cars) {
    for (let i = 0; i < 8; i++) {
      const pick = collectAt(s, car, i)
      if (pick) return pick
    }
  }
  return null
}

function collect(s) {
  const moves = []
  for (let pick; (pick = crossing(s)); ) moves.push(pick)
  return moves
}

const standardStock = { milk: 12, jam: 12, oats: 12, cola: 12, chips: 12, tea: 12 }
const extendedStock = { ...standardStock, oats: 20, tea: 20, cola: 20 }
const splitStock = { milk: 16, jam: 16, oats: 16, cola: 16, chips: 16, tea: 16 }

routes.forEach(([route], level) => {
  const challenge = level >= 2
  const rows = challenge ? 12 : 9
  const split = level === 3
  test(levelNames[level] + ' stocks exactly the ordered goods and advances only cleared lanes', () => {
    const s = start(level)
    const initial = structuredClone(s)
    const orders = s.queues.flat()
    assert.equal(s.cars.length, 3)
    assert.equal(s.split, split)
    assert.deepEqual(s.queues.map((q) => q.length), challenge ? [5, 5, 5, 5] : [4, 4, 4])
    assert.equal(new Set(orders.map((o) => o.id)).size, orders.length)
    assert.equal(levelRows(level), rows)
    assert.equal(s.floor.length, rows)
    assert.ok(s.floor.every((row) => row.length === 8))
    const goods = s.floor.flat()
    const stock = levelStock(level)
    assert.deepEqual(stock, split ? splitStock : challenge ? extendedStock : standardStock)
    for (const [kind, count] of Object.entries(stock)) {
      assert.equal(goods.filter((k) => k === kind).length, count)
      const loads = orders.filter((o) => o.kind === kind).map((o) => o.capacity)
      assert.ok(loads.every((n) => Number.isInteger(n) && n >= 2 && n <= (challenge ? 9 : 10)))
      if (!challenge) {
        assert.equal(loads.length, 2)
        assert.equal(new Set(loads).size, loads.length)
      }
      assert.equal(loads.reduce((sum, n) => sum + n, 0), count)
    }

    // Track each lane as its own queue, independent of the game's rectangular
    // board. A shorter lane should leave empty cells at the back.
    const width = split ? 4 : 8
    const lanes = Array.from({ length: 8 / width }, (_, i) =>
      initial.floor.map((row) => row.slice(i * width, (i + 1) * width)),
    )
    let finished = 0
    for (const column of route) {
      assert.ok(dispatch(s, Number(column) - 1))
      for (let pick; (pick = crossing(s)); ) {
        const { index, kind, car } = pick
        const lane = lanes[Math.floor(index / width)]
        assert.equal(lane[0][index % width], kind)
        lane[0][index % width] = null
        assert.equal(pick.cleared, lane[0].every((item) => !item))
        if (pick.cleared) lane.shift()
        const length = Math.max(...lanes.map((part) => part.length))
        const expected = Array.from({ length }, (_, r) =>
          lanes.flatMap((part) => part[r] ?? Array(width).fill(null)),
        )
        assert.deepEqual(s.floor, expected)
        assert.equal(pick.finished, s.cars[car] === null)
        if (pick.finished) finished++
        else assert.ok(s.cars[car].done < s.cars[car].order.capacity)
      }
    }
    assert.equal(finished, orders.length)
    assert.ok(lanes.every((lane) => lane.length === 0))
    assert.equal(s.picked, rows * 8)
    assert.equal(status(s), 'won')
    assert.equal(available(s, 'milk'), false)
    assert.equal(hint(s), null)
    assert.deepEqual(start(level), initial)
  })

  test(levelNames[level] + ' hints solve rapid and staggered play without mutating snapshots', () => {
    for (const mostSpaceFirst of [true, false]) {
      for (const interval of [0, 1, 5, rows * 8]) {
        const s = start(level)
        for (let i = 0; i < route.length; i++) {
          let action
          while (!action) {
            const before = structuredClone(s)
            action = hint(s)
            assert.deepEqual(s, before)
            if (!action) {
              assert.ok(hasTarget(s), 'no dispatch hint must mean an in-flight order can progress')
              assert.ok(crossing(s, mostSpaceFirst))
            }
          }
          assert.ok(dispatch(s, action.column))
          for (let j = 0; j < interval; j++) if (!crossing(s, mostSpaceFirst)) break
        }
        collect(s)
        assert.equal(status(s), 'won')
      }
    }
  })
})

function play(s, route) {
  const progress = []
  for (const c of route) {
    assert.ok(dispatch(s, Number(c) - 1))
    progress.push(collect(s).length)
  }
  return progress
}

test('a crossing collects exactly its own column from the bottom row', () => {
  const s = start(0)
  assert.ok(dispatch(s, 0))
  assert.ok(dispatch(s, 2))
  const before = structuredClone(s)
  for (const [car, index] of [
    [2, 0],
    [1, 0],
    [0, 3],
    [0, 8],
    [3, 0],
    [0, -1],
  ]) {
    assert.equal(collectAt(s, car, index), null)
  }
  assert.deepEqual(s, before)
  assert.deepEqual(collectAt(s, 0, 1), { car: 0, index: 1, kind: 'milk', finished: false, cleared: false })
  assert.equal(collectAt(s, 0, 1), null)
  assert.equal(s.picked, 1)
  assert.equal(s.floor[0][0], 'milk')
  assert.equal(s.floor[0][1], null)
  assert.deepEqual(s.floor.slice(1), before.floor.slice(1))
})

test('the first three cartons fill a small order and the oats truck needs a second pass', () => {
  const s = start(0)
  assert.deepEqual(s.floor[0].slice(0, 3), ['milk', 'milk', 'milk'])
  assert.equal(s.queues[0][0].capacity, 3)
  assert.deepEqual(hint(s), { column: 0 })
  assert.deepEqual(play(s, '1'), [3])
  assert.ok(s.cars.every((j) => !j))
  assert.equal(s.queues[1][0].capacity, 7)
  assert.ok(dispatch(s, 1))
  const hits = collect(s)
  assert.equal(hits.length, 7)
  assert.ok(hits[4].cleared)
  assert.deepEqual(
    hits.map((p) => p.index),
    [3, 4, 5, 6, 7, 0, 1],
  )
  assert.equal(hits[6].finished, true)
})

test('a waiting tea order reveals chips and then sweeps an entire row', () => {
  const s = start(0)
  assert.deepEqual(play(s, '1231'), [3, 7, 5, 4])
  assert.deepEqual(hint(s), { column: 1 })
  assert.equal(available(s, 'tea'), false)
  assert.deepEqual(play(s, '2'), [0])
  assert.equal(s.queues[1][0].kind, 'chips')
  assert.equal(s.cars[0].done, 0)
  assert.ok(dispatch(s, 1))
  const hits = collect(s)
  assert.equal(hits.length, 13)
  assert.equal(hits.filter((p) => p.cleared).length, 2)
  assert.equal(hits.filter((p) => p.finished).length, 2)
  assert.equal(s.picked, 32)
  assert.ok(s.cars.every((j) => !j))
})

test('both sizes of cola unlock viable but different openings', () => {
  const small = start(1),
    large = start(1)
  assert.deepEqual(
    small.queues.map((q) => q[0].kind),
    ['cola', 'jam', 'cola'],
  )
  assert.deepEqual(
    small.queues.map((q) => q[0].capacity),
    [4, 4, 8],
  )
  assert.deepEqual(play(small, '1'), [4])
  assert.ok(small.cars.every((j) => !j))
  assert.deepEqual(play(large, '3'), [4])
  assert.equal(large.cars[0].done, 4)
  assert.deepEqual(hint(small), { column: 1 })
  assert.deepEqual(hint(large), { column: 1 })
  assert.deepEqual(play(small, '22'), [0, 8])
  assert.deepEqual(play(large, '22'), [0, 12])
  assert.equal(small.floor.length, 8)
  assert.equal(large.floor.length, 7)
  play(small, '313323211')
  play(large, '311323121')
  assert.equal(status(small), 'won')
  assert.equal(status(large), 'won')
})

test('a matching package behind the last truck remains reachable until the last item is taken', () => {
  const s = start(1)
  for (const column of [-1, 1.5, 3]) assert.equal(dispatch(s, column), false)
  for (const column of [2, 2, 1]) assert.ok(dispatch(s, column))
  for (let i = 1; i < 8; i++) collectAt(s, 0, i)
  assert.equal(s.cars[0].done, 3)
  assert.ok(hasTarget(s))
  assert.equal(status(s), 'playing')
  assert.ok(collectAt(s, 0, 0))
  assert.equal(hasTarget(s), false)
  assert.equal(status(s), 'stuck')
  const before = structuredClone(s)
  assert.equal(dispatch(s, 1), false)
  assert.equal(crossing(s), null)
  assert.equal(hint(s), null)
  assert.deepEqual(s, before)
})

test('two cola capacities can split a row, but never double collect the same item', () => {
  const s = start(1)
  for (const column of [0, 2]) assert.ok(dispatch(s, column))
  assert.equal(hasTarget(s), true)
  assert.equal(hint(s), null)
  assert.ok(collectAt(s, 1, 0))
  assert.equal(collectAt(s, 0, 0), null)
  assert.ok(collectAt(s, 0, 1))
  assert.deepEqual(
    collect(s).map((p) => p.car),
    [1, 1],
  )
  assert.equal(s.cars[0].done, 1)
  assert.equal(s.cars[1].done, 3)
  assert.equal(hasTarget(s), false)
  assert.equal(hint(s), null)
})

// Check all orderings of single-item pickups, even those the belt cannot
// schedule. Copies of a kind within one lane are interchangeable. The split
// level uses disjoint kinds, checked below. Count each linked pair only once.
for (const [level, solutions] of challenges) {
  test(levelNames[level] + ' accepts exactly the expected routes for arbitrary pickup timing', () => {
    const initial = start(level)
    const seen = new Set()
    const won = new Set()
    function visit(s, prefix) {
      const key = JSON.stringify([
        s.queues.map(q => q.length), s.floor, prefix,
        s.cars.filter(Boolean).map(j => j.order.kind + (j.order.capacity - j.done)).sort(),
      ])
      if (seen.has(key)) return
      seen.add(key)
      const outcome = status(s)
      if (outcome !== 'playing') {
        assert.equal(outcome, prefix === null ? 'stuck' : 'won')
        if (outcome === 'won') won.add(prefix)
        return
      }
      s.cars.forEach((job, car) => {
        if (!job) return
        const index = s.floor[0].indexOf(job.order.kind)
        if (index < 0) return
        const next = structuredClone(s)
        assert.ok(collectAt(next, car, index))
        visit(next, prefix)
      })
      for (const c of s.queues.keys()) {
        if (dispatchGroup(s, c)[0] !== c) continue
        const next = structuredClone(s)
        assert.ok(dispatch(next, c))
        const path = prefix === null ? null : prefix + (c + 1)
        visit(next, path && solutions.some(r => r.startsWith(path)) ? path : null)
      }
    }
    visit(initial, '')
    assert.deepEqual(won, new Set(solutions))
  })
}

test('looking ahead up to six dispatches fails on all four-queue puzzles', () => {
  for (const [level, solutions] of challenges) {
    for (const early of [false, true]) {
      const analysis = analyzeChallenge(start(level), early)
      assert.equal(analysis.wins, solutions.length)
      assert.deepEqual(analysis.policy, [0, 0, 0, 0, 0, 0])
      assert.ok(analysis.traps >= 5)
    }
  }
})

test('the optional loss review finds the first bad click, not the first difference from a hint', () => {
  const review = (level, route) => reviewDispatches(level, Array.from(route, c => Number(c) - 1))
  for (const [level, solutions] of challenges) {
    for (const solution of solutions) assert.equal(review(level, solution), null)
  }
  assert.equal(review(2, '2244133331132121244').step, 1)
  assert.equal(review(2, '1333114223112242344').step, 10)
  assert.equal(review(3, '333233444122221141').step, 9)
  assert.equal(review(4, '321124412413213').step, 14)
  assert.equal(review(4, alternateLinks), null)
})

test('identical first loads can start a long dead end even with all slots free after five full trucks', () => {
  const s = start(2)
  const first = structuredClone(s)
  assert.deepEqual(play(s, '2'), [5])
  assert.deepEqual(play(first, '1'), [5])
  assert.deepEqual(s.floor, first.floor)
  assert.equal(hint(s), null)
  assert.ok(hint(first))
  play(s, '2441')
  assert.deepEqual(s.cars, [null, null, null])
  assert.equal(s.picked, 30)
  play(s, '33331132121244')
  assert.equal(s.picked, 85)
  assert.equal(status(s), 'stuck')
})

test('level three can strand the last jam order at 85/96 after picking the smaller cola order', () => {
  const s = start(2)
  play(s, '313311422')
  assert.equal(s.picked, 37)
  assert.deepEqual(s.floor[0].filter(Boolean), ['cola', 'cola', 'cola'])
  assert.deepEqual(hint(s), { column: 0 })
  const trap = structuredClone(s)
  play(trap, '3')
  play(s, '1')
  assert.equal(trap.picked, s.picked)
  assert.equal(hint(trap), null)
  play(trap, '132241244')
  assert.equal(trap.picked, 85)
  assert.deepEqual(trap.floor, [
    ['jam', 'jam', 'jam', null, null, null, null, null],
    [...Array(6).fill('oats'), 'tea', 'chips'],
  ])
  assert.deepEqual(trap.cars.map(({ order, done }) => [order.kind, done, order.capacity]), [
    ['oats', 2, 8], ['tea', 5, 6], ['chips', 5, 6],
  ])
  assert.deepEqual(trap.queues.map(q => q.map(o => [o.kind, o.capacity])), [[], [], [], [['jam', 3]]])
  assert.equal(dispatch(trap, 3), false)
  assert.equal(hasTarget(trap), false)
  assert.equal(status(trap), 'stuck')
  play(s, '1242443342')
  assert.equal(status(s), 'won')
})

test('the two lanes advance independently and the same jam pickup opens different futures', () => {
  const s = start(3)
  const left = new Set(s.floor.flatMap(row => row.slice(0, 4)))
  assert.ok(s.floor.every(row => row.slice(4).every(kind => !left.has(kind))))
  const before = structuredClone(s.floor)
  play(s, '3332')
  assert.deepEqual(s.floor.map(row => row.slice(4)), before.map((row, i) =>
    i === 0 ? ['jam', 'jam', null, null] : row.slice(4)))
  assert.deepEqual(s.floor[0].slice(0, 4), [null, null, 'tea', 'tea'])
  play(s, '3344')
  const other = structuredClone(s)
  assert.deepEqual(play(s, '1'), [6])
  assert.deepEqual(play(other, '4'), [6])
  assert.deepEqual(s.floor, other.floor)
  assert.ok(hint(s))
  assert.equal(hint(other), null)
  play(other, '122221141')
  assert.equal(other.picked, 75)
  assert.equal(status(other), 'stuck')
})

test('linked orders are atomic, either end works, and one spare slot can be unusable', () => {
  const s = start(4)
  const initial = structuredClone(s)
  assert.equal(dispatch(s, 1), false)
  assert.deepEqual(s, initial)
  play(s, '3')
  const other = structuredClone(s)
  assert.ok(dispatch(s, 1))
  assert.ok(dispatch(other, 2))
  assert.deepEqual(other, s)
  assert.equal(s.cars.filter(Boolean).length, 3)
  collect(s)
  assert.equal(s.cars.filter(Boolean).length, 2)
  play(s, '1124412413213')
  assert.equal(s.picked, 77)
  assert.equal(status(s), 'stuck')
  assert.equal(s.cars.filter(Boolean).length, 2)
  const blocked = structuredClone(s)
  for (const i of [2, 3]) assert.equal(dispatch(s, i), false)
  assert.deepEqual(s, blocked)
  assert.equal(hint(s), null)
})

// Count ordered sequences of clicks with every cascade completed before the
// next click, using the latest possible release for duplicate tickets.
// Also measure how many times a solution must send an empty car.
function analyze(level, mostSpaceFirst = true) {
  const cache = new Map()
  function visit(s) {
    // Keep even states with different car assignments distinct from one another.
    const key = JSON.stringify(s)
    if (cache.has(key)) return cache.get(key)
    if (status(s) === 'won') return { wins: 1, minWaits: 0, forced: 0, delayed: 0 }
    const winningColumns = []
    let wins = 0
    let minWaits = Infinity
    let forced = Infinity
    let delayed = Infinity
    let choices = 0
    let live = 0
    for (const column of s.queues.keys()) {
      if (dispatchGroup(s, column)[0] !== column) continue
      const child = structuredClone(s)
      if (!dispatch(child, column)) continue
      choices++
      let waits = 1
      while (crossing(child, mostSpaceFirst)) waits = 0
      if (status(child) !== 'stuck') live++
      const result = visit(child)
      if (result.wins > 0) winningColumns.push(column)
      wins += result.wins
      minWaits = Math.min(minWaits, waits + result.minWaits)
      forced = Math.min(forced, result.forced)
      delayed = Math.min(delayed, result.delayed)
    }
    // Count only decisions with alternatives. Delayed mistakes leave the game
    // playable even though no future sequence can complete all the orders.
    if (winningColumns.length === 1) {
      if (choices > 1) forced++
      if (live > 1) delayed++
    }
    const action = hint(s)
    if (wins > 0) assert.ok(winningColumns.includes(action?.column))
    else assert.equal(action, null)
    cache.set(key, { wins, minWaits, forced, delayed })
    return cache.get(key)
  }
  return visit(start(level))
}

const settled = [
  { wins: 4839, minWaits: 1, forced: 0, delayed: 0 },
  { wins: 1821, minWaits: 2, forced: 0, delayed: 0 },
  { wins: 3, minWaits: 2, forced: 17, delayed: 8 },
  { wins: 1, minWaits: 6, forced: 17, delayed: 15 },
  { wins: 1, minWaits: 5, forced: 15, delayed: 12 },
]

test('all settled states give sound hints, counting a pair as one decision', () => {
  assert.deepEqual(levelNames.map((_, level) => analyze(level)), settled)
})

test('challenge routes work with the earliest possible release of duplicate orders', () => {
  for (const [level, solutions] of challenges) {
    assert.deepEqual(analyze(level, false), settled[level])
    for (const route of solutions) {
      const s = start(level)
      for (const col of route) {
        const column = Number(col) - 1
        for (const member of dispatchGroup(s, column)) {
          const order = s.queues[member][0]
          assert.ok(!s.cars.some((j) => j?.order.kind === order.kind))
        }
        assert.ok(dispatch(s, column))
        while (crossing(s, false)) {}
      }
      assert.equal(status(s), 'won')
    }
  }
})
