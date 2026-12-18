// Offline counterfactual only. Run from the project root:
// node --experimental-strip-types tools/swap-analysis.mjs
import assert from 'node:assert/strict'
import { start, levelNames, centersFor } from './legacy-layouts.mjs'
import { dispatch, collectAt, status, hasTarget } from '../src/rules.ts'

const modes = ['front', 'adjacent', 'vertical', 'pair', 'ticket']
const glyph = { milk: 'M', tea: 'T', jam: 'J', cola: 'C', oats: 'O', chips: 'P' }
const capacity = (job) => job.order.capacity
const encode = (row) => row.map((k) => glyph[k] ?? '-').join('')
const queues = (s) => s.queues.map((q) => q.map((o) => o.id).join('.')).join('/')
const trucks = (s) =>
  s.cars
    .filter(Boolean)
    .map((j) => glyph[j.order.kind] + (capacity(j) - j.done))
    .sort()
    .join(',')
const key = (s) => queues(s) + '|' + trucks(s) + '|' + s.floor.map(encode).join('')
const copy = (s) => ({
  floor: s.floor.map((row) => row.slice()),
  queues: s.queues.map((q) => q.slice()),
  cars: s.cars.map((j) => j && { ...j }),
  picked: s.picked,
})

// Settled decision points only. When two trucks can take a piece, deliberately
// fill the one with most room first. This delays releasing space for new orders.
function settle(s) {
  while (hasTarget(s)) {
    const row = s.floor[0]
    for (const [i, kind] of row.entries()) {
      if (!kind) continue
      let car = -1,
        need = 0
      for (const [id, j] of s.cars.entries()) {
        if (j?.order.kind === kind && capacity(j) - j.done > need) {
          car = id
          need = capacity(j) - j.done
        }
      }
      if (car >= 0) assert.ok(collectAt(s, car, i))
    }
  }
  return s
}
function send(s, col) {
  const child = copy(s)
  assert.ok(dispatch(child, col))
  return settle(child)
}
function* choices(s) {
  if (!s.cars.includes(null)) return
  for (const [col, q] of s.queues.entries()) if (q.length) yield col
}

// Rows count up from the bottom and columns from the left, both starting at 0.
function* swaps(s, mode) {
  if (mode === 'ticket') {
    for (const [i, q] of s.queues.entries()) {
      if (q.length >= 2 && (q[0].kind !== q[1].kind || q[0].capacity !== q[1].capacity)) yield [i]
    }
    return
  }
  const floor = s.floor
  // A single lift of two neighboring identical packs on each of the first
  // two rows. This is an atomic exchange, so there is no pickup in between.
  if (mode === 'pair') {
    if (floor.length < 2) return
    const [lower, upper] = floor
    for (let x = 0; x < lower.length - 1; x++) {
      if (
        lower[x] &&
        upper[x] &&
        lower[x] !== upper[x] &&
        lower[x] === lower[x + 1] &&
        upper[x] === upper[x + 1]
      )
        yield [x, 0, 1, 2]
    }
    return
  }
  for (let a = 0; a < floor.length - 1; a++) {
    if (a > 0 && mode === 'front') break
    for (let b = a + 1; b < floor.length; b++) {
      if (mode !== 'vertical' && b > a + 1) break
      for (const [col, k] of floor[a].entries()) {
        if (k && floor[b][col] && k !== floor[b][col]) yield [col, a, b]
      }
    }
  }
}
function exchange(s, [x, a, b, width = 1]) {
  const c = copy(s)
  if (a === undefined) {
    const q = c.queues[x]
    ;[q[0], q[1]] = [q[1], q[0]]
  } else {
    const f = c.floor
    for (let i = x; i < x + width; i++) {
      ;[f[a][i], f[b][i]] = [f[b][i], f[a][i]]
    }
  }
  return settle(c)
}

