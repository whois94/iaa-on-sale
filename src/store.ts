import * as T from 'three'
import { loadGoods, photo } from './goods'
import { makeCart, makeMarket, paintedTexture, shelfScaleFor } from './market'
import { Display } from './display'
import { chainWindow } from './feedback'
import { makeBelt, beltPosition } from './belt'
import { advance, enter, positionX, liftTime } from './track'
import { View } from './camera'
import { Piles, goodsScale, key, shiftedKey } from './piles'
import { COLS, isSplit, levelNames, levelRows, levelStock, type State, type Kind } from './rules'
import { kinds, colors, rowPitch } from './constants'
import { Sound } from './sound'
import { IntroMotion, introDuration, loadTracks } from './intro'
import { Sorters } from './sorters'
import { Impacts } from './impacts'
import type { Motion, Lane, Pickup } from './conveyor'

type Item = {
  obj: T.Group
  material: T.MeshStandardMaterial
  shadow: T.Mesh
  kind: Kind
}
type Cargo = {
  item: Item
  age: number
  from: T.Vector3
  turn: T.Quaternion
}
type Load = { kind: Kind; capacity: number; cargo: Cargo[]; age: number; phase: number; pulse: number }
type Shipment = { car: number; load: Load; age: number; destinations: T.Vector3[]; streak: number }
const upright = new T.Quaternion()
const smooth = (p: number) => p * p * (3 - 2 * p)
const getCounts = () => Object.fromEntries(kinds.map((k) => [k, 0])) as Record<Kind, number>
const loadTime = 0.21,
  flightTime = 0.68,
  stagger = 0.056,
  cartScale = 1.22
// Basket interior is 1.24 x .74. Maximum carton dimensions are .66 x .60.
// In a large order items seven through ten stack on the tray below them.
const cargoScale = (capacity: number) =>
  (capacity <= 2 ? 0.655 : capacity <= 4 ? 0.555 : capacity <= 6 ? 0.51 : 0.455) * cartScale
const amber = 0xffb81b
const gold = new T.Color(0xffd35d)
const green = 0x34ffbc
const blue = 0x3b9aff
// Keep the contact times identical. The heavier jars follow a lower arc,
// while tall bottles and the light chip packs settle with a little roll.
const handling: Record<Kind, { hop: number; tilt: number; lift: number; swing: number }> = {
  jam: { hop: 0.23, tilt: 0.09, lift: 3.25, swing: 0.07 },
  milk: { hop: 0.34, tilt: 0.17, lift: 3.7, swing: 0.14 },
  cola: { hop: 0.41, tilt: 0.32, lift: 3.85, swing: 0.32 },
  tea: { hop: 0.34, tilt: 0.21, lift: 3.95, swing: 0.2 },
  oats: { hop: 0.29, tilt: 0.16, lift: 3.6, swing: 0.13 },
  chips: { hop: 0.51, tilt: 0.27, lift: 4.35, swing: 0.38 },
}
const foot = (obj: T.Object3D, w: number, h: number) => {
  obj.scale.set(w, h, 1)
  obj.rotation.x = -Math.PI / 2
  return obj
}

function shadowMaker() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  const grad = c.createRadialGradient(32, 32, 1, 32, 32, 32)
  grad.addColorStop(0, 'rgba(61,39,26,.45)')
  grad.addColorStop(0.56, 'rgba(64,43,33,.26)')
  grad.addColorStop(1, 'rgba(64,37,23,0)')
  c.fillStyle = grad
  c.fillRect(0, 0, 64, 64)
  const mat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
  })
  const plane = new T.PlaneGeometry(1, 1)
  return (w: number, h: number) => {
    const mesh = new T.Mesh(plane, mat)
    foot(mesh, w, h)
    return mesh
  }
}

