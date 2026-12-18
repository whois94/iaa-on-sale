// A tiny sequencer, started only by a player gesture.
export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private intro?: AudioBuffer
  private introSource?: AudioBufferSourceNode
  private introOrigin = 0
  private beat = 0
  private next = 0
  muted = false

  // Decode without opening the speakers. Only a live intro frame may start playback.
  async prepareIntro(): Promise<void> {
    try {
      if (this.intro || !window.OfflineAudioContext) return
      const file = await fetch((import.meta.env?.BASE_URL ?? './') + 'audio/intro.wav')
      if (!file.ok) return
      const bytes = await file.arrayBuffer()
      this.intro = await new window.OfflineAudioContext(1, 1, 24000).decodeAudioData(bytes)
    } catch {
      // The opening works silently if fetching or decoding is unavailable.
    }
  }

  syncIntro(elapsed: number | null): void {
    const { ctx, intro, master } = this
    const playable =
      elapsed !== null &&
      !this.muted &&
      ctx?.state === 'running' &&
      master &&
      intro &&
      elapsed < intro.duration
    if (this.introSource) {
      // Tolerate normal render/audio clock jitter. Seek only after a long stall.
      if (playable && Math.abs(ctx.currentTime - this.introOrigin - elapsed) < 0.09) return
      this.introSource.stop()
      this.introSource.disconnect()
      this.introSource = undefined
    }
    if (!playable) return
    const source = ctx.createBufferSource()
    source.buffer = intro
    source.connect(master)
    this.introOrigin = ctx.currentTime - elapsed
    source.start(0, elapsed)
    this.introSource = source
  }

  init() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      this.ctx = new window.AudioContext()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
      this.master.gain.value = this.muted ? 0 : 0.55
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  toggle() {
    this.init()
    this.muted = !this.muted
    if (this.muted) this.syncIntro(null)
    if (this.ctx) this.master!.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.02)
    if (!this.muted) this.note(880, 0.12, 0.14)
  }
  private note(f: number, len: number, volume: number, delay = 0, factor = 1, wave: OscillatorType = 'sine') {
    const c = this.ctx
    if (!c || !this.master || this.muted) return
    const t = c.currentTime + delay,
      osc = c.createOscillator(),
      g = c.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(f, t)
    osc.frequency.exponentialRampToValueAtTime(f * factor, t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.009)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    osc.connect(g)
    g.connect(this.master)
    osc.start(t)
    osc.stop(t + len + 0.02)
  }
  tick() {
    if (!this.ctx || this.muted || this.ctx.state !== 'running' || this.next > this.ctx.currentTime) return
    this.next = this.ctx.currentTime + 0.355
    const i = this.beat++ % 32
    if (i % 4 === 0)
      this.note(
        [130.81, 164.81, 174.61, 146.83, 110, 146.83, 174.61, 196][i / 4],
        0.75,
        0.07,
        0,
        1,
        'triangle',
      )
    const top = [
      64, 0, 67, 69, 71, 0, 0, 67, 65, 0, 64, 62, 60, 0, 0, 0, 60, 64, 67, 0, 69, 0, 65, 0, 64, 0, 62, 59, 60,
      0, 0, 0,
    ][i]
    if (top) this.note(440 * 2 ** ((top - 69) / 12), 0.47, 0.048)
  }
  start() {
    this.note(420, 0.19, 0.22, 0, 2.5)
    this.note(685, 0.24, 0.1, 0.07, 1.4)
  }
  take(i: number) {
    this.note(265 + i * 24, 0.105, 0.14, 0, 1.8)
  }
  put(i: number) {
    this.note(900 + i * 80, 0.094, 0.075)
    this.note(260, 0.075, 0.075, 0, 0.41, 'triangle')
  }
  row() {
    this.note(392, 0.18, 0.09, 0, 1.5)
    this.note(784, 0.22, 0.08, 0.095)
  }
  resume() {
    this.note(587, 0.19, 0.11, 0, 1.2, 'triangle')
    this.note(1175, 0.25, 0.09, 0.07)
  }
  complete(streak = 1) {
    const pitch = [1, 1.125, 1.25, 1.5][Math.min(streak - 1, 3)]
    ;[660, 988, 1320].forEach((f, i) => this.note(f * pitch, 0.35, 0.105, i * 0.075))
    if (streak > 1) this.note(392 * pitch, 0.39, 0.09, 0.04, 1, 'triangle')
  }
  win() {
    ;[523, 659, 784, 1046, 988, 1318, 1568].forEach((f, i) => this.note(f, 0.6, 0.16, i * 0.12))
  }
  no() {
    this.note(270, 0.23, 0.2, 0, 0.53, 'triangle')
  }
}
