import { Matrix4, Quaternion, Vector3 } from 'three'
import { rowPitch } from './constants.ts'
import { dropOrigin, goodsScale, laneZ } from './pile-seed.ts'
import { restYaws } from './rest-yaws.ts'
import { COLS, ROWS, isSplit, layoutSeed, levelRows, sameHalf, type Kind, type State } from './rules.ts'

export const key = (row: number, index: number) => row * COLS + index
export { goodsScale }
export type Sizes = Record<Kind, Vector3>
type Vertices = Record<Kind, ArrayLike<number>>
type Pose = { position: Vector3; rotation: Quaternion; scale: number }
type Package = Pose & {
  kind: Kind
  points: ArrayLike<number>
  restYaw: number
  looseYaw: number
  restZ: number
  looseZ: number
  side: number
  tipping: number
  weight: number
  offset: number
}

// Reserve gaps beside each fallen item for its full-size sweep as it rises.
// Coordinates refer to the original layout, counting from the belt at row 0.
const lying = [
  [key(3, 1), key(3, 5), key(5, 6), key(6, 1), key(6, 4), key(7, 7)],
  [key(3, 1), key(3, 4), key(4, 6), key(5, 0), key(7, 5)],
  [key(4, 1), key(5, 5), key(6, 2), key(6, 6), key(7, 0), key(8, 5), key(9, 1), key(10, 6)],
  [key(3, 6), key(4, 5), key(5, 7), key(7, 5), key(8, 7), key(9, 1), key(9, 6), key(11, 2)],
  [key(3, 2), key(3, 6), key(4, 5), key(6, 1), key(7, 5), key(8, 2), key(8, 6), key(9, 7), key(10, 0), key(11, 5)],
]
export const rowDuration = 0.38
const ease = (t: number) => t * t * (3 - 2 * t)

// Offline simulations may only have the dimensions. The game passes the
// original mesh vertices so that bottle necks and packet seams sit correctly.
function corners(size: Vector3) {
  const points = []
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) points.push(x * size.x, y * size.y, z * size.z)
  return points
}

function pack(
  kind: Kind,
  cell: number,
  level: number,
  points: ArrayLike<number>,
): Package {
  const { x, z } = dropOrigin(level, cell)
  const position = new Vector3(x, 0, z)
  const restYaw = restYaws[layoutSeed(level)][cell]
  const restZ = position.z - laneZ(Math.floor(cell / COLS))
  let seed = Math.imul(0x5bd1e995, cell + ROWS * COLS * layoutSeed(level) + 12)
  seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b)
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
  const drink = kind === 'tea' || kind === 'cola'
  const fallen = (drink || kind === 'chips') && lying[level]?.includes(cell)
  const side = fallen ? (rand() < 0 ? -1 : 1) : 0
  const twist = side ? (drink ? 0.32 : 0.08) : kind === 'oats' ? 0.92 : 1.25
  return {
    kind,
    points,
    position,
    restYaw,
    restZ,
    rotation: new Quaternion(),
    looseYaw: rand() * twist,
    looseZ: side ? (drink ? -0.075 : -0.01) : rand() * 0.35,
    side,
    tipping: side ? (Math.floor(cell / COLS) === 3 || rand() < 0 ? 2 : 3) : 0,
    weight: -1,
    offset: 0,
    scale: goodsScale(kind),
  }
}

