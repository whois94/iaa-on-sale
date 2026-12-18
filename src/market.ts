import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COLS, ROWS, levelNames, levelRows, levelStock, type Kind } from './rules.ts'
import { rowPitch, shelfScale } from './constants.ts'

const cream = '#fff7df',
  aqua = '#32c2bd',
  deep = '#167689',
  mint = '#8ce4d4'
const dark = '#243d52',
  honey = '#ffb338'
// Repaint the same fixtures at reset, without rebuilding any scene geometry.
// Trim, posts, rail tops, rear panels and awning.
const schemes = [
  [deep, aqua, mint, '#9ad6c8', '#c9efdf', '#23bcb3'],
  ['#205e96', '#389bd0', '#9fdbed', '#acdaed', '#d9f1f9', '#ff914d'],
  ['#403060', '#78568c', '#ffbe5b', '#e8beb4', '#fff1d9', '#df6a48'],
  ['#133459', '#2777a5', '#66e0e7', '#8cbde3', '#ddf9ff', '#109eb9'],
  ['#522341', '#ae375b', '#ffd474', '#ea997a', '#ffefcf', '#c63152'],
]
const cartPaint = ['#349ef4', '#ff9530', '#a376ee']
export const section: Record<Kind, [number, number, string, string]> = {
  milk: [-4.48, 1.54, '鲜牛奶', '#2789d3'],
  jam: [0, 1.54, '草莓酱', '#e64178'],
  oats: [4.48, 1.54, '麦片', '#e68614'],
  cola: [-4.48, 0.24, '可乐', '#d8443e'],
  chips: [0, 0.24, '薯片', '#8549c8'],
  tea: [4.48, 0.24, '绿茶', '#189568'],
}

const stock = levelNames.map((_, i) => levelStock(i))
export function aisleExtension(level: number) {
  return (levelRows(level) - ROWS) * rowPitch
}

// Keep both rows clear of the posts. The deeper orders fill ten slots each.
export function shelfScaleFor(kind: Kind, level = 0) {
  return stock[level][kind] > 12 ? 0.61 : shelfScale
}

// The upper shelf is recessed so its leading edge doesn't hide the lower row.
export function shelfZ(y: number, level = 0) {
  return (y > 1 ? -9.12 : -8.46) - aisleExtension(level)
}

/** Bottom center. Pack the back row first, then the front. */
export function shelfPosition(kind: Kind, index: number, level = 0): THREE.Vector3 {
  const [x, y] = section[kind]
  const columns = stock[level][kind] / 2
  const spacing = columns > 6 ? 0.414 : 0.67
  return new THREE.Vector3(
    x + ((index % columns) - (columns - 1) / 2) * spacing,
    y,
    shelfZ(y, level) + (index < columns ? -0.296 : 0.296),
  )
}

// Bake paint into vertex colors. The whole shop and each robot have one solid draw call.
export class Model {
  private parts: THREE.BufferGeometry[] = []
  private spans: { role: number; offset: number; count: number }[] = []
  private vertices = 0

  private add(
    shape: THREE.BufferGeometry,
    paint: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ) {
    const geometry = shape.index ? shape.toNonIndexed() : shape
    geometry.deleteAttribute('uv')
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    const color = new THREE.Color(paint)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const role = schemes[0].indexOf(paint)
    if (role >= 0) this.spans.push({ role, offset: this.vertices, count: colors.length / 3 })
    this.vertices += colors.length / 3
    this.parts.push(geometry)
  }

