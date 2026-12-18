import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Sound } from '../src/sound.ts'

test('intro waits for a gesture, follows live frames and cannot start from a stale load', async (t) => {
  const clip = readFileSync(new URL('../public/audio/intro.wav', import.meta.url))
  assert.equal(clip.readUInt32LE(40) / clip.readUInt32LE(28), 1.5)
  const events = []
  let context
  globalThis.window = {
    OfflineAudioContext: class {
      async decodeAudioData() {
        return { duration: 1.5 }
      }
    },
    AudioContext: class {
      constructor() {
        context = this
      }
      state = 'suspended'
      currentTime = 3
      resume() {}
      createGain() {
        return { gain: {}, connect() {} }
      }
      createBufferSource() {
        return {
          connect() {},
          start(_, offset) {
            events.push(offset)
          },
          stop() {
            events.push('stop')
          },
          disconnect() {},
        }
      }
    },
  }
  t.after(() => {
    delete globalThis.window
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(clip))
  const sound = new Sound()
  const loading = sound.prepareIntro()
  sound.syncIntro(0)
  sound.syncIntro(null)
  await loading
  assert.equal(context, undefined)
  sound.init()
  sound.syncIntro(0.2)
  context.state = 'running'
  sound.syncIntro(0.4)
  context.currentTime += 0.016
  sound.syncIntro(0.416)
  sound.syncIntro(null)
  sound.syncIntro(null)
  context.currentTime += 2
  sound.syncIntro(0.42)
  sound.muted = true
  sound.syncIntro(0.45)
  sound.muted = false
  sound.syncIntro(0.55)
  sound.syncIntro(1.5)
  assert.deepEqual(events, [0.4, 'stop', 0.42, 'stop', 0.55, 'stop'])

  const skipped = new Sound()
  skipped.init()
  context.state = 'running'
  const pending = skipped.prepareIntro()
  skipped.syncIntro(0)
  skipped.syncIntro(null)
  await pending
  assert.equal(events.at(-1), 'stop')
})
