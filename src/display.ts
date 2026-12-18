import * as T from 'three'
import { Model, paintedTexture, section, shelfPosition, shelfZ } from './market'
import { pan } from './camera'
import { kinds } from './constants'
import { levelStock, type Kind } from './rules'

// The six trays fold into a taller display, keeping their products together.
// The back row in each bay rises on a shallow step to reveal every label.
const showcase: Record<Kind, [number, number]> = {
  milk: [-1, 2],
  jam: [1, 2],
  cola: [-1, 1],
  oats: [1, 1],
  chips: [-1, 0],
  tea: [1, 0],
}
const rise = 0.52
const { smoothstep, lerp } = T.MathUtils
const prices: Record<Kind, string> = {
  milk: '6.5',
  jam: '9.9',
  cola: '3.5',
  tea: '4.5',
  chips: '5.9',
  oats: '8.9',
}

// Price tags slide out with the opening display. Keep all numbers off the
// shelf during play so the only quantities visible are the player's orders.
function makePrice(kind: Kind) {
  const map = paintedTexture(288, 128, (c) => {
    c.fillStyle = '#ffe080'
    c.beginPath()
    c.roundRect(0, 0, 288, 128, 18)
    c.fill()
    c.fillStyle = '#fff8cf'
    c.beginPath()
    c.roundRect(6, 6, 276, 116, 14)
    c.fill()
    c.fillStyle = '#965014'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 93px system-ui, sans-serif'
    c.fillText('¥' + prices[kind], 144, 66)
  })
  const tag = new T.Mesh(new T.PlaneGeometry(1.38, 0.61), new T.MeshBasicMaterial({ map, transparent: true }))
  tag.position.set(1.97, 0, 0.05)
  return tag
}

function makeDeck(color: string, slots: T.Vector3[]) {
  const group = new T.Group()
  const deck = new Model()
  deck.box('#fff7df', 0, -0.079, 0, 4.47, 0.158, 1.32, 0.045)
  deck.box(color, 0, -0.086, 0.66, 4.22, 0.08, 0.03, 0.012)
  // Faint divided shelf liners disappear naturally beneath the goods.
  const compact = slots.length > 12
  for (const { x } of slots.slice(0, slots.length / 2)) {
    deck.box('#ecdfc9', x, 0.002, 0, compact ? 0.392 : 0.598, 0.008, 1.09)
    deck.box('#fff8e9', x, 0.007, 0, compact ? 0.341 : 0.546, 0.007, 1.04)
  }
  deck.finish(group)
  return group
}

function makeTray(kind: Kind) {
  const [x, y, label, color] = section[kind]
  const group = new T.Group()
  const decks = new Map<number, T.Group>()
  const origin = new T.Vector3(x, y, shelfZ(y))
  const slots: T.Vector3[] = []
  const [side, row] = showcase[kind]
  const target = new T.Vector3(side * 2.3, 0.73 + row * 2.4, (1 - row) * 0.87)

  const sign = new T.Group()
  const plate = new Model()
  plate.box('#fff8dc', 0, 0, 0, 2.47, 0.64, 0.095, 0.047)
  plate.finish(sign)
  const badge = (full: boolean) =>
    paintedTexture(512, 128, (c) => {
      c.fillStyle = color
      c.fillRect(0, 0, 512, 128)
      const gloss = c.createLinearGradient(0, 0, 0, 128)
      gloss.addColorStop(0, 'rgba(255,255,255,.12)')
      gloss.addColorStop(0.32, 'rgba(27,24,63,.08)')
      gloss.addColorStop(1, 'rgba(27,24,63,.26)')
      c.fillStyle = gloss
      c.fillRect(0, 0, 512, 128)
      c.fillStyle = '#fffdf2'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = '900 91px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
      c.fillText(label, full ? 222 : 256, 68)
      for (const px of full ? [36] : [36, 476]) {
        c.beginPath()
        c.arc(px, 64, 8, 0, Math.PI * 2)
        c.fill()
      }
      if (full) {
        c.beginPath()
        c.fillStyle = '#ffe677'
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2,
            r = i % 2 ? 26 : 51
          c.lineTo(442 + Math.cos(a) * r, 65 + Math.sin(a) * r)
        }
        c.fill()
      }
    })
  const map = badge(false),
    complete = badge(true)
  const text = new T.Mesh(new T.PlaneGeometry(2.36, 0.55), new T.MeshBasicMaterial({ map }))
  text.position.z = 0.053
  const price = makePrice(kind)
  sign.add(text, price)
  group.add(sign)

  const lamps = new T.Mesh(
    new T.BoxGeometry(4.23, 0.098, 0.047),
    new T.MeshBasicMaterial({ color: 0xffef70 }),
  )
  lamps.position.set(0, -0.075, 0.686)
  group.add(lamps)
  const back = new T.Group()
  const wall = new Model()
  wall.box('#167689', 0, 1.13, -0.776, 4.59, 2.48, 0.22, 0.085)
  wall.box('#c9efdf', 0, 1.1, -0.683, 4.4, 2.38, 0.078, 0.03)
  for (const d of [-1, 1]) {
    wall.box('#32c2bd', d * 2.217, 1.109, -0.084, 0.15, 2.47, 1.3, 0.07)
    wall.box('#8ce4d4', d * 2.217, 1.1, 0.567, 0.111, 2.28, 0.053, 0.023)
  }
  const repaint = wall.finish(back)
  const step = new T.Mesh(
    new T.BoxGeometry(4.28, rise, 0.591),
    new T.MeshStandardMaterial({ color: 0x79d9cb }),
  )
  step.position.z = -0.296
  group.add(step, back)
  return {
    group,
    decks,
    origin,
    target,
    slots,
    sign,
    lamps,
    back,
    step,
    price,
    repaint,
    text,
    map,
    complete,
    pulse: 0,
    full: false,
  }
}

