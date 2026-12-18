import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rowPitch } from './constants.ts'
import { introDuration, robotEntry, rowTime, sweepZ } from './intro.ts'
import { Model } from './market.ts'
import { COLS, levelNames, levelRows } from './rules.ts'

const dark = '#202b47',
  brass = '#ff960c',
  gold = '#ffc317',
  white = '#fff8dd',
  cyan = '#72fff6'
const fullSize = 1.185,
  handle = 0.856,
  gripX = 6.438 - handle * fullSize
const armLength = 5.66,
  pitchX = 1.54

// Build the right-hand pair once. Mirroring the meshes shares their geometry
// and materials, including the angled screen, grip, and rake teeth.
function robot() {
  const m = new Model()
  m.box(dark, 0, 0.24, 0, 1.12, 0.38, 1.1, 0.14)
  m.box(brass, 0, 0.43, 0.06, 1.24, 0.38, 1.29, 0.15)
  for (const s of [-1, 1]) {
    m.box(dark, s * 0.58, 0.245, 0, 0.31, 0.49, 1.14, 0.145)
    for (let i = -2; i <= 2; i++) m.box('#4e5d73', s * 0.58, 0.415, i * 0.19, 0.327, 0.081, 0.094, 0.026)
    m.box(white, s * 0.413, 0.39, 0.686, 0.264, 0.118, 0.061, 0.03)
  }
  m.box('#4e5d73', -0.704, 0.55, 0.25, 0.42, 0.23, 0.26, 0.06)
  m.box(brass, -handle, 0.55, 0.25, 0.146, 0.347, 0.37, 0.056)

  const tilt = -0.835,
    c = Math.cos(tilt),
    s = Math.sin(tilt)
  const head = (color: string, x: number, y: number, z: number, w: number, h: number, d: number, r: number) =>
    m.box(color, x, 0.73 + y * c - z * s, -0.015 + y * s + z * c, w, h, d, r, tilt)
  head(gold, 0, 0, 0, 1.292, 1.064, 0.864, 0.287)
  head(white, 0, -0.054, 0.321, 1.173, 0.851, 0.328, 0.163)
  head('#0e1b36', 0, -0.055, 0.424, 1.052, 0.719, 0.239, 0.118)
  for (const side of [-1, 1]) {
    head(white, side * 0.645, -0.024, 0.01, 0.189, 0.499, 0.497, 0.089)
    head(brass, side * 0.693, -0.035, 0.24, 0.115, 0.273, 0.097, 0.046)
    head(cyan, side * 0.232, -0.038, 0.55, 0.164, 0.338, 0.068, 0.034)
    head('#e2ffff', side * 0.232, 0.068, 0.583, 0.119, 0.096, 0.015, 0.007)
  }
  head(dark, 0.307, 0.581, -0.057, 0.075, 0.349, 0.083, 0.035)
  m.round('#ff5e16', 0.307, 0.73 + 0.776 * c, -0.015 + 0.776 * s, 0.266, 0.266, 0.266)
  const group = new T.Group()
  m.finish(group)
  return group
}

function rake() {
  const m = new Model()
  const x = -armLength / 2
  m.box(dark, x, 0, 0, armLength, 0.215, 0.3, 0.026)
  m.box(gold, x, 0.078, -0.02, armLength, 0.15, 0.25, 0.026)
  m.box(white, x, 0.155, -0.093, armLength, 0.021, 0.04)
  m.box(brass, x, 0.03, 0.133, armLength, 0.094, 0.046)
  for (let i = 0; i < COLS / 2; i++) {
    const tooth = (i + 0.5) * pitchX - armLength
    m.box(dark, tooth, 0.049, 0.002, 0.56, 0.31, 0.433, 0.065)
    m.box(white, tooth, 0.088, -0.065, 0.484, 0.31, 0.354, 0.05)
    m.box(gold, tooth, 0.098, -0.13, 0.38, 0.31, 0.232, 0.045)
    m.box(dark, tooth, 0.13, -0.327, 0.289, 0.19, 0.398, 0.026)
    m.box(cyan, tooth, 0.228, -0.336, 0.156, 0.036, 0.301, 0.018)
    m.box(cyan, tooth, 0.05, 0.225, 0.36, 0.1, 0.06, 0.026)
    if (i > 0)
      for (let j = -1; j <= 1; j++)
        m.box(dark, tooth - pitchX / 2 + 0.163 * j, 0.16, -0.008, 0.084, 0.026, 0.215, 0, 0, 0.43)
  }
  m.box(dark, -5.47, 0.035, 0, 0.356, 0.315, 0.414, 0.026)
  m.box(gold, -5.505, 0.132, 0, 0.278, 0.279, 0.363, 0.026)
  const group = new T.Group()
  m.finish(group)
  // The comb is lifted toward the viewer to stay clear of the moving goods.
  group.children[0].castShadow = group.children[0].receiveShadow = false
  return group
}

