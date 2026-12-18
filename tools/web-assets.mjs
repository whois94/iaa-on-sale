// Source PNGs and meshes stay available for authoring and simulation. The
// release contains only the lossless WebP derivatives and the original sounds.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { kinds } from '../src/constants.ts'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const read = path => readFileSync(new URL('../' + path, import.meta.url))

// The five tracks are always ready when the player changes levels. Store
// second differences in separate byte planes so HTTP gzip can find runs of
// zeros. Subtraction wraps at 16 bits; no samples or precision are dropped.
export function packTracks(raw) {
  const planes = 14 // 3 positions + 4 quaternion components, signed 16-bit
  const count = raw.length / planes
  if (!Number.isInteger(count) || count % 65) throw new Error('Invalid intro data')
  const bytes = Buffer.alloc(raw.length)
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 7; c++) {
      const p = i * planes + 2 * c
      const a = i % 65 ? raw.readInt16LE(p - planes) : 0
      const b = i % 65 > 1 ? raw.readInt16LE(p - 2 * planes) : 0
      const d = raw.readInt16LE(p) - 2 * a + b
      bytes[2 * c * count + i] = d & 255
      bytes[(2 * c + 1) * count + i] = (d >>> 8) & 255
    }
  }
  return bytes
}

// One download per category. Prefix each member with its length in bytes.
function packGoods(ext, sources) {
  return Buffer.concat(kinds.flatMap(kind => {
    const name = kind + (ext === 'webp' ? '.png' : '.glb')
    if (sha(read('public/goods/' + name)) !== sources[name])
      throw new Error('Stale ' + name + '. Run npm run bake:webp')
    const data = read('optimized/goods/' + kind + '.' + ext)
    const size = Buffer.alloc(4)
    size.writeUInt32LE(data.length)
    return [size, data]
  }))
}

export function webAssets() {
  const sources = JSON.parse(read('optimized/goods/sources.json'))
  const packed = {
    models: packGoods('glb', sources),
    photos: packGoods('webp', sources),
    fall: packTracks(read('public/intro/fall.bin')),
  }
  return Object.entries(packed).map(([name, data]) => ({
    name, data, fileName: 'assets/' + name + '-' + sha(data).slice(0, 12) + '.bin',
  }))
}
