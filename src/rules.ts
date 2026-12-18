const kinds = {
  M: 'milk',
  J: 'jam',
  O: 'oats',
  C: 'cola',
  P: 'chips',
  T: 'tea',
} as const
export type Kind = (typeof kinds)[keyof typeof kinds]
export type Order = { kind: Kind; id: number; capacity: number; link?: string }
export type Job = { order: Order; done: number }
export type State = {
  floor: (Kind | null)[][]
  queues: Order[][]
  cars: (Job | null)[]
  picked: number
  split?: boolean
}

export const ROWS = 9
export const COLS = 8

// Rows run from the belt to the shelves, each read from left to right.
// A ticket is a product code and its load size. First ticket is at the front.
type Layout = { seed: number; name: string; rows: string[]; columns: string[]; split?: boolean }
const levels: Layout[] = [
  {
    seed: 0,
    name: '清晨上新',
    // The first three cartons fit the small truck on its first pass.
    // Dispatching the tea truck reveals chips and sets up an eight-bottle sweep.
    rows: [
      'MMMOOOOO',
      'OOCCCCCJ',
      'JJJPPPPP',
      'TTTTTTTT',
      'OOOOOMMM',
      'MMMMMMCC',
      'CCCCCJJJ',
      'JJJJJTTP',
      'TTPPPPPP',
    ],
    columns: ['M3 J4 M9 J8', 'O7 T8 P5 P7', 'C5 O5 C7 T4'],
  },
  {
    seed: 1,
    name: '接力补货',
    // Four cans clear a ticket immediately. Eight leave a cart on the belt,
    // ready for the next four on the far right once tea clears the first row.
    rows: [
      'CCCCTTTT',
      'JJJJCCCC',
      'OOOOMMMM',
      'CCCCTTMM',
      'MMTTTTTT',
      'PPPPPMMM',
      'MOOOOOOO',
      'OPPPPPPP',
      'JJJJJJJJ',
    ],
    columns: ['C4 M8 J8 P7', 'J4 T4 P5 O8', 'C8 O4 T8 M4'],
  },
  {
    seed: 5,
    name: '四路竞单',
    // Identical opening loads release the same slot, but uncover different queues.
    rows: [
      'OOOOOTMM', 'MMMTTCCC', 'MTTTTTCC', 'OOOOOMMC',
      'TTTCCCMM', 'JJJMMPPP', 'OOCCCCCJ', 'PPPPPJJC',
      'JJJTTTCC', 'CCCPPPTT', 'JJJOOTTT', 'OOOOOOTP',
    ],
    columns: ['O5 C6 M3 C5 P6', 'O5 M6 O2 P3 T3', 'J9 M3 T3 C3 P3', 'T8 C6 O8 T6 J3'],
  },
  {
    seed: 6,
    name: '双线补货',
    split: true,
    rows: [
      'MMOTJJPP', 'OTTTJPPP', 'OOTTCPPP', 'OOOTCCCP',
      'MMMOCCJJ', 'OOOOJJPP', 'MOTTJJJJ', 'MMOTCCJP',
      'MOOTCCJP', 'MTTTCCCJ', 'MMMMCCJP', 'MMTTCJPP',
    ],
    columns: ['J4 P5 T5 J5 M5', 'O4 M3 T7 M6 O6', 'T4 P7 M2 C6 J3', 'O6 P4 J4 C2 C8'],
  },
  {
    seed: 7,
    name: '联单调度',
    // Matching suffixes form one linked dispatch, even at different depths.
    rows: [
      'OOOOMOOM', 'COCOOCMM', 'MCOMMCMC', 'CTCJCTCJ',
      'JOJJCCOO', 'OOTOOTJO', 'JCOCCOCJ', 'PCTCCPPC',
      'TTTTTMTT', 'MMPPPTMP', 'PJTTTPTT', 'PJJPPTJT',
    ],
    columns: ['O8 T2A O8 J2B P9', 'O2C J6A C2 T2 P3', 'C4 M8C C6 J4 M2D', 'O2 C8 T8 M2B T8D'],
  },
]
export const levelNames = levels.map((level) => level.name)
export const maxQueues = Math.max(...levels.map((level) => level.columns.length))

