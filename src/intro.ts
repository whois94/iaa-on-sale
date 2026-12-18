import { MathUtils, Quaternion, Vector3 } from 'three'
import { loadPack, unpackTracks } from './web-assets.ts'
import { rowPitch } from './constants.ts'
import { COLS, levelNames, levelRows } from './rules.ts'
import type { Piles } from './piles.ts'

// Real seconds, independent of the conveyor speed. The robots only enter
// after a quarter-second of complete stillness.
export const introDuration = 1.5
export const fallEnd = 0.5
export const robotEntry = 0.75
const sweepStart = 0.9
const sweepDuration = 0.45
const { smoothstep, clamp } = MathUtils

export function rowTime(indexFromBack: number, rows: number) {
  return sweepStart + ((indexFromBack + 0.5) * sweepDuration) / rows
}

export function sweepZ(time: number, rows: number) {
  const row = ((time - sweepStart) * rows) / sweepDuration + 0.29
  return 4.36 + (clamp(row, -0.39, rows - 0.15) - rows + 1) * rowPitch
}

// tools/bake-intro.mjs stores 0.8 physics seconds per item at 80 Hz.
// Decode just the two surrounding poses each frame, reusing the live meshes.
const stride = 7
const samples = 65
export function splitTracks(bytes: ArrayBuffer) {
  const data = new Int16Array(bytes)
  let offset = 0
  const levels = levelNames.map((_, i) => {
    const start = offset
    offset += levelRows(i) * COLS * samples * stride
    return data.subarray(start, offset)
  })
  if (offset !== data.length) throw new Error('Intro tracks do not match the shop layouts')
  return levels
}

export async function loadTracks() {
  try {
    return splitTracks(unpackTracks(await loadPack('fall')))
  } catch (error) {
    console.warn('Skipping shop intro', error)
    return []
  }
}

function fallSample(time: number) {
  // Keep the three impacts at 0.17, 0.28, 0.39. Ease the last bounces to rest.
  if (time < 0.39) return (time * 80 * 4) / 3
  const u = clamp((time - 0.39) / (fallEnd - 0.39), 0, 1)
  return 80 * (0.52 + 0.28 * u * u * (3 - 2 * u) + (0.11 * 4 * u * (1 - u) ** 2) / 3)
}

const tiltAxis = new Vector3(0, 0, 1)
export class IntroMotion {
  readonly rows: number
  private tracks: Int16Array
  private targets: ReturnType<Piles['pose']>[]
  private next = new Vector3()
  private turn = new Quaternion()

  constructor(tracks: Int16Array, piles: Piles) {
    this.tracks = tracks
    this.rows = tracks.length / (samples * stride * COLS)
    this.targets = Array.from({ length: this.rows * COLS }, (_, id) => piles.pose(id))
  }

  // The rule engine and Piles always keep the final layout, even mid-flight.
  // Return the brief amber highlight as each item clicks into place.
  place(time: number, id: number, position: Vector3, rotation: Quaternion) {
    const target = this.targets[id]
    const row = this.rows - 1 - Math.floor(id / COLS)
    const dock = rowTime(row, this.rows) + 0.005 + 0.004 * (id % 4) + (id === COLS - 1 ? 0.0335 : 0)
    if (time >= dock) {
      position.copy(target.position)
      rotation.copy(target.rotation)
      if (time >= dock + 0.052) return 0
      const hop = (time - dock) / 0.052
      const last = id === COLS - 1
      position.y += Math.sin(hop * Math.PI) * (last ? 0.26 : 0.07)
      const angle = Math.sin(2 * Math.PI * hop) * (last ? 0.15 : 0.036) * (1 - hop)
      rotation.multiply(this.turn.setFromAxisAngle(tiltAxis, angle))
    } else {
      const sample = fallSample(time)
      const k = Math.floor(sample)
      const i = (id * samples + k) * stride
      position.fromArray(this.tracks, i)
      rotation.fromArray(this.tracks, i + 3).normalize()
      if (k < samples - 1) {
        position.lerp(this.next.fromArray(this.tracks, i + stride), sample - k)
        rotation.slerp(this.turn.fromArray(this.tracks, i + stride + 3).normalize(), sample - k)
      }
      position.multiplyScalar(1 / 512)
      // Clear the upper edge even on the extended, more steeply viewed aisle.
      position.y += 18 * Math.max(0, 1 - time / 0.14) ** 2
      if (time < 0.84) return 0

      const distance = position.distanceTo(target.position)
      const start = Math.max(0.84, dock - 0.0725 - Math.min(0.07, distance * 0.011))
      const align = smoothstep(time, start, dock)
      // Push strays ahead of the bar until their own row is ready.
      const z = sweepZ(time, this.rows)
      if (position.z < target.position.z) {
        const push = smoothstep(time, 0.855, 0.915) * smoothstep(z - position.z, -2.1, 0.2)
        position.z += (clamp(z + 0.49, position.z, target.position.z) - position.z) * push
        position.x += (target.position.x - position.x) * 0.55 * push
        position.y -= Math.max(0, position.y - 1.22) * 0.65 * push
      }
      position.lerp(target.position, align)
      position.y += Math.sin(Math.PI * align) * (0.3 + Math.min(0.9, distance * 0.13))
      rotation.slerp(target.rotation, align)
    }
    return 0.13 * Math.max(0, 1 - 24 * Math.abs(time - dock))
  }
}
