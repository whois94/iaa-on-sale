import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, Vector3 } from 'three'
import { View } from '../src/camera.ts'
import { rowPitch } from '../src/constants.ts'
import { rowTime, sweepZ } from '../src/intro.ts'
import { levelRows } from '../src/rules.ts'
import { Sorters } from '../src/sorters.ts'

test('both robots stay in frame on narrow screens without moving the comb off its columns', () => {
  const view = new View({ addEventListener() {} }, () => {})
  const { camera } = view
  const sorters = new Sorters()
  const [right, rightArm, left, leftArm] = sorters.group.children
  for (const level of [0, 2]) {
    const rows = levelRows(level)
    view.resize(390, 844)
    view.reset(level)
    for (let frame = 0; frame <= 27; frame++) {
      sorters.update(0.9 + frame / 60, rows, camera)
      for (const [bot, arm] of [
        [right, rightArm],
        [left, leftArm],
      ]) {
        const bounds = new Box3().setFromObject(bot)
        assert.ok(bounds.min.x >= camera.left && bounds.max.x <= camera.right)
        const hand = bot.localToWorld(new Vector3(-0.856, 0.55, 0.25)).project(camera)
        const tooth = arm.localToWorld(new Vector3(-0.27, 0, 0)).project(camera)
        assert.ok(Math.abs(hand.x - tooth.x) < 0.01 && Math.abs(hand.y - tooth.y) < 0.015)
      }
    }
    view.resize(640, 360)
    sorters.update(1, rows, camera)
    assert.equal(right.scale.x, 1.185)
  }
})

test('sorters enter from off-screen, stay joined under camera changes and clear the board on replay', () => {
  const view = new View({ addEventListener() {} }, () => {})
  const { camera } = view
  const sorters = new Sorters()
  const { group } = sorters
  assert.equal(group.visible, false)
  for (const [level, width, height] of [
    [0, 390, 520],
    [2, 390, 430],
    [2, 640, 360],
  ]) {
    const rows = levelRows(level)
    view.resize(width, height)
    view.reset(level)
    sorters.update(0.74, rows, camera)
    assert.equal(group.visible, false)
    sorters.update(0.75, rows, camera)
    for (const part of group.children.filter((part) => part.visible)) {
      const box = new Box3().setFromObject(part)
      assert.ok(box.max.x < camera.left || box.min.x > camera.right)
    }
    const t = rowTime(1, rows)
    sorters.update(t, rows, camera)
    assert.ok(group.visible)
    const [right, rightArm, left, leftArm] = group.children
    for (const [bot, arm] of [
      [right, rightArm],
      [left, leftArm],
    ]) {
      assert.ok(bot.visible && arm.visible)
      const hand = bot.localToWorld(new Vector3(-0.856, 0.55, 0.25)).project(camera)
      const grip = arm.position.clone().project(camera)
      assert.ok(Math.abs(hand.y - grip.y) < 0.015)
      assert.ok(Math.abs(bot.position.z + 0.292 - sweepZ(t, rows)) < 1e-6)
    }
    assert.ok(new Box3().setFromObject(rightArm).min.x < 0.02)
    assert.ok(new Box3().setFromObject(leftArm).max.x > -0.02)
    sorters.update(1.5, rows, camera)
    assert.equal(group.visible, false)
  }
})

test('sparkles follow the first and last rows when reusing the same sorters across layouts', () => {
  const sorters = new Sorters()
  const view = new View({ addEventListener() {} }, () => {})
  const stars = sorters.group.children.find((child) => child.isInstancedMesh)
  for (const level of [2, 0]) {
    view.reset(level)
    const rows = levelRows(level)
    for (const r of [0, rows - 1]) {
      sorters.update(rowTime(r, rows) + 0.03, rows, view.camera)
      assert.ok(stars.visible && stars.count > 0)
      const z = 4.36 - (rows - r - 1) * rowPitch
      const pose = new Matrix4()
      stars.getMatrixAt(stars.count - 1, pose)
      assert.ok(Math.abs(pose.elements[14] - z) < 0.23)
    }
    sorters.update(0.84, rows, view.camera)
    assert.equal(stars.visible, false)
  }
})
