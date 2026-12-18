import { collectAt, type State } from './rules.ts'
import { crossings, positionX } from './track.ts'

export type Motion = { phases: (number | null)[]; shiftLeft: number; shiftIndex?: number }
export type Lane = Motion & { targets: (number | null)[]; halfWidth: number }
export type Pickup = NonNullable<ReturnType<typeof collectAt>> & { time: number }

// The clock drives motion, never a pickup. Dispatch, wrap and row arrival
// cannot claim anything on their own. Only physical crossings are eligible.
export function collectPasses(state: State, lane: Lane, dt: number): Pickup[] {
  const picks: Pickup[] = []
  if (lane.shiftLeft > dt || !lane.phases.some((p) => p !== null)) return picks
  for (const { car, index, time } of crossings(lane.phases, lane.targets, dt, lane.halfWidth)) {
    if (time + 1e-10 < lane.shiftLeft) continue
    const pick = collectAt(state, car, index)
    if (!pick) continue
    picks.push({ ...pick, time })
    // The remaining intersections describe the old row. The next row takes
    // longer to arrive than the maximum duration of a simulation frame.
    if (pick.cleared) break
  }
  return picks
}

// A matching product can exist on the ready row but be behind the truck.
// Track this separately from an empty row or a dead end.
export function missedTrucks(state: State, lane: Lane): number {
  if (lane.shiftLeft > 0 || !state.floor.length) return 0
  let mask = 0
  state.cars.forEach((job, i) => {
    const phase = lane.phases[i]
    if (!job || phase === null) return
    const last = state.floor[0].lastIndexOf(job.order.kind)
    const x = lane.targets[last]
    if (x != null && positionX(phase, lane.halfWidth) >= x) mask |= 1 << i
  })
  return mask
}