// Match the soft contact shadow to the package's footprint. A fallen
// bottle rests on its body with the narrow cap hanging over one end.
function groundShadow({ obj, shadow, kind }: Item) {
  const { x, y, z, w } = obj.quaternion
  const lying = Math.min(1, 2 * (x * x + z * z))
  const cap = kind === 'tea' ? 0.16 : 0
  shadow.position.set(obj.position.x - cap * 2 * (x * y - w * z), 0.024, obj.position.z)
  if (kind === 'tea' || kind === 'cola') {
    shadow.scale.set(1.25 + 0.62 * lying, 1.25 - 0.09 * lying, 1)
  } else if (kind === 'chips') {
    shadow.scale.set(1.44, 0.84 + 0.94 * lying, 1)
  } else if (kind !== 'jam') {
    shadow.scale.set(1.48, 1.16, 1)
    shadow.rotation.z = Math.atan2(2 * (w * y - x * z), 1 - 2 * (y * y + z * z))
  }
}

function badge(missed: boolean) {
  const map = paintedTexture(96, 96, (c) => {
    c.beginPath()
    c.arc(48, 48, 45, 0, Math.PI * 2)
    c.fillStyle = missed ? '#274e93' : '#a35c09'
    c.fill()
    c.beginPath()
    c.arc(48, 48, 39, 0, Math.PI * 2)
    c.fillStyle = missed ? '#78ebff' : '#ffe273'
    c.fill()
    c.strokeStyle = missed ? '#174487' : '#753803'
    c.lineCap = c.lineJoin = 'round'
    c.lineWidth = 9
    c.beginPath()
    if (missed) {
      c.arc(48, 48, 22, Math.PI * 0.89, Math.PI * 2.53)
      c.moveTo(18, 40)
      c.lineTo(25, 57)
      c.lineTo(40, 48)
    } else {
      c.arc(48, 48, 25, 0, Math.PI * 2)
      c.lineWidth = 6
      c.moveTo(48, 33)
      c.lineTo(48, 48)
      c.lineTo(59, 54)
    }
    c.stroke()
  })
  return new T.SpriteMaterial({ map, depthWrite: false })
}