function decode(letter: string): Kind {
  const kind = kinds[letter as keyof typeof kinds]
  if (!kind) throw new Error('Unknown product code: ' + letter)
  return kind
}

function layoutFor(level: number) {
  const layout = levels[level]
  if (!layout) throw new RangeError('Unknown level')
  return layout
}

// The original zero-based layout IDs also key v2 saves and the physics RNG.
// They stay stable when a puzzle moves to a new position in the menu.
export function layoutSeed(level: number): number {
  return layoutFor(level).seed
}

export function requestedLevel(value: string | null): number {
  const index = Number(value) - 1
  if (Number.isInteger(index) && levels[index]) return index
  // Legacy direct links to the three challenges (6, 7, 8).
  return Math.max(0, levels.findIndex(layout => layout.seed === index))
}

export function levelRows(level: number): number {
  return layoutFor(level).rows.length
}

export function isSplit(level: number) {
  return !!layoutFor(level).split
}

export function sameHalf(i: number, j: number) {
  return (i % COLS < COLS / 2) === (j % COLS < COLS / 2)
}

export function levelStock(level: number): Record<Kind, number> {
  const counts = Object.fromEntries(Object.values(kinds).map((k) => [k, 0])) as Record<Kind, number>
  for (const row of layoutFor(level).rows) {
    for (const code of row) counts[decode(code)]++
  }
  return counts
}

export function start(level: number): State {
  return buildState(layoutFor(level))
}

export function buildState(layout: Pick<Layout, 'rows' | 'columns' | 'split'>): State {
  return {
    floor: layout.rows.map((row) => Array.from(row, decode)),
    queues: layout.columns.map((column, c) =>
      column.split(' ').map((ticket, i) => {
        const match = /^([A-Z])(\d+)([A-Z]?)$/.exec(ticket)
        if (!match) throw new Error('Invalid order ' + ticket)
        const [, code, size, link] = match
        const order: Order = { kind: decode(code), capacity: Number(size), id: i * layout.columns.length + c }
        if (link) order.link = link
        return order
      }),
    ),
    cars: [null, null, null],
    picked: 0,
    split: !!layout.split,
  }
}

export function available(s: State, kind: Kind): boolean {
  return s.floor[0]?.includes(kind) ?? false
}

// A linked pair leaves atomically, in left-to-right order whichever end was
// tapped. The two trucks are independent once dispatched.
export function dispatchGroup(s: State, column: number): number[] {
  const order = s.queues[column]?.[0]
  if (!Number.isInteger(column) || !order || !s.cars.includes(null)) return []
  if (!order.link) return [column]
  if (s.cars.filter(job => !job).length < 2) return []
  const group = s.queues.flatMap(([head], i) => head?.link === order.link ? [i] : [])
  return group.length === 2 ? group : []
}

export function dispatch(s: State, column: number): boolean {
  const group = dispatchGroup(s, column)
  if (!group.length) return false
  for (const c of group) {
    const order = s.queues[c].shift()!
    s.cars[s.cars.indexOf(null)] = { order, done: 0 }
  }
  return true
}

