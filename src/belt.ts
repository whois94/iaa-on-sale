import * as THREE from 'three'
import { Model, paintedTexture } from './market.ts'

export const BELT_SPEED = 3.5
const centerZ = 6.76
const surface = 0.42
const width = 22
const repeatWidth = 3.8

/** Wheel contact point. The controller handles offscreen entry and exit. */
export function beltPosition(x: number): THREE.Vector3 {
  return new THREE.Vector3(x, surface, centerZ)
}

function slatTexture() {
  const map = paintedTexture(640, 320, (ctx) => {
    ctx.fillStyle = '#162937'
    ctx.fillRect(0, 0, 640, 320)
    for (let i = 0; i < 5; i++) {
      const x = i * 128
      ctx.fillStyle = '#849daa'
      ctx.beginPath()
      ctx.roundRect(x + 5, 4, 118, 312, 13)
      ctx.fill()
      ctx.fillStyle = '#455e73'
      ctx.beginPath()
      ctx.roundRect(x + 11, 11, 112, 305, 11)
      ctx.fill()
      for (const y of [30, 290]) {
        ctx.fillStyle = '#a3bac2'
        ctx.beginPath()
        ctx.arc(x + 65, y, 8, 0, 2 * Math.PI)
        ctx.fill()
      }
    }
    // A pair of arrows marks the direction of travel every five slats.
    ctx.lineWidth = 36
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const x of [166, 294]) {
      for (const drop of [9, 0]) {
        ctx.strokeStyle = drop ? '#21354a' : '#ffda61'
        ctx.beginPath()
        ctx.moveTo(x, 87 + drop)
        ctx.lineTo(x + 51, 160 + drop)
        ctx.lineTo(x, 233 + drop)
        ctx.stroke()
      }
    }
  })
  map.wrapS = THREE.RepeatWrapping
  map.repeat.x = width / repeatWidth
  return map
}

export function makeBelt(): { group: THREE.Group; update: (seconds: number) => void } {
  const group = new THREE.Group()
  group.name = 'Stocking conveyor'
  const map = slatTexture()
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 2.36),
    new THREE.MeshStandardMaterial({ map, roughness: 0.78 }),
  )
  track.rotation.x = -Math.PI / 2
  track.position.set(0, surface, centerZ)
  track.receiveShadow = true
  group.add(track)

  const m = new Model()
  m.box('#15334a', 0, 0.18, 6.75, width, 0.35, 2.82, 0.07)
  for (const side of [-1, 1]) {
    const z = 6.75 + side * 1.31
    m.box('#30687b', 0, 0.28, z, width, 0.35, 0.28, 0.065)
    m.box('#ffab24', 0, 0.448, z, width, 0.089, 0.19, 0.043)
    m.box('#fff4bb', 0, 0.493, z - side * 0.041, width, 0.022, 0.063, 0.01)
  }
  for (let i = -9; i <= 9; i++) {
    m.box('#0c2036', i * 1.14, 0.2, 8.177, 0.82, 0.2, 0.035, 0.016)
    m.box(i % 2 ? '#83ffdd' : '#ffcd47', i * 1.14, 0.199, 8.188, 0.62, 0.109, 0.024, 0.011)
  }
  m.finish(group)
  return {
    group,
    update(seconds) {
      map.offset.x = -(((seconds * BELT_SPEED) / repeatWidth) % 1)
    },
  }
}
