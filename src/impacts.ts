import * as T from 'three'
import { rowPitch } from './constants.ts'
import { fallEnd } from './intro.ts'
import { COLS, levelNames, levelRows, ROWS } from './rules.ts'

const bursts = [
  { hit: 0.167, shake: 0.09, x: -0.75, z: -0.8, radius: 3.72, count: 13 },
  { hit: 0.275, shake: 0.27, x: 0, z: -1.25, radius: 6.05, count: 28 },
  { hit: 0.368, shake: 0.134, x: 0.2, z: -1.4, radius: 5.15, count: 18 },
]
const up = new T.Vector3(0, 1, 0)
const cream = new T.Color(0xfffbeb)
const gold = new T.Color(0xffc325)

// One instance buffer for falling streaks and the three sprays of dust.
export class Impacts {
  readonly group = new T.Group()
  private ring = new T.Mesh(
    new T.RingGeometry(0.947, 1, 64),
    new T.MeshBasicMaterial({ color: cream, transparent: true, depthWrite: false }),
  )
  private flecks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.82, depthWrite: false }),
    COLS * Math.max(...levelNames.map((_, i) => levelRows(i))) + bursts.reduce((n, b) => n + b.count, 0),
  )
  private point = new T.Object3D()
  private axis = new T.Vector3()

  constructor() {
    this.ring.rotation.x = -Math.PI / 2
    this.flecks.frustumCulled = false
    this.flecks.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.group.add(this.ring, this.flecks)
    this.group.visible = false
  }

  private draw(color: T.Color) {
    const i = this.flecks.count++
    this.point.updateMatrix()
    this.flecks.setMatrixAt(i, this.point.matrix)
    this.flecks.setColorAt(i, color)
  }

  update(time: number, rows: number, camera: T.OrthographicCamera, items: Iterable<{ obj: T.Group }>) {
    this.group.visible = time < fallEnd
    if (!this.group.visible) return
    const { point, flecks, ring } = this
    ring.visible = false
    flecks.count = 0
    let index = 0
    for (const { obj } of items) {
      const { x, y, z } = obj.position
      if (++index % 3 === 0 || y < 2.3 || y > 21 || time > 0.385) continue
      const size = 0.64 + (index % 7) * 0.19
      point.position.set(x + Math.sin(index) * 0.4, y + 0.93 + size * 1.4, z)
      point.quaternion.copy(camera.quaternion)
      point.scale.set(0.032, size, 0.02)
      this.draw(cream)
    }
    const center = ((rows - ROWS) * rowPitch) / 2
    for (const { hit, shake, x, z, radius, count } of bursts) {
      const dt = time - hit
      if (dt < 0) continue
      const strength = shake * Math.exp(-dt * 21) * (1 - T.MathUtils.smoothstep(time, 0.42, fallEnd))
      camera.translateX(Math.sin(dt * 125) * strength * 0.5)
      camera.translateY(Math.sin(dt * 105) * strength * 1.4)
      if (dt < 0.1) {
        ring.visible = true
        ring.position.set(x, 0.052, z - center)
        ring.scale.setScalar(radius * (1.16 - 0.86 * (1 - dt * 10) ** 3))
        ring.material.opacity = 1 - dt * 10
      }
      for (let i = 0; i < count; i++) {
        const age = (dt - (i % 4) * 0.005) / (0.075 + (i % 5) * 0.018)
        if (age <= 0 || age >= 1) continue
        const a = (2 * Math.PI * i) / count
        const dx = Math.cos(a),
          dz = Math.sin(a)
        const r = radius * (0.54 + Math.sin(i * 7) * 0.2) + 2.1 * age
        const h = 1.6 + (i % 6) * 0.65
        point.position.set(x + r * dx, 0.7 + h * age * (1 - 0.77 * age), z - center + r * dz)
        point.quaternion.setFromUnitVectors(
          up,
          this.axis.set(2.1 * dx, h * (1 - 1.54 * age), 2.1 * dz).normalize(),
        )
        point.scale.set(0.09, 0.4, 0.09).multiplyScalar(1 - age)
        this.draw(i % 3 === 2 ? gold : cream)
      }
    }
    flecks.instanceMatrix.needsUpdate = true
    if (flecks.instanceColor) flecks.instanceColor.needsUpdate = true
  }
}
