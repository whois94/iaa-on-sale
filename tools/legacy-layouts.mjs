// Offline three-queue comparisons use their original 72-piece boards.
// This module is never imported by the game or added to the Web package.
import { buildState, levelNames as activeNames, start as activeStart } from '../src/rules.ts'

export const levelNames = [...activeNames.slice(0, 2), '满载挑战']

export function start(index) {
  if (index === 0 || index === 1) return activeStart(index)
  if (index !== 2) throw new RangeError('Unknown experiment board')
  return buildState({
    rows: [
      'OOOOOTTT', 'OOOOCCTT', 'MMMMMMCC',
      'OOCCCCCM', 'MOJJJJJJ', 'PPPJJTTT',
      'CCCPTTTT', 'MPPPPPPP', 'MMMPJJJJ',
    ],
    columns: ['O7 M4 T7 P9', 'O5 C3 P3 J8', 'C9 M8 T5 J4'],
  })
}

// Original Rapier bodies only move vertically. Reproduce their locked X
// positions with the old seeds, independent of today's level numbering.
export function centersFor(floor, index) {
  return floor.map((row, r) => row.map((_, c) => {
    const seed = Math.imul(r * 8 + c + 1, 0x9e3779b1) + index * 471
    const jitter = ((Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
    return Math.fround((c - 3.5) * 1.54 + jitter * 0.12)
  }))
}
