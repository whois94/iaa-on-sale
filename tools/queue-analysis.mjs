// Offline comparison for docs/four-order-queues.md. No game configuration is changed.
// node --experimental-strip-types tools/queue-analysis.mjs [--all] [--belt]
import assert from 'node:assert/strict'
import { start, centersFor } from './legacy-layouts.mjs'
import { dispatch, collectAt, hasTarget, status, available } from '../src/rules.ts'

const level = 2
const labels = { milk: 'M', oats: 'O', tea: 'T', chips: 'P', cola: 'C', jam: 'J' }
const name = (o) => labels[o.kind] + o.capacity
const original = start(level).queues.map((q) => q.map(name))
const base = original.flat()
assert.equal(
  base.join(' '),
  'O7 M4 T7 P9 O5 C3 P3 J8 C9 M8 T5 J4',
  'Rebaseline the comparison after changing the puzzle',
)
const samples = {
  current: original,
  shortcut: ['O7 M4 T7', 'C3 P3 J8', 'C9 M8 T5', 'O5 J4 P9'].map((s) => s.split(' ')),
  fork: ['O7 C9 T5', 'T7 P9 J8', 'O5 M4 C3', 'M8 J4 P3'].map((s) => s.split(' ')),
  strict: ['O7 C9 T5', 'M4 J4 C3', 'T7 P3 J8', 'M8 O5 P9'].map((s) => s.split(' ')),
  strictThree: ['O7 M4 J4 C3', 'T7 P3 J8 P9', 'O5 C9 M8 T5'].map((s) => s.split(' ')),
  contested: ['O4 J4 C3 P8', 'M4 T5 M5 O3', 'C5 J3 M3 P4', 'C4 O5 T7 J5'].map((s) => s.split(' ')),
  longer: ['M4 J4 T3 P8', 'M5 C4 O5 T5', 'O4 C3 J8 T4', 'P4 C5 M3 O3'].map((s) => s.split(' ')),
}
function initial(queues) {
  const s = start(level)
  let id = 0
  s.queues = queues.map((q) =>
    q.map((text) => ({
      kind: Object.keys(labels).find((k) => labels[k] === text[0]),
      capacity: Number(text.slice(1)),
      id: id++,
    })),
  )
  for (const k in labels)
    assert.equal(
      s.queues
        .flat()
        .filter((o) => o.kind === k)
        .reduce((n, o) => n + o.capacity, 0),
      12,
    )
  return s
}

function settle(child, early = false) {
  while (hasTarget(child)) {
    for (const [col, kind] of child.floor[0].entries()) {
      if (!kind) continue
      let car = -1,
        need = early ? Infinity : 0
      child.cars.forEach((j, c) => {
        if (j?.order.kind !== kind) return
        const remaining = j.order.capacity - j.done
        if (early ? remaining < need : remaining > need) {
          need = remaining
          car = c
        }
      })
      if (car >= 0) assert.ok(collectAt(child, car, col))
    }
  }
}

// Both milk orders look useful with six cartons in view. The four-unit
// order fills immediately but consumes four of the eight needed later.
function checkMilkChoice() {
  function trace(route) {
    const s = initial(samples.fork)
    return Array.from(route, (n) => {
      assert.ok(dispatch(s, Number(n) - 1))
      settle(s)
      return [s.picked, s.cars.filter(Boolean).length]
    })
  }
  const prefix = [
    [5, 1],
    [5, 2],
    [14, 1],
    [18, 2],
  ]
  assert.deepEqual(trace('11134'), [...prefix, [34, 0]])
  assert.deepEqual(trace('111334422'), [...prefix, [22, 2], [34, 1], [38, 1], [38, 2], [38, 3]])
}
checkMilkChoice()

// First solve the physics-independent part once. Make each ticket a separate
// queue. Each node records the outcome of exposing any remaining ticket next.
// Symmetric vehicles can be identified by their product and remaining capacity.
function graph(cards, early = false) {
  const nodes = [],
    seen = new Map()
  function add(s, mask) {
    if (status(s) === 'stuck') return -1
    const waiting = s.cars
      .filter(Boolean)
      .map((j) => labels[j.order.kind] + (j.order.capacity - j.done))
      .sort()
    const key = [mask, s.picked, s.floor[0]?.map((k) => labels[k] ?? '-').join(''), ...waiting].join('/')
    if (seen.has(key)) return seen.get(key)
    const id = nodes.length
    const v = { picked: s.picked, next: new Int32Array(cards.length).fill(-1), green: 0 }
    nodes.push(v)
    seen.set(key, id)
    for (let i = 0; i < cards.length; i++) {
      if (mask & (1 << i)) continue
      if (available(s, s.queues[i][0].kind)) v.green |= 1 << i
      const child = structuredClone(s)
      assert.ok(dispatch(child, i))
      settle(child, early)
      v.next[i] = add(child, mask | (1 << i))
    }
    return id
  }
  add(initial(cards.map((t) => [t])), 0)
  return nodes
}

