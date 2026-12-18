import { rowPitch } from './constants.ts'
import { COLS, layoutSeed, type Kind } from './rules.ts'

const scales: Record<Kind, number> = {
  milk: 1.66,
  oats: 1.73,
  tea: 1.62,
  chips: 1.65,
  cola: 1.76,
  jam: 1.79,
}
export const goodsScale = (kind: Kind) => scales[kind]

export const laneZ = (row: number) => 4.36 - row * rowPitch

// Rapier locks horizontal translation. Its float32 spawn coordinates are
// therefore also the final pickup centers, including their seeded jitter.
export function dropOrigin(level: number, cell: number) {
  let seed = Math.imul(cell + 1, 0x9e3779b1) + layoutSeed(level) * 471
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
  const x = Math.fround(((cell % COLS) - (COLS - 1) / 2) * 1.54 + rand() * 0.12)
  const z = Math.fround(laneZ(Math.floor(cell / COLS)) + rand() * 0.13)
  return { x, z, rand }
}