  box(
    paint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const shape = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d)
    this.add(shape, paint, x, y, z, rx, ry, rz)
  }

  round(
    paint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const shape = new THREE.SphereGeometry(0.5, 10, 7).scale(w, h, d)
    this.add(shape, paint, x, y, z, rx, ry, rz)
  }

  drum(
    paint: string,
    x: number,
    y: number,
    z: number,
    radius: number,
    h: number,
    rx = 0,
    rz = 0,
    base = radius,
  ) {
    this.add(new THREE.CylinderGeometry(radius, base, h, 16), paint, x, y, z, rx, 0, rz)
  }

  finish(group: THREE.Group) {
    const body = new THREE.Mesh(
      mergeGeometries(this.parts),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
      }),
    )
    body.castShadow = body.receiveShadow = true
    group.add(body)
    const spans = this.spans
    return (level: number) => {
      const palette = schemes[level] ?? schemes[0]
      const colors = body.geometry.getAttribute('color')
      const c = new THREE.Color()
      for (const { role, offset, count } of spans) {
        c.set(palette[role])
        for (let i = offset; i < offset + count; i++) colors.setXYZ(i, c.r, c.g, c.b)
      }
      colors.needsUpdate = true
    }
  }
}

export function paintedTexture(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function addFloor(group: THREE.Group, rows: number, extra: number) {
  const map = paintedTexture(1120, 1459 + Math.round(extra * 80), (ctx) => {
    // The tiles follow the product grid, including when sections of the floor are empty.
    ctx.scale(80, 80)
    ctx.translate(7, 10 + extra)
    ctx.fillStyle = '#d9cdbb'
    ctx.fillRect(-7, -10 - extra, 14, 18.24 + extra)
    const w = 12.44 / COLS,
      d = (12.78 + extra) / rows
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < COLS; col++) {
        const x = -6.22 + col * w,
          y = -7.68 - extra + row * d
        const tile = ctx.createLinearGradient(x, y, x + w * 0.4, y + d)
        tile.addColorStop(0, (row + col) % 2 ? '#f5e3c9' : '#fcf0de')
        tile.addColorStop(0.95, (row + col) % 2 ? '#faefdc' : '#fff9ed')
        tile.addColorStop(1, '#ebdac5')
        ctx.fillStyle = tile
        ctx.beginPath()
        ctx.roundRect(x + 0.019, y + 0.019, w - 0.038, d - 0.038, 0.075)
        ctx.fill()
        ctx.lineWidth = 0.021
        ctx.strokeStyle = '#fffff1'
        ctx.stroke()
      }
    }
    // Long, broken highlights from the shop windows on the polished tiles.
    ctx.save()
    ctx.beginPath()
    ctx.rect(-6.21, -7.67 - extra, 12.42, 12.76 + extra)
    ctx.clip()
    ctx.transform(1, 0, -0.66, 1, 0, 0)
    ctx.fillStyle = 'rgba(255,255,255,.32)'
    for (const x of [-10, -4, 2]) {
      ctx.fillRect(x, -8 - extra, 0.36, 14 + extra)
      ctx.fillRect(x + 0.58, -8 - extra, 1.48, 14 + extra)
    }
    ctx.restore()
    // Soft contact shadows along the plinths remain visible on low graphics settings.
    ctx.fillStyle = '#345261'
    ctx.shadowColor = 'rgba(26,74,81,.48)'
    ctx.shadowBlur = 34
    ctx.fillRect(-7, -10 - extra, 14, 2.16)
    for (const x of [-7, 6.32]) ctx.fillRect(x, -7.8 - extra, 0.68, 12.9 + extra)
    ctx.fillStyle = '#88d5ce'
    ctx.fillRect(-7, 5.2, 14, 3.04)
  })
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(13.98, 18.22 + extra),
    new THREE.MeshStandardMaterial({ map, roughness: 0.51 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.z = -0.88 - extra / 2
  floor.receiveShadow = true
  group.add(floor)
  return floor
}

// Back wall and supporting posts. The six movable trays are in Display.
function addShelves(m: Model, extra: number) {
  m.box(deep, 0, 1.55, -9.84 - extra, 13.76, 3.15, 0.22, 0.09)
  m.box('#c9efdf', 0, 1.53, -9.725 - extra, 13.52, 3, 0.06)
  m.box(deep, 0, 0.06, -8.86 - extra, 13.72, 0.14, 2.08)
  for (const x of [-4.48, 0, 4.48]) m.box('#9ad6c8', x, 0.8, -9.18 - extra, 4.43, 1.23, 0.11)
  for (const x of [-6.72, -2.24, 2.24, 6.72]) {
    m.box(deep, x, 1.53, -9.66 - extra, 0.18, 3.05, 0.28, 0.06)
    m.box(aqua, x, 0.82, -8.48 - extra, 0.15, 1.52, 1.38, 0.045)
    m.box(aqua, x, 2.16, -9.11 - extra, 0.15, 1.45, 1.35, 0.045)
    m.box(honey, x, 0.24, -7.79 - extra, 0.16, 0.22, 0.045, 0.02)
    m.box(mint, x, 2.14, -8.43 - extra, 0.085, 1.03, 0.035, 0.015)
  }
  // Candy-striped canopy with little rounded scallops.
  m.box(deep, 0, 3, -9.72 - extra, 13.75, 0.3, 0.4, 0.06)
  for (let i = 0; i < 21; i++) {
    const x = (i - 10) * 0.65
    const c = i % 2 ? cream : '#23bcb3'
    m.box(c, x, 3.204, -9.61 - extra, 0.654, 0.135, 0.77, 0.035, 0.3)
    m.box(c, x, 3.061, -9.277 - extra, 0.648, 0.195, 0.18, 0.075)
  }
}

function addEdgeDetails(m: Model, rows: number, extra: number) {
  for (const s of [-1, 1]) {
    const x = s * 6.61,
      centerZ = -1.29 - extra / 2
    m.box(deep, x, 0.14, centerZ, 0.76, 0.29, 12.96 + extra, 0.07)
    m.box(aqua, x, 0.48, centerZ, 0.72, 0.64, 12.86 + extra, 0.06)
    m.box(cream, x, 0.814, centerZ, 0.76, 0.155, 12.92 + extra, 0.06)
    m.box(mint, x, 0.9, centerZ, 0.54, 0.075, 12.82 + extra, 0.035)
    for (let i = 0; i < rows - 1; i++) {
      const z = railZ(i, extra)
      m.box(deep, x, 0.93, z, 0.55, 0.12, 1.1, 0.06)
      if (i % 2 && i !== rows - 2) {
        m.box(deep, x, 0.61, z + 0.7, 0.77, 0.83, 0.215, 0.04)
        m.drum(honey, x, 1.033, z + 0.7, 0.075, 0.034)
      }
    }
    // Inward-facing gold chevrons highlight the row next to the conveyor.
    m.box(dark, x, 0.67, 4.55, 0.77, 0.73, 1.24, 0.092)
    for (const side of [-1, 1])
      m.box('#ffd437', x, 1.064, 4.55 + side * 0.2, 0.64, 0.091, 0.177, 0.045, 0, -s * side * 0.95)

    const z = -7.13 - extra
    if (s === 1) {
      // Two nested hand baskets hanging off the end of the guardrail.
      m.box(deep, x, 1.01, z, 0.76, 0.23, 1.18, 0.07)
      for (let i = 0; i < 2; i++) {
        const y = 1.18 + i * 0.17
        m.box('#e37326', x, y, z, 0.615, 0.135, 0.92, 0.036)
        m.box(honey, x, y + 0.08, z, 0.744, 0.105, 1.04, 0.028)
      }
      m.box('#944d23', x, 1.476, z, 0.56, 0.025, 0.86, 0.01)
      for (let n = -2; n <= 2; n++) m.box('#ec9039', x, 1.489, z + n * 0.167, 0.415, 0.024, 0.074)
      for (const side of [-1, 1]) {
        m.box(deep, x, 1.55, z + side * 0.315, 0.665, 0.083, 0.102, 0.034)
        m.box(cream, x, 1.562, z + side * 0.315, 0.349, 0.085, 0.112, 0.032)
      }
      continue
    }
    m.drum('#f7aa57', x, 1.108, z, 0.34, 0.41, 0, 0, 0.27)
    m.drum(cream, x, 1.301, z, 0.372, 0.09)
    m.drum('#9e5c3d', x, 1.35, z, 0.307, 0.03)
    for (let l = 0; l < 8; l++) {
      const angle = (l * Math.PI) / 4
      const h = l % 2 ? 0.61 : 0.45
      m.round(
        l % 2 ? '#28a779' : '#87d354',
        x + Math.sin(angle) * 0.185,
        1.34 + h * 0.34,
        z + Math.cos(angle) * 0.185,
        0.23,
        h,
        0.174,
        0.78,
        angle,
      )
    }
    m.round('#b1e16c', x, 1.64, z, 0.249, 0.715, 0.255)
  }
}

// One pair of lights per row shift. The pickup row has gold chevrons.
const railZ = (i: number, extra: number) => -5.93 - extra + i * rowPitch
function railLights(rows: number, extra: number) {
  const strip = new THREE.InstancedMesh(
    new RoundedBoxGeometry(0.31, 0.08, 0.83, 1, 0.04),
    new THREE.MeshBasicMaterial(),
    2 * (rows - 1),
  )
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < strip.count; i++)
    strip.setMatrixAt(i, matrix.makeTranslation(i % 2 ? 6.61 : -6.61, 1.001, railZ(i >> 1, extra)))
  return strip
}