export class Store {
  private scene = new T.Scene()
  private view: View
  private renderer: T.WebGLRenderer
  private piles!: Piles
  private level = 0
  private stock = levelStock(0)
  private pool = {} as Record<Kind, Item[]>
  private size = {} as Record<Kind, T.Vector3>
  private vertices = {} as Record<Kind, ArrayLike<number>>
  private goods = new Map<number, Item>()
  private counts = getCounts()
  private landed = getCounts()
  private belt = makeBelt()
  private market = makeMarket()
  private display = new Display()
  private seats = new Map<Item, number>()
  private tracks: Int16Array[] = []
  private intro?: IntroMotion
  private sorters = new Sorters()
  private impacts = new Impacts()
  private opening = -1
  private badges = [badge(false), badge(true)]
  private markers = [0, 1, 2].map(() => new T.Sprite(this.badges[0]))
  private bodies: T.MeshStandardMaterial[] = []
  private waiting = 0
  private missed = 0
  private lastDelivery = -Infinity
  private streak = 0
  private rowPulse = 0
  private carts = [0, 1, 2].map(makeCart)
  private tags = Array.from(document.querySelectorAll<HTMLElement>('.tag'))
  private loads: (Load | null)[] = []
  private shipments: Shipment[] = []
  private sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(0.1),
    new T.MeshBasicMaterial({ color: 0xffc830 }),
    384,
  )
  private flashes: { point: T.Vector3; age: number }[] = []
  private now = 0
  private markKind?: Kind
  private band = new T.Mesh(new T.PlaneGeometry(12.48, 1.42), new T.MeshStandardMaterial({ color: gold }))
  private divider = new T.Group()
  onTap?: (kind: Kind, open: boolean) => void
  onSkip?: () => void

  constructor(
    canvas: HTMLCanvasElement,
    private sound: Sound,
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    // A press begun during the intro must not dispatch a truck if the
    // animation ends before the player releases their finger.
    let skipPress = false
    canvas.addEventListener('pointerdown', () => (skipPress = this.entering))
    this.view = new View(canvas, (p) => {
      if (this.entering) this.onSkip?.()
      else if (!skipPress) this.raycast(p)
      skipPress = false
    })
    const light = new T.DirectionalLight(0xfff4e2, 2.05)
    light.position.set(-8, 19, 9)
    light.castShadow = true
    const shadow = light.shadow
    Object.assign(shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.5, far: 40 })
    shadow.camera.updateProjectionMatrix()
    shadow.mapSize.set(1536, 1536)
    shadow.normalBias = 0.025
    shadow.bias = -0.00025
    const fill = new T.DirectionalLight(0xccefff, 0.52)
    fill.position.set(5, 6, -5)
    this.scene.add(light, new T.HemisphereLight(0xfffcf6, 0xf2eee9, 1.68), fill)
    const mak = shadowMaker()
    this.scene.add(this.market, this.display.group, this.belt.group)
    this.carts.forEach((cart, i) => {
      this.bodies.push((cart.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material)
      const marker = this.markers[i]
      marker.position.set(0.96, 0.91, 0)
      marker.scale.setScalar(0.64)
      marker.visible = false
      cart.add(marker)
      const blob = mak(2.23, 1.65)
      blob.position.y = 0.024
      cart.add(blob)
      this.scene.add(cart)
    })
    this.band.rotation.x = -Math.PI / 2
    this.band.position.set(0, 0.012, 4.36)
    this.band.receiveShadow = true
    for (const z of [3.65, 5.07]) {
      const stripe = new T.Mesh(
        new T.PlaneGeometry(12.52, 0.075),
        new T.MeshBasicMaterial({ color: 0xff981b }),
      )
      stripe.rotation.x = -Math.PI / 2
      stripe.position.set(0, 0.017, z)
      this.band.attach(stripe)
    }
    this.sparks.frustumCulled = false
    this.sparks.count = 0
    // The two feed lanes share the belt. Keep their boundary visible all
    // the way from the rear stock to the highlighted pickup strip.
    for (const side of [-1, 1]) {
      const rail = new T.Mesh(new T.PlaneGeometry(0.074, 1),
        new T.MeshBasicMaterial({ color: side < 0 ? 0x105783 : 0xfffcdb }))
      rail.rotation.x = -Math.PI / 2
      rail.position.set(side * 0.037, 0.043, 0)
      this.divider.add(rail)
    }
    this.scene.add(this.sparks, this.band, this.divider, this.sorters.group, this.impacts.group)
    const adapt = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      this.renderer.setSize(w, h, false)
      this.view.resize(w, h)
      this.paint()
    }
    new ResizeObserver(adapt).observe(canvas)
    adapt()
  }
  async prepare() {
    const [create, tracks] = await Promise.all([loadGoods(), loadTracks()])
    this.tracks = tracks
    const shadow = shadowMaker()
    const stocks = levelNames.map((_, level) => levelStock(level))
    for (const kind of kinds) {
      const length = Math.max(...stocks.map((stock) => stock[kind]))
      this.pool[kind] = Array.from({ length }, () => {
        const obj = create(kind)
        let mat!: T.MeshStandardMaterial
        obj.traverse((node) => {
          if (node instanceof T.Mesh) {
            this.vertices[kind] ??= node.geometry.attributes.position.array
            mat = node.material = node.material.clone()
            mat.emissive.setHex(amber)
            mat.emissiveIntensity = 0
          }
        })
        this.size[kind] ??= new T.Box3().setFromObject(obj).getSize(new T.Vector3())
        const blob = shadow(1.4, 1.4)
        this.scene.add(obj, blob)
        return { obj, material: mat, shadow: blob, kind }
      })
    }
  }

  private place(item: Item) {
    const kind = item.kind
    const index = this.counts[kind]++
    this.seats.set(item, index)
    const p = new T.Vector3()
    this.display.position(kind, index, this.size[kind].y * shelfScaleFor(kind, this.level), p)
    return p
  }

  celebrate() {
    if (this.opening < 0) this.opening = 0
  }

  setWaiting(waitMask: number, missedMask: number) {
    this.waiting = waitMask
    this.missed = missedMask
  }

  resumeCar(car: number) {
    const load = this.loads[car] ?? this.shipments.find((b) => b.car === car && b.age < liftTime)?.load
    if (!load) return
    load.pulse = 0.64
    const contact = this.carts[car].position.clone()
    contact.y += 1.24
    this.flashes.push({ point: contact, age: 0 })
    this.sound.resume()
  }

  reset(level: number, state: State, motion?: Motion) {
    this.now = 0
    this.intro = undefined
    this.impacts.group.visible = this.sorters.group.visible = false
    this.band.material.color.copy(gold)
    this.opening = -1
    this.level = level
    this.divider.visible = isSplit(level)
    this.divider.scale.z = levelRows(level) * rowPitch
    this.divider.position.z = 5.07 - this.divider.scale.z / 2
    this.stock = levelStock(level)
    for (const kind of kinds) {
      this.pool[kind].forEach(({ obj, shadow }, index) => {
        obj.visible = index < this.stock[kind]
        shadow.visible = false
      })
    }
    this.view.reset(level)
    this.display.reset(level)
    this.market.reset(level)
    this.market.visible = this.belt.group.visible = true
    this.market.position.z = this.belt.group.position.z = 0
    this.seats.clear()
    this.setWaiting(0, 0)
    this.streak = this.rowPulse = 0
    this.lastDelivery = -Infinity
    this.shipments = []
    this.flashes = []
    this.sparks.count = 0
    this.goods.clear()
    this.counts = getCounts()
    this.landed = getCounts()
    this.markKind = undefined
    this.piles?.free()
    this.piles = new Piles(state.floor, this.size, level, motion?.shiftLeft, this.vertices, motion?.shiftIndex)
    const used = getCounts()
    const take = (kind: Kind) => {
      const item = this.pool[kind][used[kind]++]
      item.material.emissiveIntensity = 0
      item.shadow.visible = false
      item.obj.quaternion.identity()
      return item
    }
    state.floor.forEach((row, r) =>
      row.forEach((kind, c) => {
        if (!kind) return
        const id = key(r, c)
        const item = take(kind)
        const { position, rotation, scale } = this.piles.pose(id)
        this.goods.set(id, item)
        item.obj.scale.setScalar(scale)
        item.obj.position.copy(position)
        item.obj.quaternion.copy(rotation)
        item.shadow.visible = true
        groundShadow(item)
      }),
    )
    this.loads = state.cars.map((job, i) => {
      if (!job) return null
      const kind = job.order.kind
      const cargo = Array.from({ length: job.done }, () => ({
        item: take(kind),
        age: 1,
        from: new T.Vector3(),
        turn: upright,
      }))
      return { kind, capacity: job.order.capacity, age: 1, cargo, phase: motion?.phases[i] ?? 0, pulse: 0 }
    })
    for (const kind of kinds) {
      while (used[kind] < this.stock[kind]) {
        const item = take(kind)
        item.obj.position.copy(this.place(item))
        item.obj.scale.setScalar(shelfScaleFor(kind, this.level))
      }
      this.landed[kind] = this.counts[kind]
      if (this.landed[kind] === this.stock[kind]) this.display.light(kind, true)
    }
    this.renderer.shadowMap.needsUpdate = true
    // A restored position, including a truck already on its way, enters play directly.
    if (!motion && !state.picked && !state.cars.some(Boolean) && this.tracks[level] &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.intro = new IntroMotion(this.tracks[level], this.piles)
      this.animate(0)
      this.showIntro(0)
    } else this.tick(0)
  }

  get entering() {
    return !!this.intro
  }

  showIntro(time: number) {
    const intro = this.intro
    if (!intro) return
    const done = time >= introDuration
    this.view.frame(0)
    for (const [id, item] of this.goods) {
      const { obj, material, shadow } = item
      material.emissive.setHex(amber)
      material.emissiveIntensity = intro.place(time, id, obj.position, obj.quaternion)
      shadow.visible = obj.position.y < 6
      if (shadow.visible) groundShadow(item)
    }
    this.impacts.update(time, intro.rows, this.view.camera, this.goods.values())
    this.sorters.update(time, intro.rows, this.view.camera)
    const band = this.band.material
    band.color.setHex(0xe3dfd4).lerp(gold, T.MathUtils.smoothstep(time, 1.295, 1.355))
    band.emissiveIntensity = done ? 0 : 0.96 * Math.sin(Math.PI * T.MathUtils.smoothstep(time, 1.34, 1.48))
    this.renderer.shadowMap.needsUpdate = true
    if (done) this.intro = undefined
    this.paint()
  }

  dispatch(state: State) {
    state.cars.forEach((job, i) => {
      if (!job || this.loads[i]) return
      const otherPhases = this.loads.flatMap((load) => (load ? [load.phase] : []))
      const phase = enter(otherPhases, this.view.camera.right)
      this.loads[i] = {
        kind: job.order.kind,
        capacity: job.order.capacity,
        age: 0,
        cargo: [],
        phase,
        pulse: 0,
      }
    })
  }

  private pickup(pick: Pickup) {
    const { car, index, kind, finished, cleared } = pick
    const load = this.loads[car]!
    const item = this.goods.get(index)!
    this.piles.remove(index)
    this.goods.delete(index)
    item.shadow.visible = false
    item.material.emissiveIntensity = 0
    this.sound.take(load.cargo.length)
    load.cargo.push({ item, from: item.obj.position.clone(), turn: item.obj.quaternion.clone(), age: 0 })
    if (finished) {
      this.loads[car] = null
      const destinations = load.cargo.map((c) => this.place(c.item))
      this.streak = this.now - this.lastDelivery < chainWindow ? this.streak + 1 : 1
      this.lastDelivery = this.now
      this.shipments.push({ car, load, age: 0, destinations, streak: this.streak })
    }
    if (cleared) {
      this.rowPulse = 0.57
      const side = isSplit(this.level) ? index : undefined
      this.piles.advance(side)
      const moved = new Map<number, Item>()
      for (const [id, rest] of this.goods) moved.set(shiftedKey(id, side), rest)
      this.goods = moved
      if (!moved.size) this.divider.visible = false
      if (this.goods.size) this.sound.row()
    }
  }

  mark(kind?: Kind) {
    this.markKind = kind
  }

  private raycast(p: T.Vector2) {
    if (this.piles.shifting) return
    const ray = new T.Raycaster()
    ray.setFromCamera(p, this.view.camera)
    const models = Array.from(this.goods.values(), (item) => item.obj)
    let hit: T.Object3D | undefined = ray.intersectObjects(models, true)[0]?.object
    if (!hit) return
    while (hit.parent && hit.parent !== this.scene) hit = hit.parent
    for (const [index, item] of this.goods) {
      if (item.obj === hit) this.onTap?.(item.kind, index < COLS)
    }
  }

  get motion(): Motion {
    return {
      phases: this.loads.map((l) => l?.phase ?? null),
      shiftLeft: this.piles.shiftLeft,
      shiftIndex: this.piles.shiftIndex,
    }
  }

  get lane(): Lane {
    return {
      ...this.motion,
      halfWidth: this.view.camera.right,
      // Use the visible package centers, including each model's small random offset.
      targets: Array.from({ length: COLS }, (_, i) => this.goods.get(i)?.obj.position.x ?? null),
    }
  }

  // An incomplete order keeps travelling indefinitely without blocking input.
  get busy() {
    return (
      this.piles.shifting ||
      this.shipments.length > 0 ||
      this.loads.some((l) => l?.cargo.some((c) => c.age < loadTime))
    )
  }

  private carry(load: Load, car: number, dt: number, leaving = false) {
    const cart = this.carts[car]
    cart.visible = true
    const halfWidth = this.view.camera.right
    load.phase = advance(load.phase, dt, halfWidth)
    cart.position.copy(beltPosition(positionX(load.phase, halfWidth)))
    load.age += dt
    load.pulse = Math.max(0, load.pulse - dt)
    const missed = !!(this.missed & (1 << car))
    const waiting = !!(this.waiting & (1 << car))
    const marker = this.markers[car]
    marker.visible = !leaving && (missed || waiting)
    marker.material = this.badges[missed ? 1 : 0]
    marker.position.y = 1 + 0.07 * Math.sin(this.now * 6)
    const paint = this.bodies[car]
    paint.emissive.setHex(leaving ? amber : load.pulse ? green : missed ? blue : amber)
    paint.emissiveIntensity = leaving
      ? 0.51
      : load.pulse
        ? load.pulse
        : marker.visible
          ? 0.14 + 0.07 * Math.sin(this.now * 6)
          : 0
    const binScale = cargoScale(load.capacity)
    const { hop, tilt } = handling[load.kind]
    const columns = load.capacity <= 2 ? load.capacity : load.capacity === 4 ? 2 : 3
    const depth = load.capacity <= 3 ? 0 : 0.174 * cartScale
    cart.scale.setScalar(cartScale * Math.min(1, 0.24 + load.age * 5))
    load.cargo.forEach((c, i) => {
      const { item } = c
      if (c.age < loadTime && c.age + dt >= loadTime) this.sound.put(i)
      c.age += dt
      const t = Math.min(c.age / loadTime, 1)
      const to = cart.position.clone()
      to.x += ((i % columns) - (columns - 1) * 0.5) * (columns === 2 ? 0.51 : 0.403) * cartScale
      to.z += (Math.floor(i / columns) % 2 ? 1 : -1) * depth
      to.y += 0.74 * cartScale + this.size[load.kind].y * binScale * (i < 6 ? 0.5 : 1.5)
      item.material.emissive.setHex(green)
      item.material.emissiveIntensity = load.pulse * 0.48
      item.obj.position.lerpVectors(c.from, to, smooth(t))
      // A short, downward hop into the moving basket makes the contact
      // column readable and keeps the package out of the row above.
      item.obj.position.y += 4 * t * (1 - t) * hop
      item.obj.scale.setScalar(T.MathUtils.lerp(goodsScale(item.kind), binScale, t))
      item.obj.quaternion.slerpQuaternions(c.turn, upright, t)
      if (t < 1) item.obj.rotateZ(tilt * Math.sin(t * Math.PI * 2) * (1 - t))
    })
    const tag = this.tags[car]
    if (tag.dataset.kind !== load.kind) {
      tag.dataset.kind = load.kind
      tag.style.setProperty('--paint', colors[load.kind])
      tag.querySelector('img')!.src = photo(load.kind)
    }
    const text = leaving ? '满' : load.cargo.length + '/' + load.capacity
    const label = tag.querySelector('b')!
    if (label.textContent !== text) label.textContent = text
    const pt = cart.position.clone()
    pt.z += 1.11
    pt.y -= 0.16
    pt.project(this.view.camera)
    tag.style.left = (pt.x + 1) * 50 + '%'
    tag.style.top = (1 - pt.y) * 50 + '%'
  }

  private unload(batch: Shipment, dt: number) {
    const { load, car, destinations } = batch
    const before = batch.age - liftTime
    batch.age += dt
    const age = batch.age - liftTime
    if (age < 0) {
      this.carry(load, car, dt, true)
      return true
    }
    if (before < 0) {
      this.sound.complete(batch.streak)
      if (batch.streak > 1) {
        const p = load.cargo[0].item.obj.position
        this.flashes.push({ point: p.clone(), age: 0 })
      }
      for (const c of load.cargo) c.from.copy(c.item.obj.position)
    }
    const binScale = cargoScale(load.capacity)
    const { lift, swing } = handling[load.kind]
    load.cargo.forEach(({ item, from }, i) => {
      const dest = destinations[i]
      // Let stacked items lift first so the lower tray never passes through them.
      const delay = stagger * (load.cargo.length - 1 - i)
      const arrived = age >= flightTime + delay
      const t = arrived ? 1 : T.MathUtils.clamp((age - delay) / flightTime, 0, 1)
      item.material.emissive.setHex(amber)
      item.material.emissiveIntensity = batch.streak > 1 ? 0.19 * Math.sin(Math.PI * t) : 0
      item.obj.position.lerpVectors(from, dest, smooth(t))
      const arc = 4 * t * (1 - t)
      // The cart has already left. Start the whole load rising together,
      // then let each package peel off without hovering over the belt.
      const rise = 0.58 * (1 - Math.exp(-6 * age))
      item.obj.position.y += arc * lift + rise * (1 - t) ** 2
      // Rotate into the flight direction and return every label to the front.
      const side = T.MathUtils.clamp((from.x - dest.x) / 4, -1, 1)
      item.obj.rotation.set(0, arc * (0.5 - t) * swing, swing * side * arc * (1 - t))
      item.obj.scale.setScalar(
        T.MathUtils.lerp(binScale, shelfScaleFor(item.kind, this.level), t) + 0.28 * Math.sin(Math.PI * t),
      )
      if (arrived && before < flightTime + delay) {
        this.flashes.push({ point: dest, age: 0 })
        this.display.light(item.kind, ++this.landed[item.kind] === this.stock[item.kind])
      }
    })
    return age < flightTime + stagger * (load.cargo.length - 1)
  }

  private sparkle(dt: number) {
    let count = 0
    const matrix = new T.Matrix4()
    this.flashes = this.flashes.filter((f) => {
      const t = (f.age += dt) / 0.45
      if (t >= 1) return false
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        matrix.makeScale(1 - t, 1 - t, 1 - t)
        matrix.setPosition(
          f.point.x + t * Math.cos(a),
          f.point.y + 1.5 * t - t * t,
          f.point.z + t * Math.sin(a),
        )
        this.sparks.setMatrixAt(count++, matrix)
      }
      return true
    })
    this.sparks.count = count
    if (count) this.sparks.instanceMatrix.needsUpdate = true
  }

  private paint() {
    this.renderer.render(this.scene, this.view.camera)
  }

  tick(dt: number, picks: Pickup[] = []) {
    // Advance the scene exactly to each contact before lifting the package.
    // Render only the final frame, even when two trucks pass at the same time.
    let elapsed = 0
    for (const pick of picks) {
      this.animate(pick.time - elapsed)
      this.pickup(pick)
      elapsed = pick.time
    }
    this.animate(dt - elapsed)
    this.paint()
  }

  private animate(dt: number) {
    const opening = this.opening
    if (opening >= 0) this.opening += dt
    this.display.tick(dt, this.opening)
    if (opening < 0) this.market.tick(dt, this.goods.size)
    if (opening >= 0 && opening <= 1.35) {
      const focus = T.MathUtils.smoothstep(this.opening, 0, 1.35)
      this.view.frame(focus)
      this.market.position.z = this.belt.group.position.z = -38 * focus
      this.market.visible = this.belt.group.visible = focus < 1
      for (const [item, i] of this.seats)
        this.display.position(
          item.kind,
          i,
          this.size[item.kind].y * shelfScaleFor(item.kind, this.level),
          item.obj.position,
        )
      this.renderer.shadowMap.needsUpdate = true
    }
    if (this.loads.some(Boolean) || this.busy) this.renderer.shadowMap.needsUpdate = true
    this.now += dt
    this.belt.update(this.now)
    this.piles.tick(dt, (id, t, q, scale) => {
      const item = this.goods.get(id)!
      item.obj.position.copy(t)
      item.obj.quaternion.copy(q)
      item.obj.scale.setScalar(scale)
      groundShadow(item)
    })
    this.band.visible = !!this.goods.size
    this.rowPulse = Math.max(0, this.rowPulse - dt)
    this.band.material.emissive.setHex(0xffdb64)
    this.band.material.emissiveIntensity = this.rowPulse * 1.15
    for (const [i, item] of this.goods) {
      if (i >= COLS) continue
      const missed = this.loads.some((l, c) => l?.kind === item.kind && this.missed & (1 << c))
      const resumed = this.loads.some((l) => l?.kind === item.kind && l.pulse)
      const tagged = this.markKind === item.kind
      item.material.emissive.setHex(tagged ? amber : resumed ? green : missed ? blue : amber)
      item.material.emissiveIntensity = tagged
        ? 0.39 + 0.17 * Math.sin(this.now * 8)
        : resumed
          ? 0.34
          : missed
            ? 0.25 + 0.11 * Math.sin(this.now * 11)
            : this.rowPulse * 0.34
    }
    this.carts.forEach((cart) => {
      cart.visible = false
    })
    this.shipments = this.shipments.filter((batch) => this.unload(batch, dt))
    this.loads.forEach((load, i) => {
      if (!load) return
      // A new ticket can reuse a slot while the last full basket takes off.
      // Keep its place on the belt in sync even during this brief handover.
      if (this.carts[i].visible) load.phase = advance(load.phase, dt, this.view.camera.right)
      else this.carry(load, i, dt)
    })
    this.carts.forEach((cart, i) => {
      if (this.tags[i].hidden === cart.visible) this.tags[i].hidden = !cart.visible
    })
    this.sparkle(dt)
  }
}
