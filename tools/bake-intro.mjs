// node --experimental-strip-types tools/bake-intro.mjs
// Bake resting headings first, then the free fall used by the robot sweep.
import { mkdirSync, writeFileSync } from 'node:fs'
import R from '@dimforge/rapier3d-compat'
import { Euler, Quaternion, Vector3 } from 'three'
import { kinds, rowPitch } from '../src/constants.ts'
import { bakePoses, sizes, vertices } from './bake-poses.mjs'
import { COLS, ROWS, levelNames, start } from '../src/rules.ts'

const frameCount = 65 // 0 through 0.8 seconds at 80 Hz, inclusive
const substeps = 4
// One seed per layout, chosen to settle every item below the pile-height
// limit before the robots enter without changing earlier drops.
const dropSeeds = [426, 426, 430, 433, 437]

// Match identical products to nearby destinations. Travel across rows has
// a higher cost because the rake passes each row at a different time.
function assign(items, tracks) {
  const cost = items.map(({ position }) =>
    tracks.map(({ last }) => (last.x - position.x) ** 2 + 1.55 * (last.z - position.z) ** 2),
  )
  // Hungarian algorithm, O(n^3). Index 0 is the start of an augmenting path.
  const n = items.length
  const u = new Float64Array(n + 1)
  const v = new Float64Array(n + 1)
  const owner = new Int32Array(n + 1)
  const previous = new Int32Array(n + 1)
  for (let i = 1; i <= n; i++) {
    const distance = new Float64Array(n + 1).fill(Infinity)
    const used = new Set()
    owner[0] = i
    let j = 0
    do {
      used.add(j)
      const row = owner[j]
      let delta = Infinity
      let next = 0
      for (let k = 1; k <= n; k++) {
        if (used.has(k)) continue
        const d = cost[row - 1][k - 1] - u[row] - v[k]
        if (d < distance[k]) {
          distance[k] = d
          previous[k] = j
        }
        if (distance[k] < delta) {
          delta = distance[k]
          next = k
        }
      }
      for (let k = 0; k <= n; k++) {
        if (used.has(k)) {
          u[owner[k]] += delta
          v[k] -= delta
        } else distance[k] -= delta
      }
      j = next
    } while (owner[j])
    while (j) {
      owner[j] = owner[previous[j]]
      j = previous[j]
    }
  }
  for (let j = 1; j <= n; j++) items[owner[j] - 1].bytes = tracks[j - 1].bytes
}

function enclose(world, extension) {
  const wall = (x, y, z, a, b, c) =>
    world.createCollider(
      R.ColliderDesc.cuboid(a, b, c).setTranslation(x, y, z).setFriction(0.6).setRestitution(0.11),
    )
  wall(0, -0.32, -1.3 - extension, 7, 0.32, 7 + extension)
  for (const side of [-1, 1]) {
    wall(side * 6.48, 4, -1.3 - extension, 0.24, 5, 7 + extension)
    wall(0, 4, -1.29 - extension + side * (6.64 + extension), 7, 5, 0.24)
  }
}