function glint() {
  const map = paintedTexture(384, 96, (c) => {
    const light = c.createLinearGradient(0, 0, 384, 0)
    light.addColorStop(0, 'rgba(255,253,214,0)')
    light.addColorStop(0.52, 'rgba(255,252,218,.7)')
    light.addColorStop(0.59, '#fffef8')
    light.addColorStop(0.68, 'rgba(255,254,228,.3)')
    light.addColorStop(1, 'rgba(255,252,214,0)')
    c.fillStyle = light
    c.fillRect(0, 0, 384, 96)
    c.fillStyle = '#ffffef'
    for (const [x, y, r] of [
      [89, 33, 18],
      [273, 38, 32],
      [303, 66, 11],
    ]) {
      c.beginPath()
      c.moveTo(x, y - r)
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2
        c.quadraticCurveTo(x, y, x + r * Math.cos(a), y + r * Math.sin(a))
      }
      c.fill()
    }
  })
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(4.42, 1.3),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  beam.rotation.x = -Math.PI / 2
  beam.visible = false
  return beam
}

function makeAisle(rowCount: number, extra: number) {
  const market = new THREE.Group()
  const centerZ = -0.88 - extra / 2
  const m = new Model()
  m.box(deep, 0, -0.325, centerZ, 13.98, 0.42, 18.22 + extra, 0.16)
  m.box(aqua, 0, -0.126, centerZ, 14, 0.242, 18.24 + extra, 0.092)
  m.box(mint, 0, -0.202, 8.22, 13.6, 0.055, 0.023, 0.011)
  const floor = addFloor(market, rowCount, extra)
  addShelves(m, extra)
  addEdgeDetails(m, rowCount, extra)
  const repaint = m.finish(market)
  const lamps = railLights(rowCount, extra),
    beam = glint()
  market.add(lamps, beam)
  let rows = -1,
    age = 0
  const lit = new THREE.Color(),
    dim = new THREE.Color()
  return Object.assign(market, {
    reset(level: number) {
      repaint(level)
      floor.material.color.set(['#ffffff', '#fffefa', '#fff5df', '#e0f5ff', '#fff4e6'][level] ?? '#ffffff')
      lit.set(['#fffbc0', '#fffbc0', '#ffe28c', '#8ffffe', '#ffe374'][level])
      dim.set(['#5aa4ac', '#5aa4ac', '#77537e', '#266483', '#912f4f'][level])
      rows = -1
      beam.visible = false
    },
    tick(dt: number, remaining: number) {
      const cleared = rowCount - Math.ceil(remaining / COLS)
      if (rows !== cleared) {
        for (let i = 0; i < lamps.count; i++) lamps.setColorAt(i, i < 2 * cleared ? lit : dim)
        lamps.instanceColor!.needsUpdate = true
        beam.visible = rows >= 0 && cleared < rowCount
        rows = cleared
        age = 0
      }
      if (!beam.visible) return
      age += dt
      const f = THREE.MathUtils.clamp((age - 0.32) / 0.72, 0, 1)
      beam.position.set(-4 + 8 * f, 0.011, -6.92 - extra + (rows - 1) * rowPitch)
      beam.material.opacity = 0.85 * Math.sin(Math.PI * f)
      if (f >= 1) beam.visible = false
    },
  })
}