function marquee() {
  const group = new T.Group()
  const m = new Model()
  m.box('#167689', 0, 0.18, 0.41, 9.44, 0.81, 2.4, 0.18)
  m.box('#32c2bd', 0, 0.225, 1.53, 9.25, 0.56, 0.28, 0.12)
  m.box('#8ce4d4', 0, 0.24, 1.67, 8.95, 0.137, 0.045, 0.019)
  m.box('#167689', 0, 8.55, -1.36, 9.42, 0.94, 1.27, 0.15)
  for (let i = -8; i <= 8; i++) {
    const x = i * 0.55,
      c = i % 2 ? '#fff6d8' : '#23bcb3'
    m.box(c, x, 8.842, -1.128, 0.55, 0.17, 1.62, 0.052, 0.21)
    m.box(c, x, 8.55, -0.36, 0.55, 0.345, 0.2, 0.095)
  }
  for (const d of [-1, 1]) {
    m.box('#fec146', d * 1.65, 9, -1, 0.15, 1.66, 0.14, 0.058)
    m.box('#167689', d * 4.674, 4.2, -1.5, 0.165, 8.65, 0.265, 0.05)
    m.box('#ffd366', d * 4.674, 8.55, -1.5, 0.246, 0.34, 0.324, 0.08)
  }
  const repaint = m.finish(group)
  const lightBox = new T.Group()
  const casing = new Model()
  casing.box('#105275', 0, 0, 0, 5.31, 1.58, 0.28, 0.126)
  casing.box('#f8aa29', 0, 0, 0.112, 5.225, 1.49, 0.186, 0.086)
  casing.finish(lightBox)
  const map = paintedTexture(960, 255, (c) => {
    c.fillStyle = '#ffdc51'
    c.fillRect(0, 0, 960, 255)
    c.fillStyle = '#fffbe8'
    c.beginPath()
    c.roundRect(12, 10, 936, 235, 90)
    c.fill()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '1000 169px "PingFang SC", "Microsoft YaHei", sans-serif'
    c.fillStyle = '#126778'
    c.fillText('营业中', 480, 133)
    for (const x of [116, 844]) {
      c.fillStyle = '#ff9b1f'
      c.beginPath()
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI * 0.5,
          r = i % 2 ? 35 : 70
        c.lineTo(x + Math.cos(angle) * r, 130 + Math.sin(angle) * r)
      }
      c.fill()
    }
  })
  const board = new T.Mesh(new T.PlaneGeometry(5.08, 1.36), new T.MeshBasicMaterial({ map }))
  board.position.z = 0.208
  lightBox.add(board)
  lightBox.position.set(0, 9.48, -0.61)
  group.add(lightBox)

  const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.083, 8, 6), new T.MeshBasicMaterial(), 18)
  const matrix = new T.Matrix4()
  for (let i = 0; i < 18; i++) {
    bulbs.setMatrixAt(i, matrix.makeTranslation((i % 9) - 4, i < 9 ? 0.24 : 8.55, i < 9 ? 1.7 : -0.22))
  }
  group.add(bulbs)
  return { group, bulbs, lightBox, repaint }
}

function confetti() {
  const flakes = new T.InstancedMesh(
    new T.PlaneGeometry(0.102, 0.22),
    new T.MeshBasicMaterial({ side: T.DoubleSide }),
    120,
  )
  const colors = ['#ffb51c', '#ff557a', '#1bb69a', '#638fec', '#bd69ff']
  for (let i = 0; i < flakes.count; i++) flakes.setColorAt(i, new T.Color(colors[i % colors.length]))
  flakes.frustumCulled = false
  return flakes
}

export class Display {
  readonly group = new T.Group()
  private trays = Object.fromEntries(kinds.map((k) => [k, makeTray(k)])) as Record<
    Kind,
    ReturnType<typeof makeTray>
  >
  private crown = marquee()
  private paper = confetti()
  private dummy = new T.Object3D()
  private t = 0

