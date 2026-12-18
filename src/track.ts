import { BELT_SPEED } from './belt.ts'

// Leave room for the body, its label and the entire load to leave the
// viewport together. A phase is normalized, so resizing preserves spacing.
export const liftTime = 0.39
const margin = 1.2
const gap = 3
export function cycleWidth(halfWidth: number) {
  return 2 * (halfWidth + margin)
}
export function positionX(phase: number, halfWidth: number) {
  return (phase - 0.5) * cycleWidth(halfWidth)
}
export function advance(phase: number, dt: number, halfWidth: number) {
  const end = phase + (BELT_SPEED * dt) / cycleWidth(halfWidth)
  return end >= 1 ? end % 1 : end
}

// New trucks queue offscreen at phases <= 0, behind any earlier dispatch.
// Leave a gap from the other two trucks both now and after they wrap around.
export function enter(others: number[], halfWidth: number) {
  const distance = gap / cycleWidth(halfWidth)
  let candidate = Math.min(0, ...others)
  const neighbors = others.flatMap((phase) => {
    const behind = phase - Math.ceil(phase - candidate)
    return [behind, behind + 1]
  })
  for (const phase of neighbors.sort((a, b) => b - a)) {
    if (Math.abs(phase - candidate) < distance) candidate = phase - distance
  }
  return candidate
}

type Crossing = { car: number; index: number; time: number }

// Sweep the entire interval (start, end] instead of testing one rendered
// position. Both endpoints use the same tolerance so a shared boundary is
// counted exactly once. Negative phases have no earlier laps to collect on.
export function crossings(
  phases: (number | null)[],
  targets: (number | null)[],
  dt: number,
  halfWidth: number,
): Crossing[] {
  const events: Crossing[] = []
  if (!(dt > 0) || !Number.isFinite(dt)) return events
  const width = cycleWidth(halfWidth)
  const tolerance = 1e-12
  phases.forEach((start, car) => {
    if (start === null) return
    const end = start + (BELT_SPEED * dt) / width
    targets.forEach((x, index) => {
      if (x === null) return
      const target = x / width + 0.5
      for (let lap = 0; target + lap <= end + tolerance; lap++) {
        if (target + lap <= start + tolerance) continue
        const time = Math.min(dt, ((target + lap - start) * width) / BELT_SPEED)
        events.push({ car, index, time })
      }
    })
  })
  return events.sort((a, b) => a.time - b.time)
}