// Shops with the same row count share an aisle mesh across restarts.
export function makeMarket() {
  const market = new THREE.Group()
  market.name = 'Supermarket'
  const aisles = new Map<number, ReturnType<typeof makeAisle>>()
  let active: ReturnType<typeof makeAisle>
  return Object.assign(market, {
    reset(level: number) {
      const rows = levelRows(level)
      let aisle = aisles.get(rows)
      if (!aisle) {
        aisle = makeAisle(rows, aisleExtension(level))
        aisles.set(rows, aisle)
      }
      if (active !== aisle) {
        if (active) market.remove(active)
        market.add(aisle)
        active = aisle
      }
      active.reset(level)
    },
    tick(dt: number, remaining: number) {
      active.tick(dt, remaining)
    },
  })
}

/** A small open-topped stocking robot. Origin at the wheel contacts; +Z faces out. */
export function makeCart(index: number): THREE.Group {
  const cart = new THREE.Group()
  cart.name = 'Stocker ' + (index + 1)
  const paint = cartPaint[index % cartPaint.length]
  const m = new Model()
  m.box(dark, 0, 0.218, 0, 1.24, 0.224, 0.87, 0.077)
  for (const s of [-1, 1]) {
    for (const z of [-0.282, 0.282]) {
      m.drum(dark, s * 0.643, 0.167, z, 0.167, 0.22, 0, Math.PI / 2)
      m.drum(cream, s * 0.759, 0.167, z, 0.096, 0.024, 0, Math.PI / 2)
    }
  }
  m.box(paint, 0, 0.44, 0, 1.515, 0.486, 1.023, 0.15)
  m.box(cream, 0, 0.643, 0, 1.54, 0.122, 1.042, 0.056)
  m.box(dark, 0, 0.712, 0, 1.355, 0.05, 0.87, 0.021)
  for (const s of [-1, 1]) {
    m.box(paint, s * 0.679, 0.833, 0, 0.112, 0.321, 0.967, 0.041)
    for (let i = -3; i <= 3; i++) {
      m.box(paint, i * 0.193, 0.823, s * 0.429, 0.112, 0.283, 0.094, 0.014)
    }
    m.box(paint, 0, 0.99, s * 0.437, 1.49, 0.112, 0.132, 0.052)
    m.box(paint, s * 0.687, 0.99, 0, 0.125, 0.112, 0.924, 0.053)
    m.box('#ffd156', s * 0.62, 0.445, 0.487, 0.132, 0.118, 0.066, 0.031, -0.36)
  }
  m.box(dark, 0, 0.477, 0.552, 0.939, 0.376, 0.16, 0.08, -0.47)
  for (const s of [-1, 1]) m.box('#c7fff4', s * 0.226, 0.536, 0.618, 0.091, 0.172, 0.047, 0.024, -0.47)
  for (const s of [-1, 1])
    m.box('#a8fff0', s * 0.044, 0.464, 0.66, 0.112, 0.034, 0.035, 0.015, -0.47, 0, s * 0.35)
  m.finish(cart)
  return cart
}