const perRow = 6
function sparkles() {
  const ray = new T.OctahedronGeometry(1).scale(0.2, 1, 0.2)
  const mesh = new T.InstancedMesh(
    mergeGeometries([ray, ray.clone().rotateZ(Math.PI / 2)]),
    new T.MeshBasicMaterial(),
    perRow * Math.max(...levelNames.map((_, i) => levelRows(i))),
  )
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  let seed = 426
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const points = Array.from({ length: mesh.count }, (_, i) => {
    mesh.setColorAt(i, new T.Color(i % 3 === 0 ? '#ffdb38' : '#fffcd6'))
    const col = Math.floor(((i % perRow) * COLS) / perRow)
    return {
      x: (col - (COLS - 1) / 2) * pitchX + (random() - 0.5) * 1.12,
      dz: (random() - 0.5) * 0.44,
      angle: (random() - 0.5) * 0.56,
      delay: random() * 0.024,
      radius: 0.082 + random() * 0.068,
    }
  })
  return { mesh, points }
}

export class Sorters {
  readonly group = new T.Group()
  private readonly rigs
  private readonly stars = sparkles()
  private readonly star = new T.Object3D()
  private readonly direction = new T.Vector3()

  constructor() {
    const bot = robot(),
      arm = rake()
    this.rigs = [
      { side: 1, bot, arm },
      { side: -1, bot: bot.clone(), arm: arm.clone() },
    ]
    for (const rig of this.rigs) this.group.add(rig.bot, rig.arm)
    this.group.add(this.stars.mesh)
    this.group.visible = false
  }

  update(time: number, rows: number, camera: T.OrthographicCamera) {
    this.group.visible = time >= robotEntry && time < introDuration
    if (!this.group.visible) return
    const arrival = (1 - T.MathUtils.clamp((time - robotEntry) / 0.08, 0, 1)) ** 3
    const depart = T.MathUtils.smoothstep(time, 1.36, 1.46)
    const length = T.MathUtils.smoothstep(time, 0.805, 0.88) * (1 - T.MathUtils.smoothstep(time, 1.35, 1.407))
    const edge = Math.max(-camera.left, camera.right) / camera.zoom
    // Scale around the grip so all eight teeth stay over their columns.
    // Allow 0.86 from the robot's centre to its outer edge during the lean.
    const size = Math.min(fullSize, (edge - gripX) / (handle + 0.86))
    const railX = gripX + handle * size
    const offset = Math.max(2.52, edge + 1.65 - railX) * (arrival + depart)
    const z = sweepZ(time, rows)
    const y = 1.171 + 0.074 * Math.cos((time - 0.9) * Math.PI * 40) + 0.22 * arrival
    const direction = camera.getWorldDirection(this.direction)
    // Preserve the projected grip position for every play angle.
    const lift = 3.54 - (y + size * 0.55)
    const dz = (lift * direction.z) / direction.y
    for (const { side, bot, arm } of this.rigs) {
      bot.visible = depart < 1
      bot.scale.set(size * side, size, size)
      bot.position.set(side * (railX + offset), y, z - 0.292 + 0.24 * arrival)
      bot.rotation.set(
        0.035,
        -side * 0.075,
        side * (arrival * 0.23 + depart * 0.4 + 0.032 * Math.sin(102 * time)),
      )
      arm.visible = length > 0.002
      arm.position.set(side * (armLength + offset), 3.54, z + dz)
      arm.scale.x = side * length
    }
    const { mesh, points } = this.stars
    mesh.count = 0
    for (let row = 0; row < rows; row++) {
      const elapsed = time - rowTime(row, rows)
      if (elapsed < 0 || elapsed > 0.11) continue
      const rowZ = 4.36 - (rows - 1 - row) * rowPitch
      for (let i = 0; i < perRow; i++) {
        const p = points[row * perRow + i]
        const age = (elapsed - p.delay) / 0.083
        if (age < 0 || age >= 1) continue
        this.star.position.set(p.x, 1.748 + age * 0.67, rowZ + p.dz)
        this.star.quaternion.copy(camera.quaternion)
        this.star.rotateZ(p.angle)
        this.star.scale.setScalar((p.radius + (row === rows - 1 ? 0.051 : 0)) * Math.sin(age * Math.PI))
        this.star.updateMatrix()
        mesh.setMatrixAt(mesh.count++, this.star.matrix)
      }
    }
    mesh.visible = mesh.count > 0
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
  }
}
