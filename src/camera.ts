import { MathUtils, OrthographicCamera, Vector2 } from 'three'
import { aisleExtension } from './market.ts'

// First make vertical room for all six trays, then slide them inwards
// and zoom the lens in lockstep so the outside shelves stay in view.
export const pan = (focus: number) => MathUtils.smoothstep(focus, 0.47, 1)

// Settled gameplay is always viewed along the same axis. Only after every
// vehicle has exited do we reframe the stocked shelves for the shop opening.
export class View {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 80)
  private aspect = 1
  private focus = 0
  private extra = 0

  constructor(canvas: HTMLCanvasElement, tap: (point: Vector2) => void) {
    canvas.addEventListener('click', (e) => {
      if (this.focus > 0) return
      const bounds = canvas.getBoundingClientRect()
      tap(
        new Vector2(
          ((e.clientX - bounds.left) / bounds.width) * 2 - 1,
          1 - ((e.clientY - bounds.top) / bounds.height) * 2,
        ),
      )
    })
  }

  resize(width: number, height: number) {
    this.aspect = width / height
    this.frame(this.focus)
  }

  reset(level: number) {
    this.extra = aisleExtension(level)
    this.frame(0)
  }

  frame(focus: number) {
    this.focus = focus
    const aspect = this.aspect
    const playAngle = Math.max(0.81, Math.min(1.015, 0.989 + (0.798 - aspect) * 2.15))
    const top = (10 + this.extra) * Math.sin(playAngle) + 3.5 * Math.cos(playAngle),
      bottom = -8.24 * Math.sin(playAngle) - 0.65 * Math.cos(playAngle)
    const half = MathUtils.lerp(
      Math.max((top - bottom) / 2, 7.04 / aspect),
      Math.max(5.7, 5.12 / aspect),
      pan(focus),
    )
    const center = MathUtils.lerp((top + bottom) / 2, 4.42, focus)
    const angle = MathUtils.lerp(playAngle, 0.49, focus)
    const camera = this.camera
    camera.position.set(0, Math.sin(angle) * 35, Math.cos(angle) * 35)
    camera.lookAt(0, 0, 0)
    Object.assign(camera, {
      left: -half * aspect,
      right: half * aspect,
      top: center + half,
      bottom: center - half,
    })
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}
