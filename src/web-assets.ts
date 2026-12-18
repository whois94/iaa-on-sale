import { kinds } from './constants.ts'

export async function loadPack(name: 'models' | 'photos' | 'fall'): Promise<ArrayBuffer> {
  const link = document.getElementById('preload-' + name) as HTMLLinkElement
  const response = await fetch(link.href)
  if (!response.ok) throw new Error('Failed to load ' + name + ' (' + response.status + ')')
  return response.arrayBuffer()
}

export function unpackGoods(data: ArrayBuffer): ArrayBuffer[] {
  const view = new DataView(data)
  let i = 0
  const members = kinds.map(() => {
    const start = i + 4
    const length = view.getUint32(i, true)
    i = start + length
    if (!length || i > data.byteLength) throw new Error('Truncated goods pack')
    return data.slice(start, i)
  })
  if (i !== data.byteLength) throw new Error('Unexpected goods pack length')
  return members
}

// Inverse of packTracks in tools/web-assets.mjs. Restore each component
// with exact integer addition before handing the tracks to the interpolator.
export function unpackTracks(data: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(data)
  const count = bytes.length / 14
  if (!Number.isInteger(count) || count % 65) throw new Error('Invalid intro data')
  const samples = new Int16Array(count * 7)
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 7; c++) {
      const j = i * 7 + c
      const a = i % 65 ? samples[j - 7] : 0
      const b = i % 65 > 1 ? samples[j - 14] : 0
      const low = bytes[2 * c * count + i]
      const high = bytes[(2 * c + 1) * count + i]
      samples[j] = (low | (high << 8)) + 2 * a - b
    }
  }
  return samples.buffer
}