function analyze(level) {
  const initial = start(level)
  const solves = new Map(),
    baseline = new Map()
  // Retain one witness for each state. The graph is acyclic without extra moves.
  function solution(s) {
    if (status(s) === 'won') return ''
    if (status(s) === 'stuck') return null
    const k = key(s)
    if (!solves.has(k)) {
      let suffix = null
      for (const col of choices(s)) {
        const path = solution(send(s, col))
        if (path !== null) {
          suffix = String(col + 1) + path
          break
        }
      }
      solves.set(k, suffix)
    }
    return solves.get(k)
  }
  function walk(s, path) {
    if (baseline.has(key(s))) return
    baseline.set(key(s), { s, path })
    for (const col of choices(s)) walk(send(s, col), path + (col + 1))
  }
  walk(initial, '')
  assert.notEqual(solution(initial), null)
  const stalls = [],
    mistakes = []
  for (const { s, path } of baseline.values()) {
    if (status(s) === 'stuck') stalls.push({ s, path })
    if (solution(s) === null) continue
    for (const col of choices(s)) {
      const child = send(s, col)
      if (solution(child) === null) mistakes.push({ s, path, col, child })
    }
  }
  mistakes.sort((a, b) => a.path.length - b.path.length)
  stalls.sort((a, b) => a.path.length - b.path.length)
  const result = {
    level: levelNames[level],
    orders: initial.queues.map((q) => q.map((o) => glyph[o.kind] + o.capacity).join(' ')),
    baseline: baseline.size,
    stalls: stalls.length,
    losingDispatches: mistakes.length,
    initialChoices: {},
    singleSwap: {},
    budgets: [],
    examples: {},
  }
  for (const mode of modes) {
    result.initialChoices[mode] = [...swaps(initial, mode)].length
    let preventive = 0,
      givesSlot = 0,
      consumes = 0,
      solvesStall = 0
    // Can the one move, spent BEFORE a previously losing dispatch, make the
    // same ticket winnable? Ticket exchange may expose a different ticket;
    // report this separately as a change to the next action, not a rescue.
    for (const { s, path, col } of mistakes) {
      for (const move of swaps(s, mode)) {
        if (mode === 'ticket' && move[0] !== col) continue
        const changed = exchange(s, move)
        const after = send(changed, col)
        const suffix = solution(after)
        if (suffix === null) continue
        preventive++
        if (mode === 'front' && !result.examples.plan) {
          result.examples.plan = {
            path,
            rows: s.floor.slice(0, 2).map(encode),
            trucks: trucks(s),
            move,
            col: col + 1,
            suffix,
          }
        }
        break
      }
    }
    // If blocked, only an exposed matching product can advance a truck.
    for (const { s, path } of stalls) {
      let any = false,
        free = false,
        win = false
      for (const move of swaps(s, mode)) {
        const [x, a, b] = move
        if (a !== 0 || !s.cars.some((j) => j.order.kind === s.floor[b][x])) continue
        const after = exchange(s, move)
        any ||= after.picked > s.picked
        free ||= after.cars.includes(null)
        const suffix = solution(after)
        if (suffix !== null) {
          win = true
          if (mode === 'front' && !result.examples.rescue) {
            result.examples.rescue = {
              path,
              rows: s.floor.slice(0, 2).map(encode),
              trucks: trucks(s),
              move,
              suffix,
            }
          }
          break
        }
      }
      consumes += +any
      givesSlot += +free
      solvesStall += +win
    }
    result.singleSwap[mode] = { preventive, consumes, givesSlot, solvesStall }
  }

  // Check whether a move can bypass the need for speculative dispatches.
  // This counts dispatches with no immediate target, never elapsed seconds.
  const costs = new Map()
  function minIdle(s, credits, waiting = false) {
    if (status(s) === 'won') return 0
    const k = Number(waiting) + '|' + credits + '|' + key(s)
    if (!costs.has(k)) {
      let best = Infinity
      for (const col of choices(s)) {
        const next = send(s, col)
        best = Math.min(best, Number(next.picked === s.picked) + minIdle(next, credits, waiting))
      }
      if (credits && best !== 0) {
        for (const move of swaps(s, 'front')) {
          const next = exchange(s, move)
          if (waiting && status(s) === 'stuck') break
          if ((waiting || status(s) === 'stuck') && next.picked === s.picked) continue
          best = Math.min(best, minIdle(next, credits - 1, waiting))
          if (!best) break
        }
      }
      costs.set(k, best)
    }
    return costs.get(k)
  }
  result.minimumIdleDispatches = [0, 1, 2, 3].map((credits) => minIdle(initial, credits))
  result.minimumIdleIfMatchingTruckRequired = [0, 1, 2, 3].map((credits) => minIdle(initial, credits, true))
  // Is a previously losing column now playable? Count decisions, not extra
  // click permutations. If forced is set, the next dispatch must be that column
  // but spending credits before it is allowed. In 'stuck' mode a swap must
  // immediately restart collection; otherwise that model ends the attempt.
  const alternatives = new Map()
  function canFinish(s, credits, when, forced = -1) {
    if (forced < 0 && solution(s) !== null) return true
    if (!credits) return forced >= 0 && solution(send(s, forced)) !== null
    const id = when + forced + '|' + credits + '|' + key(s)
    if (!alternatives.has(id)) {
      let found = false
      for (const col of choices(s)) {
        if ((forced < 0 || col === forced) && canFinish(send(s, col), credits, when)) {
          found = true
          break
        }
      }
      const stuck = status(s) === 'stuck'
      if (!found && (when === 'both' || stuck === (when === 'stuck'))) {
        for (const move of swaps(s, 'front')) {
          const after = exchange(s, move)
          if ((stuck || when === 'waiting') && after.picked === s.picked) continue
          if (canFinish(after, credits - 1, when, forced)) {
            found = true
            break
          }
        }
      }
      alternatives.set(id, found)
    }
    return alternatives.get(id)
  }
  // Readable witness. Letters denote a swap at column A=leftmost, B=second...
  // Numbers issue a ticket from its 1-based queue. Keep the no-swap path fixed.
  function witness(s, budget, forced) {
    if (forced < 0 && solution(s) !== null) return solution(s)
    for (const col of choices(s)) {
      if (forced >= 0 && forced !== col) continue
      const next = send(s, col)
      if (canFinish(next, budget, 'both')) return col + 1 + witness(next, budget, -1)
    }
    assert.ok(budget > 0)
    for (const move of swaps(s, 'front')) {
      const next = exchange(s, move)
      if (status(s) === 'stuck' && next.picked === s.picked) continue
      if (canFinish(next, budget - 1, 'both', forced)) {
        return 'ABCDEFGH'[move[0]] + witness(next, budget - 1, forced)
      }
    }
    assert.fail('missing witness')
  }
  for (const credits of [1, 2, 3]) {
    const onlyAfter = mistakes.filter(({ child }) => canFinish(child, credits, 'stuck'))
    const onlyBefore = mistakes.filter(({ s, col }) => canFinish(s, credits, 'before', col))
    const waiting = mistakes.filter(({ s, col }) => canFinish(s, credits, 'waiting', col))
    const both = mistakes.filter(({ s, col }) => canFinish(s, credits, 'both', col))
    const active = both.filter((caseData) => !onlyAfter.includes(caseData))
    assert.equal(active.length, both.length - onlyAfter.length)
    if (active.length && !result.examples.proactive) {
      const { s, path, col } = active[0]
      result.examples.proactive = { path, col: col + 1, answer: path + witness(s, credits, col) }
    }
    result.budgets.push({
      credits,
      solvesStall: stalls.filter(({ s }) => canFinish(s, credits, 'stuck')).length,
      onlyAfter: onlyAfter.length,
      onlyBefore: onlyBefore.length,
      onlyBeforeMatchingTruck: waiting.length,
      anyTime: both.length,
      requiresPlanning: active.length,
    })
  }
  assert.equal(result.budgets[0].solvesStall, result.singleSwap.front.solvesStall)
  return result
}