const up = new Vector3(0, 1, 0)
// The creased back of chips.glb rests on three high points. Their plane
// normal leaves the pouch slightly raised at the seal, clear of the floor.
const pouchRest = new Quaternion().setFromUnitVectors(
  new Vector3(-0.075268, 0.142981, 0.986859).normalize(),
  up,
)
const matrix = new Matrix4()
const rollAxis = new Vector3(0, 0, 1)
const turn = new Quaternion()
function fit(item: Package, weight: number) {
  const { points, rotation, scale, side } = item
  const yaw = item.restYaw + (item.looseYaw - item.restYaw) * weight
  if (!side) {
    rotation.setFromAxisAngle(up, yaw)
  } else if (item.kind === 'chips') {
    // Rest on the back of the pouch, keeping its illustrated face up.
    rotation.setFromAxisAngle(up, yaw).multiply(turn.identity().slerp(pouchRest, weight))
  } else {
    // A bottle rolls on the barrel, never the cap. Keep its axis across the
    // aisle and rotate the label towards the viewer as it lies down.
    const roll = side * weight
    const label = item.restYaw * (1 - weight) + (roll * Math.PI * 3) / 8
    rotation
      .setFromAxisAngle(up, item.looseYaw * weight)
      .multiply(turn.setFromAxisAngle(rollAxis, roll * Math.PI * 0.5))
      .multiply(turn.setFromAxisAngle(up, label))
  }
  // Project the real mesh onto the floor normal. A package keeps its size
  // throughout the shift, including the instant a rim becomes the support.
  const m = matrix.makeRotationFromQuaternion(rotation).elements
  let bottom = 0,
    front = 0,
    back = 0
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i],
      y = points[i + 1],
      z = points[i + 2]
    bottom = Math.min(bottom, m[1] * x + m[5] * y + m[9] * z)
    const depth = m[2] * x + m[6] * y + m[10] * z
    front = Math.max(front, depth)
    back = Math.min(back, depth)
  }
  item.position.y = -bottom * scale
  const dz = item.restZ + (item.looseZ - item.restZ) * weight
  const room = rowPitch * 0.5 - 0.03
  item.offset = side ? dz : Math.max(-room - back * scale, Math.min(room - front * scale, dz))
  item.weight = weight
}

function place(item: Package, row: number) {
  // Loose goods straighten over three rows. A fallen package rights itself
  // within a single shift so it never waits balanced on one corner.
  const fraction = item.tipping ? row - item.tipping : (row - 1) / 3
  const weight = Math.max(0, Math.min(1, fraction))
  if (weight !== item.weight) fit(item, weight)
  item.position.z = laneZ(row) + item.offset
}

// Slots keep their column. On split floors only the emptied side advances.
export function shiftedKey(id: number, side?: number) {
  return side === undefined || sameHalf(id, side) ? id - COLS : id
}

export class Piles {
  private poses = new Map<number, Package>()
  private elapsed = rowDuration
  private movingSide?: number

  constructor(floor: State['floor'], sizes: Sizes, level: number, shiftLeft = 0, vertices?: Vertices, side?: number) {
    this.elapsed = rowDuration - shiftLeft
    this.movingSide = side
    if (!floor.length) return
    // Recover each package's original cell even when the two halves moved
    // independently. All subsequent slides reuse that cell's baked heading.
    const rows = levelRows(level)
    const removed = Array.from({ length: COLS }, (_, col) => rows - (isSplit(level)
      ? floor.filter(row => row.some((item, i) => item && sameHalf(i, col))).length
      : floor.length))
    floor.forEach((row, r) =>
      row.forEach((kind, i) => {
        if (!kind) return
        const id = key(r, i)
        const cell = key(r + removed[i], i)
        const item = pack(kind, cell, level, vertices?.[kind] ?? corners(sizes[kind]))
        place(item, r + (side === undefined || sameHalf(id, side) ? 1 - ease(this.elapsed / rowDuration) : 0))
        this.poses.set(id, item)
      }),
    )
  }

  pose(id: number): Pose {
    const { position, rotation, scale } = this.poses.get(id)!
    return { position: position.clone(), rotation: rotation.clone(), scale }
  }

  remove(id: number) {
    this.poses.delete(id)
  }

  get shiftLeft() {
    return rowDuration - this.elapsed
  }

  get shifting() {
    return this.elapsed < rowDuration
  }

  get shiftIndex() {
    return this.shifting ? this.movingSide : undefined
  }

  advance(side?: number) {
    if (this.shifting) throw new Error('Finish the current row shift before advancing')
    const remaining = new Map<number, Package>()
    for (const [id, pose] of this.poses) {
      const to = shiftedKey(id, side)
      if (to < 0) throw new Error('Cannot advance a nonempty row')
      remaining.set(to, pose)
    }
    this.poses = remaining
    this.movingSide = side
    this.elapsed = remaining.size ? 0 : rowDuration
  }

  tick(dt: number, update: (id: number, t: Vector3, q: Quaternion, scale: number) => void) {
    if (!this.shifting || dt <= 0) return
    this.elapsed = dt + 1e-10 >= this.shiftLeft ? rowDuration : this.elapsed + dt
    const distanceLeft = 1 - ease(this.elapsed / rowDuration)
    for (const [id, item] of this.poses) {
      if (this.movingSide !== undefined && !sameHalf(id, this.movingSide)) continue
      place(item, Math.floor(id / COLS) + distanceLeft)
      update(id, item.position, item.rotation, item.scale)
    }
  }

  free() {
    this.poses.clear()
  }
}