// Restrict the graph to the visible queue heads. In one arrangement the
// dispatched mask uniquely determines every column offset. Cache by node.
// Each minimum is taken independently over all winning routes.
function counter(nodes, lengths) {
  const stamp = new Uint32Array(nodes.length)
  const wins = new Float64Array(nodes.length)
  const waits = new Uint8Array(nodes.length),
    forced = new Uint8Array(nodes.length)
  const delayed = new Uint8Array(nodes.length),
    greenOnly = new Uint8Array(nodes.length)
  let serial = 0,
    layout
  function visit(id, pos) {
    if (stamp[id] === serial) return wins[id]
    stamp[id] = serial
    const v = nodes[id]
    if (v.picked === 72) {
      greenOnly[id] = 1
      return (wins[id] = 1)
    }
    let count = 0,
      choices = 0,
      viable = 0,
      live = 0,
      hasGreen = false
    let w = 99,
      f = 99,
      d = 99,
      anyPolicy = 0,
      greenPolicy = 0
    for (let c = 0; c < lengths.length; c++) {
      const off = (pos >>> (3 * c)) & 7
      if (off === lengths[c]) continue
      choices++
      const ticket = layout[c][off]
      if (v.green & (1 << ticket)) hasGreen = true
      const next = v.next[ticket]
      if (next === -1) continue
      live++
      const child = visit(next, pos + (1 << (3 * c)))
      if (!child) continue
      viable++
      count += child
      const empty = nodes[next].picked === v.picked
      w = Math.min(w, waits[next] + Number(empty))
      f = Math.min(f, forced[next])
      d = Math.min(d, delayed[next])
      anyPolicy |= greenOnly[next]
      if (!empty) greenPolicy |= greenOnly[next]
    }
    waits[id] = w
    forced[id] = f + Number(viable === 1 && choices > 1)
    delayed[id] = d + Number(viable === 1 && live > 1)
    greenOnly[id] = hasGreen ? greenPolicy : anyPolicy
    return (wins[id] = count)
  }
  return (columns, paths = false) => {
    serial++
    layout = columns
    const total = visit(0, 0)
    if (!total) return null
    const result = {
      wins: total,
      waits: waits[0],
      forced: forced[0],
      delayed: delayed[0],
      greenOnly: greenOnly[0],
    }
    if (paths) {
      result.routes = []
      function walk(id, pos, prefix) {
        if (nodes[id].picked === 72) result.routes.push(prefix)
        layout.forEach((q, c) => {
          const off = (pos >>> (3 * c)) & 7
          if (off >= q.length) return
          const next = nodes[id].next[q[off]]
          if (next >= 0 && wins[next]) walk(next, pos + (1 << (3 * c)), prefix + (c + 1))
        })
      }
      walk(0, 0, '')
      assert.equal(result.routes.length, total)
    }
    return result
  }
}