// Optional physical replay. Pass a level number, route, and seconds of idle
// time between decisions. A swap changes the package, not its cell's center.
async function replay(level, route, pause) {
  const { rowDuration } = await import('../src/piles.ts')
  const { collectPasses } = await import('../src/conveyor.ts')
  const { enter, advance } = await import('../src/track.ts')
  const s = start(level)
  const centers = centersFor(s.floor, level)
  const dt = 1 / 60,
    halfWidth = 7.04
  const lane = { halfWidth, phases: [null, null, null], targets: [], shiftLeft: 0 }
  let t = 0
  const trace = []
  for (const cmd of route) {
    if (/^[1-3]$/.test(cmd)) {
      const car = s.cars.indexOf(null)
      if (!dispatch(s, Number(cmd) - 1)) break
      lane.phases[car] = enter(
        lane.phases.filter((n) => n !== null),
        halfWidth,
      )
    } else {
      const x = 'ABCDEFGH'.indexOf(cmd)
      assert.ok(
        [...swaps(s, 'front')].some(([col]) => col === x),
        'illegal swap: ' + cmd,
      )
      ;[s.floor[0][x], s.floor[1][x]] = [s.floor[1][x], s.floor[0][x]]
    }
    const start = t
    let wait = pause
    while (hasTarget(s) || lane.shiftLeft > 0 || wait > 0) {
      if (!hasTarget(s) && lane.shiftLeft === 0) wait -= dt
      const row = centers.length - s.floor.length
      lane.targets = s.floor[0]?.map((k, i) => (k ? centers[row][i] : null)) ?? []
      const hits = collectPasses(s, lane, dt)
      lane.shiftLeft = Math.max(0, lane.shiftLeft - dt)
      if (hits.at(-1)?.cleared && s.floor.length) lane.shiftLeft = rowDuration - dt + hits.at(-1).time
      lane.phases = lane.phases.map((p, i) => (s.cars[i] ? advance(p, dt, halfWidth) : null))
      t += dt
      assert.ok(t - start < 120 + pause)
    }
    trace.push({
      cmd,
      picked: s.picked,
      rows: s.floor.slice(0, 2).map(encode),
      trucks: trucks(s),
      state: status(s),
    })
  }
  console.log(JSON.stringify({ level: level + 1, route, pause, trace }, null, 2))
}

if (process.argv[2] === '--trace') {
  const [level, route, pause = '0.25'] = process.argv.slice(3)
  assert.ok(
    levelNames[Number(level) - 1] && /^[123A-H]+$/.test(route) && Number(pause) >= 0 && Number(pause) <= 30,
  )
  await replay(Number(level) - 1, route, Number(pause))
} else {
  for (let level = 0; level < levelNames.length; level++) console.log(JSON.stringify(analyze(level), null, 2))
}
