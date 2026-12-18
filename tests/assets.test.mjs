import test from 'node:test'
import { alternateLinks, challenges, routes } from './routes.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Quaternion, Vector3 } from 'three'
import { IntroMotion, introDuration, rowTime, splitTracks } from '../src/intro.ts'
import { kinds, rowPitch } from '../src/constants.ts'
import { shelfPosition, shelfScaleFor } from '../src/market.ts'
import { goodsScale, key, Piles, rowDuration } from '../src/piles.ts'
import { restYaws } from '../src/rest-yaws.ts'
import { collectPasses } from '../src/conveyor.ts'
import { advance, enter, positionX } from '../src/track.ts'
import {
  COLS,
  ROWS,
  isSplit,
  layoutSeed,
  levelNames,
  levelRows,
  levelStock,
  start,
  dispatch,
  dispatchGroup,
  hasTarget,
  hint,
  sameHalf,
  status,
} from '../src/rules.ts'

const read = (name) => readFileSync(new URL('../public/goods/' + name, import.meta.url))

function checkPng(bytes, hud = false) {
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR')
  assert.equal(bytes.toString('ascii', bytes.length - 8, bytes.length - 4), 'IEND')
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20)
  assert.ok(width >= 128 && height >= 128)
  if (hud) {
    assert.equal(width, height, 'square HUD thumbnail')
    assert.equal(bytes[25], 6, 'RGBA thumbnail with an alpha channel')
  }
}

// Read the actual binary asset in Node without requiring a browser image decoder.
function readPackage(kind) {
  const glb = read(kind + '.glb')
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  assert.equal(glb.toString('ascii', 16, 20), 'JSON')
  const end = 20 + glb.readUInt32LE(12)
  const doc = JSON.parse(glb.toString('utf8', 20, end))
  assert.equal(glb.readUInt32LE(end), glb.length - end - 8)
  assert.equal(glb.readUInt32LE(end + 4), 0x004e4942, 'missing BIN chunk')
  assert.ok(
    [...doc.buffers, ...doc.images].every((resource) => !resource.uri),
    'fully embedded GLB',
  )

  // Only one material per package receives the interactive highlight in Store.
  assert.equal(doc.meshes.length, 1)
  assert.equal(doc.meshes[0].primitives.length, 1)
  const [part] = doc.meshes[0].primitives
  const tex = doc.materials[part.material].pbrMetallicRoughness.baseColorTexture.index
  const image = doc.images[doc.textures[tex].source]
  assert.equal(image.mimeType, 'image/png')
  const view = doc.bufferViews[image.bufferView]
  const offset = end + 8 + (view.byteOffset ?? 0)
  assert.equal(view.buffer, 0)
  assert.ok(offset + view.byteLength <= glb.length)
  checkPng(glb.subarray(offset, offset + view.byteLength))

  const pos = doc.accessors[part.attributes.POSITION]
  assert.equal(pos.type, 'VEC3')
  assert.equal(doc.accessors[part.attributes.TEXCOORD_0].count, pos.count)
  const vertices = doc.bufferViews[pos.bufferView]
  assert.equal(pos.componentType, 5126, 'float32 vertices')
  assert.equal(vertices.byteStride ?? 12, 12)
  const start = glb.byteOffset + end + 8 + (vertices.byteOffset ?? 0) + (pos.byteOffset ?? 0)
  return {
    bounds: new Box3(new Vector3(...pos.min), new Vector3(...pos.max)),
    vertices: new Float32Array(glb.buffer, start, pos.count * 3),
  }
}

const packages = Object.fromEntries(kinds.map((k) => [k, readPackage(k)]))
const sizes = Object.fromEntries(kinds.map((k) => [k, packages[k].bounds.getSize(new Vector3())]))
const vertices = Object.fromEntries(kinds.map((k) => [k, packages[k].vertices]))
const displayPiles = (floor, level, left = 0) => new Piles(floor, sizes, level, left, vertices)

test('every baked heading matches the original 72-step simulation at full precision', async () => {
  const { default: R } = await import('@dimforge/rapier3d-compat')
  const { settleLayout } = await import('../tools/bake-poses.mjs')
  await R.init()
  for (const level of levelNames.keys())
    assert.deepEqual(restYaws[layoutSeed(level)], settleLayout(level), levelNames[level])
})

