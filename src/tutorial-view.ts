import { btn, el } from './hud'
import { carIcon } from './icons'
import { canSend, type Lesson } from './tutorial'

const panel = el('tutorial')
el('coach').innerHTML = carIcon()
let shown: Lesson | null = null

export function showLesson(step: Lesson | null) {
  if (shown === step) return
  shown = step
  panel.hidden = !step
  if (step) {
    const { number, title, detail } = step
    el('lesson-number').textContent = number + ' / 4'
    el('lesson-title').textContent = title
    el('lesson-detail').textContent = detail
    el('lesson-meter').style.setProperty('--done', 25 * number + '%')
  }
  for (let i = 0; i < 3; i++) {
    const card = btn('card' + i)
    const target = !!step && canSend(step, i)
    card.disabled = !!step && !target
    card.classList.toggle('teach', target)
    if (target) card.setAttribute('aria-describedby', 'lesson-detail')
    else card.removeAttribute('aria-describedby')
  }
}
