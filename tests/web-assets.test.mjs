import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { kinds } from '../src/constants.ts'
import { splitTracks } from '../src/intro.ts'
import { unpackGoods, unpackTracks } from '../src/web-assets.ts'
import { webAssets } from '../tools/web-assets.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url))
const packs = Object.fromEntries(webAssets().map(({ name, data }) => [name, data]))
const buffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

test('the compressed intro round trips every signed position and quaternion sample', () => {
  const original = read('public/intro/fall.bin')
  const restored = unpackTracks(buffer(packs.fall))
  assert.deepEqual(Buffer.from(restored), original)
  assert.equal(splitTracks(restored).length, 5)
  assert.ok(gzipSync(packs.fall).length < gzipSync(original).length)
  assert.throws(() => unpackTracks(restored.slice(0, -1)), /Invalid intro/)
})

function parseModel(bytes) {
  const end = 20 + bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, end))
  const view = doc.bufferViews[doc.images[0].bufferView]
  const offset = end + 8 + (view.byteOffset ?? 0)
  return { doc, geometry: bytes.subarray(end + 8, offset), image: bytes.subarray(offset, offset + view.byteLength) }
}
function checkWebP(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length)
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
  assert.ok(bytes.includes(Buffer.from('VP8L')))
}

test('runtime packs preserve all six meshes, materials, samplers and their correct photos', () => {
  const models = unpackGoods(buffer(packs.models))
  const photos = unpackGoods(buffer(packs.photos))
  for (const [index, kind] of kinds.entries()) {
    const photo = Buffer.from(photos[index])
    assert.deepEqual(photo, read('optimized/goods/' + kind + '.webp'))
    checkWebP(photo)
    const original = parseModel(read('public/goods/' + kind + '.glb'))
    const model = parseModel(Buffer.from(models[index]))
    assert.deepEqual(model.geometry, original.geometry)
    for (const key of ['accessors', 'meshes', 'materials', 'samplers', 'nodes'])
      assert.deepEqual(model.doc[key], original.doc[key])
    assert.ok(model.doc.extensionsRequired.includes('EXT_texture_webp'))
    assert.equal(model.doc.textures[0].extensions.EXT_texture_webp.source, 0)
    assert.equal(model.doc.images[0].mimeType, 'image/webp')
    checkWebP(model.image)
  }
  assert.throws(() => unpackGoods(buffer(packs.photos).slice(0, -1)), /Truncated/)
  assert.throws(() => unpackGoods(buffer(Buffer.concat([packs.models, Buffer.alloc(1)]))), /length/)
})