test('the intro holds the scattered stock for 250 ms and hands off each exact playable pose', () => {
  const bytes = readFileSync(new URL('../public/intro/fall.bin', import.meta.url))
  const tracks = splitTracks(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  assert.throws(() => splitTracks(new ArrayBuffer(12)), /layouts/)
  assert.equal(introDuration, 1.5)
  for (const level of levelNames.keys()) {
    const { floor } = start(level)
    const piles = displayPiles(floor, level)
    const intro = new IntroMotion(tracks[level], piles)
    assert.equal(intro.rows, floor.length)
    const p = new Vector3()
    const q = new Quaternion()
    let scattered = 0
    for (let id = 0; id < floor.length * COLS; id++) {
      const target = piles.pose(id)
      intro.place(0, id, p, q)
      assert.ok(p.y > 20)
      for (let frame = 1; frame <= 90; frame++) {
        intro.place(frame / 60, id, p, q)
        assert.ok(Number.isFinite(p.length()) && Math.abs(q.length() - 1) < 0.00001)
      }
      assert.deepEqual(p, target.position)
      assert.deepEqual(q, target.rotation)
      intro.place(0.5, id, p, q)
      const held = [p.clone(), q.clone()]
      assert.ok(p.y > 0 && p.y < 2.5, 'no late arrivals above the pile')
      if (p.distanceTo(target.position) > 1) scattered++
      for (const t of [0.62, 0.749, 0.75]) {
        assert.equal(intro.place(t, id, p, q), 0)
        assert.deepEqual([p, q], held)
      }
      const row = floor.length - 1 - Math.floor(id / COLS)
      intro.place(rowTime(row, intro.rows) + 0.11, id, p, q)
      assert.deepEqual(p, target.position)
      assert.deepEqual(q, target.rotation)
      // Skipping after any partial animation uses the same exact handoff.
      intro.place(0.31, id, p, q)
      assert.equal(intro.place(introDuration, id, p, q), 0)
      assert.deepEqual(p, target.position)
      assert.deepEqual(q, target.rotation)
      assert.deepEqual(piles.pose(id), target)
    }
    assert.ok(scattered > floor.length * COLS / 2)
    piles.free()
  }
})

for (const kind of kinds) {
  test(kind + ' has a HUD icon and a centered textured model in collider size range', () => {
    checkPng(read(kind + '.png'), true)
    const box = packages[kind].bounds
    assert.ok(box.getCenter(new Vector3()).length() < 1e-5, 'centered on origin')
    const size = box.getSize(new Vector3())
    const expected = new Box3(new Vector3(0.53, 0.76, 0.43), new Vector3(0.67, 1.02, 0.6))
    assert.ok(expected.expandByScalar(1e-5).containsPoint(size), 'dimensions: ' + size.toArray())
  })
}

test('all stocked packages fit their shelves simultaneously without overlapping', () => {
  for (const level of levelNames.keys()) {
    const stock = levelStock(level)
    const placed = []
    for (const kind of kinds) {
      // Same display scale as the final pose in Store.reset.
      const size = sizes[kind].clone().multiplyScalar(shelfScaleFor(kind, level))
      for (let i = 0; i < stock[kind]; i++) {
        const center = shelfPosition(kind, i, level)
        center.y += size.y / 2
        const box = new Box3().setFromCenterAndSize(center, size)
        const name = kind + '[' + i + ']'
        for (const other of placed) {
          assert.ok(!box.intersectsBox(other.box), name + ' overlaps ' + other.name)
        }
        placed.push({ name, box })
      }
    }
    assert.equal(placed.length, levelRows(level) * COLS)
  }
})

// Include the seams and bottle shoulders from the actual GLB. A resting
// package needs support around its center, not just one corner at y = 0.
function checkPackage(level, kind, row, col, { position, rotation, scale }, neighbors) {
  const x = (col - 3.5) * 1.54
  const z = 4.36 - row * rowPitch
  const name = kind + '[' + row + ',' + col + ']'
  assert.ok(Math.abs(rotation.length() - 1) < 0.0001)
  assert.equal(scale, goodsScale(kind), name + ' changed size')
  const points = vertices[kind]
  const b = new Box3()
  const v = new Vector3()
  const support = []
  for (let j = 0; j < points.length; j += 3) {
    v.fromArray(points, j).multiplyScalar(scale).applyQuaternion(rotation)
    if (v.y + position.y < 1e-5) support.push(Math.atan2(v.z, v.x))
    b.expandByPoint(v.add(position))
  }
  assert.ok(Math.abs(b.min.y) < 1e-5, name + ' off the ground')
  if (Number.isInteger(row)) {
    // No open half-plane may contain every point of contact with the floor.
    support.sort((a, b) => a - b)
    support.push(support[0] + Math.PI * 2)
    for (let i = 1; i < support.length; i++)
      assert.ok(support[i] - support[i - 1] < Math.PI, name + ' balanced on an edge')
  }
  const up = v.set(0, 1, 0).applyQuaternion(rotation).y
  if (row <= 1) assert.ok(up > 0.99999, name + ' tilted in the preview row')
  if (up > 0.99999) {
    assert.ok(b.min.x > x - 0.77 && b.max.x < x + 0.77, name + ' standing outside column')
    assert.ok(b.min.z > z - 0.705 && b.max.z < z + 0.705, name + ' standing outside row')
  }
  // A full-size bottle may extend into the gap between two tiles. Check
  // clearance against the neighboring meshes throughout its entire sweep.
  assert.ok(
    b.min.x > -6.22 &&
      b.max.x < 6.22 &&
      b.min.z > -7.68 - (levelRows(level) - ROWS) * rowPitch &&
      b.max.z < 5.1,
    name + ' outside aisle',
  )
  for (const other of neighbors) assert.ok(!b.intersectsBox(other), name + ' intersects another product')
  neighbors.push(b)
  return up
}

test('resting goods stand on their bases or lie fully supported in the rear rows', () => {
  for (const level of levelNames.keys()) {
    const { floor } = start(level)
    const piles = displayPiles(floor, level)
    const neighbors = []
    let flat = 0
    try {
      floor.forEach((row, r) =>
        row.forEach((kind, i) => {
          const up = checkPackage(level, kind, r, i, piles.pose(key(r, i)), neighbors)
          if (up > 0.99999) return
          assert.ok(r >= 3 && ['cola', 'tea', 'chips'].includes(kind))
          assert.ok(Math.abs(up) < 0.16, 'a package was left leaning without support')
          flat++
        }),
      )
      assert.ok(flat >= 3, 'missing variation in the rear rows')
    } finally {
      piles.free()
    }
  }
})

test('each slide rights the moving stock while keeping its ground contact, column and pickup point', () => {
  for (const level of levelNames.keys()) {
    const { floor } = start(level)
    const piles = displayPiles(floor, level)
    try {
      for (let rows = levelRows(level); rows > 0; rows--) {
        const count = (rows - 1) * COLS
        const before = Array.from({ length: count }, (_, id) => piles.pose(id + COLS))
        for (let i = 0; i < COLS - 1; i++) piles.remove(key(0, i))
        assert.throws(() => piles.advance(), /nonempty/)
        assert.equal(piles.shifting, false)
        piles.remove(key(0, COLS - 1))
        piles.advance()
        floor.shift()
        assert.equal(piles.shifting, count > 0)
        before.forEach((pose, id) => assert.deepEqual(piles.pose(id), pose))
        const frames = 24
        for (let frame = 1; frame <= frames; frame++) {
          const t = frame / frames
          const distance = t * t * (3 - 2 * t)
          const seen = new Set()
          const neighbors = []
          piles.tick(rowDuration / frames, (id, position, rotation, scale) => {
            assert.ok(id >= 0 && id < count && !seen.has(id))
            seen.add(id)
            const row = Math.floor(id / COLS),
              col = id % COLS
            const pose = { position, rotation, scale }
            assert.equal(position.x, before[id].position.x)
            checkPackage(level, floor[row][col], row + 1 - distance, col, pose, neighbors)
            if (row === 0) {
              // The ready row only translates, never changes its timing or pose.
              assert.ok(Math.abs(position.z - before[id].position.z - 1.41 * distance) < 1e-6)
              assert.equal(position.y, before[id].position.y)
              assert.deepEqual(rotation, before[id].rotation)
            }
          })
          assert.equal(seen.size, count)
        }
        assert.equal(piles.shifting, false)
        piles.tick(1, () => assert.fail('a settled or empty board should be idle'))
      }
    } finally {
      piles.free()
    }
  }
})

test('rebuilding a partially picked snapshot preserves the positions and rotations after a shift', () => {
  const { floor } = start(1)
  const piles = displayPiles(floor, 1)
  for (let i = 0; i < COLS; i++) piles.remove(i)
  piles.advance()
  piles.tick(1, () => {})
  floor.shift()
  floor[0][4] = null
  piles.remove(4)
  const restored = displayPiles(floor, 1)
  try {
    floor.flat().forEach((kind, id) => {
      if (!kind) return
      const original = piles.pose(id)
      const rebuilt = restored.pose(id)
      assert.ok(rebuilt.position.distanceTo(original.position) < 1e-5)
      assert.deepEqual(rebuilt.rotation, original.rotation)
      assert.equal(rebuilt.scale, original.scale)
    })
  } finally {
    restored.free()
    piles.free()
  }
})

test('restoring independently shifted halves preserves original cell headings during a slide', () => {
  const level = levelNames.findIndex((_, i) => isSplit(i))
  const { floor } = start(level)
  const piles = displayPiles(floor, level)
  try {
    for (const side of [0, 0, 4, 0, 4]) {
      for (let col = side; col < side + COLS / 2; col++) {
        piles.remove(col)
        for (let r = 0; r < floor.length; r++) floor[r][col] = floor[r + 1]?.[col] ?? null
      }
      if (floor.at(-1).every(item => !item)) floor.pop()
      piles.advance(side)
      piles.tick(0.125, () => {})
      const restored = new Piles(floor, sizes, level, piles.shiftLeft, vertices, piles.shiftIndex)
      try {
        assert.equal(restored.shiftIndex, side)
        assert.equal(restored.shiftLeft, piles.shiftLeft)
        for (const dt of [0, piles.shiftLeft]) {
          for (const p of [piles, restored]) p.tick(dt, () => {})
          floor.flat().forEach((kind, id) => {
            if (kind) assert.deepEqual(restored.pose(id), piles.pose(id))
          })
        }
      } finally {
        restored.free()
      }
    }
  } finally {
    piles.free()
  }
})

test('restoring during a row shift preserves the remaining time and the 3D positions', () => {
  for (const level of [0, 2]) {
    const { floor } = start(level)
    const piles = displayPiles(floor, level)
    const cleared = levelRows(level) - ROWS + 1
    for (let r = 0; r < cleared; r++) {
      for (let i = 0; i < COLS; i++) piles.remove(i)
      piles.advance()
      floor.shift()
      piles.tick(r === cleared - 1 ? 0.135 : rowDuration, () => {})
    }
    const saved = displayPiles(floor, level, piles.shiftLeft)
    assert.equal(saved.shiftLeft, piles.shiftLeft)
    for (let i = 0; i < floor.length * COLS; i++) {
      const a = saved.pose(i),
        b = piles.pose(i)
      assert.ok(a.position.distanceTo(b.position) < 1e-5)
      assert.ok(a.rotation.angleTo(b.rotation) < 1e-6)
      assert.ok(Math.abs(a.scale - b.scale) < 1e-6)
    }
    piles.free()
    saved.free()
  }
})

// Replay real contact times. A null interval waits for the current cascade
// to finish. A null route asks the game's own hint system at each dispatch.
function replay(level, route, dt, halfWidth, interval, patient = interval === null) {
  const state = start(level)
  const orders = state.queues.flat().length
  const label = `level ${level + 1} / ${route ?? 'hints'} / ${dt} / ${halfWidth} / ${interval} / ${patient}`
  const piles = displayPiles(state.floor, level)
  const targets = () =>
    Array.from({ length: COLS }, (_, i) => (state.floor[0]?.[i] ? piles.pose(i).position.x : null))
  const lane = { halfWidth, phases: [null, null, null], shiftLeft: 0, targets: targets() }
  const rows = state.split ? [0, 0] : [0]
  const loadedFrom = state.cars.map(() => [])
  let stationary = []
  function tick(seconds) {
    piles.tick(seconds, () => {})
    for (const [id, pose] of stationary) {
      assert.deepEqual(piles.pose(id), pose, 'the opposite half must stay still')
    }
    if (!piles.shifting) stationary = []
  }
  let sent = 0,
    clicks = 0,
    crossedRows = false,
    cooldown = 0

  try {
    for (let t = 0; t < 400 && state.floor.length; t += dt) {
      const ready = !patient || (!hasTarget(state) && !piles.shifting)
      if (ready) cooldown -= dt
      if (sent < orders && state.cars.includes(null) && ready && cooldown <= 0) {
        const column = route ? Number(route[clicks]) - 1 : hint(state)?.column
        const group = column === undefined ? [] : dispatchGroup(state, column)
        if (group.length) {
          assert.ok(dispatch(state, column), label)
          sent += group.length
          clicks++
          // Store.dispatch starts both trucks of a pair in slot order.
          state.cars.forEach((job, car) => {
            if (!job || lane.phases[car] !== null) return
            loadedFrom[car] = []
            lane.phases[car] = enter(lane.phases.filter((p) => p !== null), halfWidth)
          })
          cooldown = interval ?? 0
        } else {
          // A linked order may need a second free slot. Waiting is only
          // productive when another pickup can still happen.
          assert.ok(hasTarget(state), label + ' blocked after ' + clicks + ' clicks')
          if (route) assert.ok(state.queues[column]?.[0]?.link, label)
        }
      }

      let elapsed = 0
      for (const event of collectPasses(state, lane, dt)) {
        tick(event.time - elapsed)
        elapsed = event.time
        assert.equal(piles.shifting, false)
        const x = positionX(advance(lane.phases[event.car], event.time, halfWidth), halfWidth)
        assert.ok(Math.abs(x - piles.pose(event.index).position.x) < 1e-8)
        const side = state.split && event.index >= COLS / 2 ? 1 : 0
        const previous = loadedFrom[event.car][side]
        if (previous !== undefined && previous !== rows[side]) crossedRows = true
        loadedFrom[event.car][side] = rows[side]
        piles.remove(event.index)
        lane.targets[event.index] = null
        if (event.cleared) {
          if (state.split) {
            // collectPasses already advanced the logical floor. The untouched
            // half still has its original keys, even if the back row shrank.
            stationary = state.floor.flat().flatMap((item, id) =>
              item && !sameHalf(id, event.index) ? [[id, piles.pose(id)]] : [],
            )
            piles.advance(event.index)
          } else piles.advance()
          lane.targets = targets()
          rows[side]++
        }
      }
      tick(dt - elapsed)
      lane.shiftLeft = piles.shiftLeft
      lane.phases = lane.phases.map((p, i) => (state.cars[i] ? advance(p, dt, halfWidth) : null))
      assert.notEqual(status(state), 'stuck', label)
    }
    assert.equal(sent, orders, label)
    if (route) assert.equal(clicks, route.length, label)
    for (const count of rows) assert.equal(count, levelRows(level), label)
    assert.ok(crossedRows, label + ' should fill a truck across rows')
    assert.equal(state.picked, levelRows(level) * COLS)
    assert.equal(status(state), 'won')
  } finally {
    piles.free()
  }
}

test('the first level and both second-level openings work at real package centers', () => {
  for (const level of [0, 1]) {
    for (const route of routes[level]) {
      replay(level, route, 1 / 60, 7.04, null)
      replay(level, route, 0.15, 7.6, null)
    }
  }
})

test('every four-queue solution works with patient and rapid dispatches at real pickup points', () => {
  for (const [level, solutions] of challenges) {
    for (const route of solutions) {
      for (const halfWidth of [7.04, 9.6]) {
        replay(level, route, 1 / 60, halfWidth, null)
        replay(level, route, 0.15, halfWidth, 0.1)
      }
      if (process.env.CHALLENGE_SWEEP === '1') {
        for (const halfWidth of [7.04, 7.6, 8.5, 9.6])
          for (const dt of [1 / 60, 0.05, 0.15])
            for (const pause of [0, 0.1, 0.25, 0.5, 1, 2, 3, 4])
              for (const patient of [false, true]) replay(level, route, dt, halfWidth, pause, patient)
      }
    }
  }
})

test('tapping the other end of each linked pair launches the same trucks', () => {
  for (const halfWidth of [7.04, 9.6]) {
    replay(4, alternateLinks, 1 / 60, halfWidth, null)
    replay(4, alternateLinks, 0.15, halfWidth, 0.1)
  }
})

test('hinted dispatches survive partial rows and pose changes in all levels', () => {
  for (const level of levelNames.keys()) {
    replay(level, null, 1 / 60, 7.04, null)
    replay(level, null, 0.15, 7.6, 0.25)
  }
})