// The belt reports crossings in time order. Only the given car and column are
// eligible, even when other tickets or packages have the same product kind.
export function collectAt(s: State, car: number, index: number) {
  const job = s.cars[car]
  const row = s.floor[0]
  if (!job || row?.[index] !== job.order.kind) return null

  row[index] = null
  const cleared = row.every((item, i) => !item || (s.split && !sameHalf(i, index)))
  if (cleared && s.split) {
    // Keep the other half fixed. Only trim a back row when both halves
    // have left it, including when one entire lane has already run out.
    const from = index < COLS / 2 ? 0 : COLS / 2
    for (let r = 0; r < s.floor.length; r++) {
      for (let c = from; c < from + COLS / 2; c++) s.floor[r][c] = s.floor[r + 1]?.[c] ?? null
    }
    if (s.floor.at(-1)!.every(item => !item)) s.floor.pop()
  } else if (cleared) s.floor.shift()
  s.picked++
  const finished = ++job.done === job.order.capacity
  if (finished) s.cars[car] = null
  return { car, index, kind: job.order.kind, finished, cleared }
}

export function hasTarget(s: State) {
  return s.cars.some((job) => job && available(s, job.order.kind))
}

export function status(s: State): 'playing' | 'stuck' | 'won' {
  if (!s.floor.length) return 'won'
  // A matching package behind a car is still reachable on its next pass.
  if (hasTarget(s)) return 'playing'
  return s.queues.some((_, c) => dispatchGroup(s, c).length) ? 'playing' : 'stuck'
}

// Hint search only. Each exposed match will eventually be crossed. When two
// cars can take it, filling the one with more free space delays release as long
// as possible. A solution with this split also works if a car finishes earlier.
function forecast(s: State) {
  while (s.floor.length) {
    const row = s.floor[0]
    for (const [index, kind] of row.entries()) {
      if (!kind) continue
      let car = -1
      for (const [id, job] of s.cars.entries()) {
        if (job?.order.kind !== kind) continue
        const previous = s.cars[car]
        if (!previous || job.order.capacity - job.done > previous.order.capacity - previous.done) car = id
      }
      if (car >= 0) collectAt(s, car, index)
    }
    if (!hasTarget(s)) return
  }
}

// The four-queue layouts have a tested timing-independent solution set.
// Replay only on request after a loss. A fork can have multiple safe
// choices, so comparing with the hint's preferred column would be wrong.
export function reviewDispatches(level: number, columns: number[]) {
  const s = start(level)
  if (s.queues.length !== 4) return null
  for (const [step, column] of columns.entries()) {
    const order = s.queues[column][0]
    if (!dispatch(s, column)) return null
    forecast(s)
    if (status(s) === 'won') return null
    if (!hint(s)) return { step: step + 1, column, order }
  }
  return null
}

// Simulate dispatch *before* forecasting the remaining passes. Otherwise
// a second ticket could split the load of an almost-full car, stranding both.
// If there's no safe immediate dispatch while hasTarget(s), wait and retry.
export function hint(s: State): { column: number } | null {
  const rejected = new Set<string>()
  function search(current: State): { column: number } | null {
    if (!current.cars.includes(null)) return null
    const key = JSON.stringify([
      current.queues.map((queue) => queue.length),
      current.cars.map((job) => job && [job.order.kind, job.order.capacity - job.done]),
      current.floor,
    ])
    if (rejected.has(key)) return null
    const moves: { column: number; after: State }[] = []
    current.queues.forEach((queue, column) => {
      if (!queue.length || dispatchGroup(current, column)[0] !== column) return
      const after = structuredClone(current)
      dispatch(after, column)
      forecast(after)
      if (status(after) !== 'stuck') moves.push({ column, after })
    })
    // Prefer releasing a slot now. When every available order would wait,
    // prefer one which reveals a ticket that can work on the exposed row.
    const revealsTarget = ({ column, after }: (typeof moves)[number]) => {
      const next = after.queues[column][0]
      return next && available(after, next.kind) ? 1 : 0
    }
    moves.sort(
      (a, b) =>
        a.after.cars.filter(Boolean).length - b.after.cars.filter(Boolean).length ||
        b.after.picked - a.after.picked ||
        revealsTarget(b) - revealsTarget(a),
    )
    for (const { column, after } of moves) {
      if (status(after) === 'won' || search(after)) return { column }
    }
    rejected.add(key)
    return null
  }
  return search(s)
}