  constructor() {
    this.group.add(...kinds.map((k) => this.trays[k].group), this.crown.group, this.paper)
    this.reset()
  }

  reset(level = 0) {
    this.crown.repaint(level)
    const stock = levelStock(level)
    for (const k of kinds) {
      const tray = this.trays[k]
      tray.origin.z = shelfZ(tray.origin.y, level)
      if (tray.slots.length !== stock[k]) {
        tray.slots = Array.from({ length: stock[k] }, (_, i) => shelfPosition(k, i, level).sub(tray.origin))
        if (!tray.decks.has(stock[k])) {
          const deck = makeDeck(section[k][3], tray.slots)
          tray.decks.set(stock[k], deck)
          tray.group.add(deck)
        }
        tray.decks.forEach((deck, count) => (deck.visible = count === stock[k]))
      }
      tray.repaint(level)
      tray.step.material.color.set(['#79d9cb', '#8ccddd', '#ffbb6f', '#4ccedc', '#ef7e5c'][level] ?? '#79d9cb')
      tray.text.material.map = tray.map
      tray.pulse = 0
      tray.full = false
      tray.lamps.visible = false
    }
    this.frame(0)
    this.paper.visible = false
  }

  // The light strip stays on once the shelf is full.
  light(kind: Kind, full: boolean) {
    this.trays[kind].pulse = 0.45
    if (full) {
      const tray = this.trays[kind]
      tray.full = true
      tray.text.material.map = tray.complete
    }
  }

  private frame(t: number) {
    this.t = t
    const lift = smoothstep(t, 0, 0.8)
    const tag = smoothstep(t, 0.64, 1)
    for (const k of kinds) {
      const a = this.trays[k]
      const high = a.origin.y > 1
      a.group.position.lerpVectors(a.origin, a.target, lift)
      a.group.position.x = lerp(a.origin.x, a.target.x, pan(t))
      a.sign.position.set(
        -0.705 * tag,
        lerp(high ? 1.68 : 1.37, 2.03, lift),
        lerp(high ? 0.055 : 0.11, -0.09, lift),
      )
      a.sign.rotation.x = lerp(-0.85, -0.49, lift)
      a.price.visible = tag > 0
      a.price.scale.setScalar(tag)
      a.price.position.x = 1.28 + 0.69 * tag
      a.back.visible = t > 0
      a.back.scale.y = Math.max(lift, 0.001)
      a.step.visible = t > 0
      a.step.scale.y = lift
      a.step.position.y = lift * rise * 0.5
    }
    const reveal = smoothstep(t, 0.62, 1)
    this.crown.group.visible = reveal > 0
    this.crown.group.scale.y = Math.max(reveal, 0.001)
    this.crown.lightBox.rotation.x = -0.49 + (1 - reveal) * 1.3
  }

  // Keep every package on its moving tray during the camera move.
  position(kind: Kind, index: number, height: number, out: T.Vector3) {
    const a = this.trays[kind]
    out.addVectors(a.group.position, a.slots[index])
    out.y += height * 0.5 + (index < a.slots.length / 2 ? rise * a.step.scale.y : 0)
  }

  tick(dt: number, opening: number) {
    for (const k of kinds) {
      const a = this.trays[k]
      a.pulse = Math.max(0, a.pulse - dt)
      a.lamps.visible = a.full || a.pulse > 0
      if (a.lamps.visible) {
        a.lamps.material.color.setHex(a.pulse > 0 ? 0xffff9d : 0x54ffc5)
        a.lamps.scale.y = 1 + 0.88 * a.pulse
      }
    }
    if (opening < 0) return
    const f = smoothstep(opening, 0, 1.35)
    if (f !== this.t) this.frame(f)
    const bulbs = this.crown.bulbs
    const color = new T.Color()
    for (let i = 0; i < bulbs.count; i++)
      bulbs.setColorAt(i, color.setHex((i + Math.floor(opening * 4)) % 2 ? 0xffdb39 : 0xffffee))
    bulbs.instanceColor!.needsUpdate = true
    const s = opening - 0.91
    this.paper.visible = s > 0 && s < 3.2
    if (!this.paper.visible) return
    for (let i = 0; i < this.paper.count; i++) {
      const t = Math.max(0, s - 0.092 * (i % 8))
      const x = (i % 2 ? -1 : 1) * (5.55 - t * (1.2 + ((i * 17) % 53) * 0.074))
      this.dummy.position.set(
        x,
        1 + t * (12 + ((i * 31) % 29) * 0.15) - 7.7 * t * t,
        2 + ((i * 13) % 9) * 0.12,
      )
      this.dummy.rotation.set(t * 5 + i, i * 17 + t * 4, i + t * 6)
      this.dummy.updateMatrix()
      this.paper.setMatrixAt(i, this.dummy.matrix)
    }
    this.paper.instanceMatrix.needsUpdate = true
  }
}
