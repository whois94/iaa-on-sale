// node --experimental-strip-types tools/challenge-analysis.mjs
// Compare the information available to a short-horizon player with full search.
// Always finish current pickups. At a tie between cars, fill the one with
// the most space first (or the least space with --early).
import { pathToFileURL } from 'node:url'
import { collectAt, dispatch, levelNames, start, status } from '../src/rules.ts'

export function settle(s, early = false) {
  const space = (j) => j.order.capacity - j.done
  while (s.floor.length) {
    let car = -1
    for (const [i, job] of s.cars.entries()) {
      if (!job || !s.floor[0].includes(job.order.kind)) continue
      if (car < 0 || (early ? -1 : 1) * (space(job) - space(s.cars[car])) > 0) car = i
    }
    if (car < 0) break
    collectAt(s, car, s.floor[0].indexOf(s.cars[car].order.kind))
  }
  return s
}

// A pair is a single choice regardless of which end the player taps.
// Future rows can differ between states with identical total progress.
export function analyzeChallenge(initial, early = false) {
  const cache = new Map()
  function visit(s) {
    const key = JSON.stringify([s.queues.map(q => q.length), s.floor,
      s.cars.filter(Boolean).map(j => j.order.kind + (j.order.capacity - j.done)).sort()])
    if (cache.has(key)) return cache.get(key)
    const outcome = status(s)
    const node = {
      picked: s.picked, free: s.cars.filter(j => !j).length, outcome, edges: [],
      wins: Number(outcome === 'won'), longest: 0, traps: 0,
    }
    cache.set(key, node)
    if (outcome !== 'playing') return node
    const seen = new Set()
    for (const [i, q] of s.queues.entries()) {
      if (!q.length) continue
      const t = structuredClone(s)
      if (!dispatch(t, i)) continue
      const action = t.queues.map(q => q.length).join(',')
      if (seen.has(action)) continue
      seen.add(action)
      const child = visit(settle(t, early))
      node.edges.push({ col: i + 1, child })
      node.wins += child.wins
      node.longest = Math.max(node.longest, 1 + child.longest)
    }
    if (node.wins) {
      const mustChoose = node.edges.some(e => !e.child.wins && e.child.longest >= 4)
      node.traps = Number(mustChoose) + Math.min(...node.edges.filter(e => e.child.wins).map(e => e.child.traps))
    }
    return node
  }
  const root = visit(initial)
  // Replan every move. No answer key in any policy. If scores tie, split
  // the choice uniformly. Look ahead d clicks, treating a linked pair as one.
  function policy(goal) {
    const values = new Map()
    const odds = new Map()
    function score(n, d) {
      if (n.outcome === 'stuck') return -1
      if (n.outcome === 'won') return Infinity
      if (!d) {
        if (goal === 'branches') return 1
        if (goal === 'slots') return n.free * 100 + n.picked
        return n.picked * 4 + n.free
      }
      if (!values.has(n)) values.set(n, [])
      const table = values.get(n)
      if (table[d] === undefined) {
        const children = n.edges.map(e => score(e.child, d - 1))
        table[d] = goal === 'branches'
          ? children.reduce((sum, value) => sum + Math.max(0, value), 0)
          : Math.max(...children)
      }
      return table[d]
    }
    function solve(n, d) {
      if (n.outcome !== 'playing') return Number(n.outcome === 'won')
      if (!odds.has(n)) odds.set(n, [])
      const table = odds.get(n)
      if (table[d] === undefined) {
        const best = Math.max(...n.edges.map(e => score(e.child, d - 1)))
        const choices = n.edges.filter(e => score(e.child, d - 1) === best)
        table[d] = choices.reduce((sum, e) => sum + solve(e.child, d), 0) / choices.length
      }
      return table[d]
    }
    return [1, 2, 3, 4, 5, 6].map(d => solve(root, d))
  }
  const plan = (n) => {
    const next = n.edges.find(e => e.child.wins)
    return next ? next.col + plan(next.child) : ''
  }
  return { root, states: cache.size, wins: root.wins, traps: root.traps, route: plan(root),
    policy: policy('goods'), slots: policy('slots'), branches: policy('branches') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (let i = 2; i < levelNames.length; i++) {
    const { root, ...stats } = analyzeChallenge(start(i), process.argv.includes('--early'))
    console.log(levelNames[i], stats)
    if (!process.argv.includes('--trace')) continue
    let n = root
    for (const step of stats.route) {
      console.log(n.picked, n.edges.map(({ col, child }) =>
        col + '→' + child.picked + (child.wins ? '✓' : ' ×' + (child.longest + 1))).join('  '))
      n = n.edges.find(e => e.col === Number(step)).child
    }
  }
}