const dag = graph(base)
const earlyDag = graph(base, true)
const four = counter(dag, [3, 3, 3, 3])
const indexed = (qs) => qs.map((q) => q.map((t) => base.indexOf(t)))
const median = (arr) => {
  const a = arr.toSorted((x, y) => x - y)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
function variations() {
  const splits = []
  for (let c = 0; c < 3; c++)
    for (let n = 1; n <= 3; n++) {
      const qs = indexed(original)
      qs.push(qs[c].splice(n))
      splits.push(
        counter(
          dag,
          qs.map((q) => q.length),
        )(qs).wins,
      )
    }
  console.log('Split one queue, winning routes:', splits)
  const options = []
  for (let i = 0; i < 64; i++) {
    const qs = indexed(original)
    const removed = qs.map((q, c) => q.splice((i >> (c * 2)) & 3, 1)[0])
    for (const p of ['012', '021', '102', '120', '201', '210']) {
      const r = four([...qs, Array.from(p, (n) => removed[n])])
      if (r) options.push(r)
    }
  }
  console.log('Extract one per queue:', {
    solved: options.length,
    medianWins: median(options.map((r) => r.wins)),
    medianWaits: median(options.map((r) => r.waits)),
    medianForced: median(options.map((r) => r.forced)),
    lessThanFiveWaits: options.filter((r) => r.waits < 5).length,
    lessThanEightForced: options.filter((r) => r.forced < 8).length,
    greenOnly: options.filter((r) => r.greenOnly).length,
  })
}
function census(n) {
  const h = 12 / n,
    qs = Array.from({ length: n }, () => Array(h).fill(0))
  const count = counter(
    dag,
    qs.map((q) => q.length),
  )
  const histogram = {
    wins: new Uint32Array(369601),
    waits: new Uint32Array(13),
    forced: new Uint32Array(13),
    delayed: new Uint32Array(13),
  }
  let checked = 0,
    solved = 0,
    sum = 0
  // Fill row by row. Sorting just the heads counts column permutations once.
  function permute(i, mask) {
    const c = i % n,
      depth = Math.floor(i / n)
    let candidates = mask
    if (!depth && c) candidates &= ~((2 << qs[c - 1][0]) - 1)
    while (candidates) {
      const bit = candidates & -candidates
      candidates -= bit
      qs[c][depth] = 31 - Math.clz32(bit)
      if (i < 11) {
        permute(i + 1, mask ^ bit)
        continue
      }
      checked++
      const r = count(qs)
      if (!r) continue
      solved++
      sum += r.wins
      histogram.wins[r.wins]++
      histogram.waits[r.waits]++
      histogram.forced[r.forced]++
      histogram.delayed[r.delayed]++
    }
  }
  permute(0, (1 << 12) - 1)
  assert.equal(checked, n === 4 ? 19958400 : 79833600)
  function stats(hist) {
    let k = 0
    const middle = []
    const ranks = [Math.floor((solved - 1) / 2), Math.floor(solved / 2)]
    for (let i = 0; i < hist.length; i++) {
      for (const rank of ranks) if (k <= rank && k + hist[i] > rank) middle.push(i)
      k += hist[i]
    }
    assert.equal(k, solved)
    return [hist.findIndex((x) => x > 0), median(middle), hist.findLastIndex((x) => x > 0)]
  }
  console.log(n + ' columns, min/median/max', {
    checked,
    solved,
    sum,
    unique: histogram.wins[1],
    ...Object.fromEntries(Object.entries(histogram).map(([k, h]) => [k, stats(h)])),
  })
  return sum
}
if (process.argv.includes('--all')) {
  // Each successful permutation of order identities occurs in exactly
  // multinomial(12; h,...,h) / n! layouts, counting its individual route.
  assert.equal(census(4) * 3, census(3) * 8)
}
variations()
const replay = process.argv.includes('--belt') ? await conveyor() : null
for (const [key, qs] of Object.entries(samples)) {
  const cards = qs.flat().length === 16 ? qs.flat() : base
  assert.equal(new Set(cards).size, cards.length)
  assert.deepEqual(qs.flat().toSorted(), cards.toSorted())
  const evaluate = (nodes) =>
    counter(
      nodes,
      qs.map((q) => q.length),
    )(
      qs.map((q) => q.map((t) => cards.indexOf(t))),
      true,
    )
  const result = evaluate(cards === base ? dag : graph(cards))
  const early = evaluate(cards === base ? earlyDag : graph(cards, true))
  assert.deepEqual(result.routes, early.routes)
  console.log(key, result)
  if (replay) for (const route of result.routes) replay(qs, route)
}

// The pickup X coordinate of a package stays fixed through every row shift.
// Replay crossings with both frequent input and waiting for all pickups.
async function conveyor() {
  const { rowDuration } = await import('../src/piles.ts')
  const { collectPasses } = await import('../src/conveyor.ts')
  const { enter, advance } = await import('../src/track.ts')
  const { floor } = start(level)
  const centers = centersFor(floor, level)
  function run(qs, route, dt, halfWidth, pause, fast) {
    const s = initial(qs)
    const lane = { phases: [null, null, null], targets: [], shiftLeft: 0, halfWidth }
    let sent = 0,
      wait = 0
    for (let t = 0; t < 400; t += dt) {
      if (status(s) !== 'playing') return s.picked
      const ready = fast || (!hasTarget(s) && lane.shiftLeft === 0)
      if (ready) wait -= dt
      const slot = s.cars.indexOf(null)
      if (ready && wait <= 0 && slot >= 0 && sent < route.length) {
        assert.ok(dispatch(s, Number(route[sent++]) - 1))
        lane.phases[slot] = enter(
          lane.phases.filter((p) => p !== null),
          halfWidth,
        )
        wait = pause
      }
      const row = centers[floor.length - s.floor.length]
      lane.targets = s.floor[0].map((k, i) => (k ? row[i] : null))
      const last = collectPasses(s, lane, dt).at(-1)
      lane.shiftLeft = last?.cleared ? rowDuration - (dt - last.time) : Math.max(0, lane.shiftLeft - dt)
      lane.phases = lane.phases.map((p, i) => (s.cars[i] ? advance(p, dt, halfWidth) : null))
    }
    throw Error('Replay timed out')
  }
  return (qs, route) => {
    const results = [{}, {}]
    for (const [i, fast] of [false, true].entries())
      for (const w of [7.04, 7.33, 7.6])
        for (const dt of [1 / 60, 0.05, 0.15])
          for (const pause of [0, 0.1, 0.25, 0.5, 1, 2, 3, 4]) {
            const picked = run(qs, route, dt, w, pause, fast)
            results[i][picked] = (results[i][picked] ?? 0) + 1
          }
    console.log(route, 'picked (wait, fast)', ...results)
  }
}