function drop(world, items, rows, seed) {
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const jitter = (range) => (rand() - 0.5) * 2 * range
  const extension = ((rows - ROWS) * rowPitch) / 2
  const center = -1.25 - extension
  enclose(world, extension)

  // Keep the first impact concentrated. Spread the extra stock in the
  // extended aisle across the second and third impacts.
  const extra = ((rows - ROWS) * COLS) / 12
  const waves = [
    { width: 4, depth: 3, x: -0.62, z: 0.12, time: 0.231, drift: -2.1 },
    { width: 6, depth: 6 + extra, x: 0, z: 0, time: 0.378, drift: 1.6 },
    { width: 6, depth: 4 + extra, x: 0.28, z: 0.21, time: 0.521, drift: -2.8 },
  ]
  const points = []
  for (const wave of waves) {
    for (let iz = 0; iz < wave.depth; iz++) {
      for (let ix = 0; ix < wave.width; ix++) {
        const x = (ix - (wave.width - 1) / 2) * 1.36 + wave.x + jitter(0.14)
        const z = (iz - (wave.depth - 1) / 2) * 1.36 + center + wave.z + jitter(0.14)
        points.push({ x, z, wave, time: wave.time + jitter(0.016) })
      }
    }
  }
  if (points.length !== items.length) throw new Error('Adjust the three waves for this board size')

  const pending = items.slice()
  return points.map(({ x, z, wave, time }) => {
    const targetX = x + jitter(wave === waves[0] ? 4.2 : 2.25)
    const targetZ = z + jitter(wave === waves[0] ? 3 : 1.85)
    const score = ({ position }) => (targetX - position.x) ** 2 + (targetZ - position.z) ** 2
    pending.sort((a, b) => score(a) - score(b))
    const { kind, scale } = pending.shift()
    const half = sizes[kind].clone().multiplyScalar(scale / 2)
    const bottle = kind === 'tea' || kind === 'cola'
    const round = bottle || kind === 'jam'
    const vx = wave.drift + jitter(1.85) - x * 0.28
    const vz = jitter(2.4) - (z - center) * 0.54
    const spin = bottle ? 12 : 8
    const q = new Quaternion().setFromEuler(new Euler(jitter(2.4), jitter(3), jitter(3)))
    const y = 0.84 + 44 * time + 74.5 * time * time
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x - vx * time, y, z - vz * time)
        .setRotation(q)
        .setLinvel(vx, -44, vz)
        .setAngvel(new Vector3(jitter(spin), jitter(spin), jitter(spin)))
        .setAngularDamping(0.56)
        .setCcdEnabled(true),
    )
    const shape = round
      ? R.ColliderDesc.roundCylinder(half.y - 0.045, half.x - 0.04, 0.045)
      : R.ColliderDesc.roundCuboid(half.x - 0.045, half.y - 0.045, half.z - 0.045, 0.052)
    world.createCollider(
      shape
        .setFriction(round ? 0.43 : 0.68)
        .setRestitution(kind === 'jam' ? 0.13 : bottle ? 0.212 : kind === 'chips' ? 0.19 : 0.148)
        .setDensity(kind === 'chips' ? 0.5 : kind === 'jam' ? 1.6 : 1),
      body,
    )
    return { kind, body, bytes: Buffer.alloc(frameCount * 14) }
  })
}

// Little-endian signed int16: position (x,y,z) * 512, quaternion (x,y,z,w) * 32767.
function sample(track, frame) {
  const p = track.body.translation()
  const q = new Quaternion().copy(track.body.rotation()).normalize()
  const values = [p.x, p.y, p.z, q.x, q.y, q.z, q.w]
  for (let i = 0; i < values.length; i++) {
    const value = Math.round(values[i] * (i < 3 ? 512 : 32767))
    if (!Number.isFinite(value)) throw new Error('Non-finite pose')
    track.bytes.writeInt16LE(value, (frame * 7 + i) * 2)
  }
  if (frame === frameCount - 1) track.last = p
}

function bake(level) {
  const { floor } = start(level)
  const piles = new Piles(floor, sizes, level, 0, vertices)
  const items = floor.flat().map((kind, id) => ({ kind, ...piles.pose(id) }))
  piles.free()
  const world = new R.World({ x: 0, y: -149, z: 0 })
  try {
    world.timestep = 1 / (80 * substeps)
    world.numSolverIterations = 7
    const tracks = drop(world, items, floor.length, dropSeeds[level])
    for (let frame = 0; frame < frameCount; frame++) {
      if (frame) for (let step = 0; step < substeps; step++) world.step()
      for (const track of tracks) sample(track, frame)
    }
    for (const kind of kinds) {
      const sameKind = (item) => item.kind === kind
      assign(items.filter(sameKind), tracks.filter(sameKind))
    }
    return Buffer.concat(items.map((item) => item.bytes))
  } finally {
    world.free()
  }
}

await R.init()
if (dropSeeds.length !== levelNames.length) throw new Error('Choose one drop seed per layout')
bakePoses()
// Import only after generating the headings, including on a clean checkout.
const { Piles } = await import('../src/piles.ts')
const data = Buffer.concat(levelNames.map((_, level) => bake(level)))
const directory = new URL('../public/intro/', import.meta.url)
mkdirSync(directory, { recursive: true })
writeFileSync(new URL('fall.bin', directory), data)
console.log('public/intro/fall.bin: ' + data.length + ' bytes')
