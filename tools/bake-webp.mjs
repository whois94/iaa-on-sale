// node --experimental-strip-types tools/bake-webp.mjs
// Only this offline conversion needs cwebp and ffmpeg. Keep the originals for
// authoring, geometry tests and baking the intro.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { kinds } from '../src/constants.ts'

const input = new URL('../public/goods/', import.meta.url)
const output = new URL('../optimized/goods/', import.meta.url)
const extension = 'EXT_texture_webp'
const sources = {}
const files = new Map()

function read(name) {
  const bytes = readFileSync(new URL(name, input))
  sources[name] = createHash('sha256').update(bytes).digest('hex')
  return bytes
}

function rgba(bytes, length) {
  return execFileSync('ffmpeg', [
    '-v', 'error', '-i', 'pipe:0', '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1',
  ], { input: bytes, maxBuffer: length + 65536 })
}

function convert(png, name) {
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', name + ' must contain PNG data')
  const size = png.readUInt32BE(16) * png.readUInt32BE(20) * 4
  // -exact preserves even the RGB values under fully transparent pixels.
  const webp = execFileSync('cwebp', [
    '-quiet', '-lossless', '-z', '9', '-exact', '-metadata', 'all', '-o', '-', '--', '-',
  ], { input: png, maxBuffer: size + 65536 })
  assert.equal(webp.toString('ascii', 8, 12), 'WEBP')
  const decoded = rgba(webp, size)
  assert.equal(decoded.length, size, name + ' has an unexpected pixel count')
  assert.ok(decoded.equals(rgba(png, size)), name + ' changed RGBA pixels')
  return webp
}

function pad(bytes, value = 0) {
  return Buffer.concat([bytes, Buffer.alloc((4 - bytes.length % 4) % 4, value)])
}

function model(glb, name) {
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  assert.equal(glb.toString('ascii', 16, 20), 'JSON')
  const end = 20 + glb.readUInt32LE(12)
  const doc = JSON.parse(glb.toString('utf8', 20, end))
  const bin = glb.subarray(end + 8)
  assert.equal(glb.readUInt32LE(end + 4), 0x004e4942)
  assert.equal(glb.readUInt32LE(end), bin.length)
  assert.equal(doc.buffers.length, 1)
  assert.equal(doc.images.length, 1)
  assert.equal(doc.textures.length, 1)
  const [image] = doc.images
  const [texture] = doc.textures
  assert.equal(texture.source, 0)
  assert.equal(image.mimeType, 'image/png')
  assert.ok(!image.uri && !doc.buffers[0].uri)

  // The Blender export stores one embedded image after all vertex and index
  // data. Fail on a layout change instead of truncating an unknown buffer view.
  const view = doc.bufferViews[image.bufferView]
  const offset = view.byteOffset ?? 0
  const limit = offset + view.byteLength
  assert.equal(view.buffer, 0)
  assert.ok(limit <= bin.length && bin.length - limit < 4)
  for (const other of doc.bufferViews) {
    if (other !== view) assert.ok((other.byteOffset ?? 0) + other.byteLength <= offset)
  }
  const webp = convert(bin.subarray(offset, limit), name)
  const payload = pad(Buffer.concat([bin.subarray(0, offset), webp]))
  view.byteLength = webp.length
  doc.buffers[0].byteLength = payload.length
  image.mimeType = 'image/webp'
  // This GLB has only the WebP image, so the extension is required and there
  // is no core PNG/JPEG texture.source fallback inside the file.
  doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), extension])]
  doc.extensionsRequired = [...new Set([...(doc.extensionsRequired ?? []), extension])]
  texture.extensions = { ...texture.extensions, [extension]: { source: texture.source } }
  delete texture.source

  const json = pad(Buffer.from(JSON.stringify(doc)), 0x20)
  const header = Buffer.from(glb.subarray(0, 20))
  const chunk = Buffer.from(glb.subarray(end, end + 8))
  header.writeUInt32LE(header.length + json.length + chunk.length + payload.length, 8)
  header.writeUInt32LE(json.length, 12)
  chunk.writeUInt32LE(payload.length)
  return Buffer.concat([header, json, chunk, payload])
}

// Verify all twelve images before replacing any previously baked files.
for (const kind of kinds) {
  const thumb = convert(read(kind + '.png'), kind + '.png')
  const glb = model(read(kind + '.glb'), kind + '.glb')
  files.set(kind + '.webp', thumb)
  files.set(kind + '.glb', glb)
  console.log(kind, 'RGBA verified, thumbnail', thumb.length, 'bytes, GLB', glb.length, 'bytes')
}
mkdirSync(output, { recursive: true })
for (const [name, bytes] of files) writeFileSync(new URL(name, output), bytes)
writeFileSync(new URL('sources.json', output), JSON.stringify(sources, null, 2) + '\n')
