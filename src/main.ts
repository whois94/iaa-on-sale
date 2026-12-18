import './style.css'
import './tutorial.css'
import { lesson, canSend, type Lesson } from './tutorial'
import { showLesson } from './tutorial-view'
import { available, COLS, layoutSeed, levelNames, maxQueues, requestedLevel, start, hasTarget, status, dispatch, hint, reviewDispatches, type Kind } from './rules'
import { labels } from './constants'
import { Store } from './store'
import { collectPasses, missedTrucks } from './conveyor'
import { Feedback, floorChoice } from './feedback'
import { Sound } from './sound'
import { introDuration, fallEnd, robotEntry } from './intro'
import { initIcons, icon } from './icons'
import {
  type Action,
  el,
  btn,
  popup,
  modal,
  tips,
  selectLevel,
  cars,
  orders,
  focusCard,
  message,
  rate,
  initLevel,
  totalGoods,
  finish,
  reward,
  tickRibbon,
} from './hud'

initIcons()
const sound = new Sound()
let store: Store
let level = 0,
  state = start(0)
let feedback = new Feedback()
let speed = 1,
  clock = 0,
  gameTime = 0
const sent: number[] = []
let introTime = 0
let lastTime = 0
let result: 'won' | 'stuck' | null = null
let noticeTime = 0,
  tipColumn = -1,
  choosing: Kind | undefined
const saved = new Set<number>()
const lessonKey = 'before-open:tutorial:v1'
let learned = false
let teaching = false
let step: Lesson | null = null
const recordKey = 'before-open:capacities:v2:completed'
try {
  const progress = localStorage.getItem(recordKey)
  // Store stable layout IDs. Old v1 records are compatible for the first two puzzles.
  const previous = progress ?? localStorage.getItem('before-open:capacities:v1:completed')
  for (const n of JSON.parse(previous || '[]')) if (progress || n < 2) saved.add(n)
  learned = localStorage.getItem(lessonKey) === '1' || saved.has(layoutSeed(0))
  sound.muted = localStorage.getItem('before-open:muted') === '1'
} catch {
  /* Storage is optional. */
}
const canAct = () => !popup.open && !document.hidden
const allSent = () => !state.queues.some((q) => q.length)
const missingKinds = () => [...new Set(state.floor[0])].filter((k): k is Kind => !!k)
const missingNames = () =>
  missingKinds()
    .map((k) => labels[k])
    .join('、')
function waitText(kind: Kind) {
  const car = labels[kind] + '车在等货，'
  if (!state.split) return car + '清空底行让新货下来'
  const left = state.floor.some(row => row.slice(0, COLS / 2).includes(kind))
  return car + '清空' + (left ? '左' : '右') + '边底行让新货下来'
}
function notice(text: string, warn = false, seconds = 2.5) {
  noticeTime = seconds
  message(text, warn)
}
function advise() {
  if (store.entering) return message('正在理货，轻点卖场跳过')
  if (step) return message(step.tip)
  if (result === 'won') return
  if (result === 'stuck') return message(state.cars.includes(null)
    ? '联单无法发车，点「看原因」复盘'
    : '车位已满，无法派' + missingNames() + '车', true)
  if (choosing) return message('同款有多单，请点选高亮订单')
  if (!sent.length)
    return message(
      [
        '点牛奶单，看小车收满 3 盒上架',
        '两张可乐单，先看件数和下一单',
        '四路竞单 · 四列订单，从上往下递补',
        '双线补货 · 左右各清四格，单独下移',
        '联单调度 · 同字母到顶，空两位同发',
      ][level],
    )
  if (allSent()) return message('最后一批，自动加速上架！')
  const missed = state.cars.find((_, i) => feedback.missed & (1 << i))
  if (missed) return message(labels[missed.order.kind] + '车已驶过，下一圈再收')
  if (!state.cars.includes(null)) return message('三车出动，装满一辆就腾出车位')
  if (!hasTarget(state) && state.queues.every(([o]) => !o || !available(state, o.kind))) {
    if (level === 0 && state.picked === 19 && state.queues[1][0]?.kind === 'tea') {
      return message('先派绿茶车等货，露出薯片单')
    }
    return message(
      level === 0 ? '提前派时钟单，露出下一张单' : '底行缺' + missingNames() + '车，看看后续订单',
    )
  }
  const waiting = state.cars.find((_, i) => feedback.waiting & (1 << i))
  if (waiting) return message(waitText(waiting.order.kind))
  if (level === 0 && state.picked === 3 && sent.length === 1) return message('麦片要收 7 盒，清行后接着收')
  return message('车到正下方才收货，错过就等下一圈')
}
function clearFocus() {
  choosing = undefined
  tipColumn = -1
  focusCard()
  store.mark()
}
function endLesson(completed: boolean) {
  teaching = false
  learned = true
  step = null
  showLesson(null)
  clearFocus()
  try {
    localStorage.setItem(lessonKey, '1')
  } catch { /* Remember the choice for this session even without storage. */ }
  if (completed) notice('入门完成！剩下的 ' + (totalGoods(level) - state.picked) + ' 件交给你了', false, 4)
  else advise()
}
function updateLesson() {
  if (!teaching || store.entering) return
  const next = lesson(state)
  // Do not hand back control while the last demonstration row is sliding.
  if (!next) {
    if (!store.busy) endLesson(true)
    return
  }
  if (step === next) return
  step = next
  showLesson(step)
  const targets = step.targets
  store.mark(targets.length === 1 ? state.queues[targets[0]][0].kind : undefined)
  advise()
}
function refresh() {
  feedback.update(state, [], missedTrucks(state, store.lane), gameTime)
  store.setWaiting(feedback.waiting, feedback.missed)
  orders(state)
  cars(state, feedback, level)
  btn('hint').disabled = store.entering || allSent()
  rate(allSent() ? 6 : speed)
  clearFocus()
  noticeTime = 0
  if (teaching && !store.entering) updateLesson()
  else advise()
}
function begin(n: number, tutorial = false) {
  teaching = n === 0 && (tutorial || !learned || teaching)
  step = null
  showLesson(null)
  sound.syncIntro(null)
  introTime = lastTime = 0
  level = n
  state = start(level)
  sent.length = clock = gameTime = 0
  feedback = new Feedback()
  result = null
  el('deck').classList.remove('won', 'stuck')
  el('ribbon').hidden = true
  el('opened').hidden = true
  el('restart-label').textContent = '重开'
  el('hint-label').textContent = '提示'
  initLevel(level, state)
  store.reset(level, state)
  el('orders').inert = store.entering
  refresh()
}

function finishIntro() {
  sound.syncIntro(null)
  store.showIntro(introDuration)
  el('orders').inert = false
  btn('hint').disabled = false
  if (teaching) updateLesson()
  else advise()
}

function send(column: number) {
  if (store.entering || result || !canAct()) return
  if (step && !canSend(step, column)) return
  const order = state.queues[column]?.[0]
  if (!order) return
  if (!dispatch(state, column)) {
    sound.no()
    if (order.link) {
      const paired = state.queues.filter(([head]) => head?.link === order.link).length === 2
      return notice('联单 ' + order.link + (paired ? ' 需要两个空车位' : ' 要等另一张也到列首'), true)
    }
    return notice('三辆车都在忙，等一辆空出来', true, 1.5)
  }
  sent.push(column)
  sound.start()
  store.dispatch(state)
  refresh()
  if (step) return
  if (!allSent() && order.link) {
    notice('联单 ' + order.link + ' 双车出发，装满后各自离开')
  } else if (!allSent() && state.cars.filter((job) => job?.order.kind === order.kind).length > 1) {
    notice('同款车谁先经过谁收，注意留车位')
  } else if (!allSent() && !available(state, order.kind)) {
    const next = state.queues[column][0]
    notice(next ? labels[order.kind] + '车等货，露出' + labels[next.kind] + ' ×' + next.capacity
      : waitText(order.kind), false, 2)
  }
}
function hintAction() {
  if (store.entering) return
  if (step) return message(step.targets.length ? '点金色边框的订单，或跳过引导' : '等小车收货，也可以调到 2 倍速')
  if (result === 'stuck') {
    const free = state.cars.filter(job => !job).length
    const held = state.cars
      .map((job) => job ? labels[job.order.kind] + ' ' + job.done + '/' + job.order.capacity : '空闲')
      .join('　')
    const reasons = free ? '还剩 ' + free + ' 个空位。联单需要两张同字母订单都到列首，并有两个空位。'
      : '三个车位都被占住了，重开时给能清货的订单留出车位。'
    const left = totalGoods(level) - state.picked
    const bottom = state.floor[0].filter(Boolean).length
    const remaining = '还剩 ' + left + ' 件，底行 ' + bottom + ' 件，上方 ' + (left - bottom) + ' 件。'
    const fork = reviewDispatches(level, sent)
    let review = ''
    if (fork) {
      const { step, column, order } = fork
      const name = order.link ? '联单 ' + order.link : labels[order.kind] + ' ×' + order.capacity
      review = '<details><summary>查看最早走错的一步</summary><p>第 ' + step + ' 次派车，选了第 ' +
        (column + 1) + ' 列的' + name + '。从这里起，剩下的订单就无法全部完成了。</p></details>'
    }
    return modal(
      free ? '联单被堵住了' : '车位已满',
      '<p>' + held + '</p><p>' + remaining + '底行的' + missingNames() + '没有对应的车。' + reasons + '</p>' + review,
      [
        ['重玩本关', () => begin(level)],
        ['看看现场', () => {}, 'bare'],
      ],
    )
  }
  if (result) return
  if (!state.cars.includes(null)) return notice('等一辆车空闲再看提示', true, 1.5)
  clearFocus()
  const next = hint(state)
  if (!next)
    return hasTarget(state)
      ? notice('先让在途的车收货，再看提示')
      : notice('当前没有稳妥派法，可重开再试', true)
  const order = state.queues[next.column][0]
  tipColumn = next.column
  focusCard(tipColumn)
  store.mark(order.kind)
  if (order.link) return notice('试试联单 ' + order.link + '，两辆车会同时出发', false, 5)
  notice(
    '试试第 ' +
      (tipColumn + 1) +
      ' 列的' +
      labels[order.kind] +
      ' ×' +
      order.capacity +
      (available(state, order.kind) ? '' : '，看下一单'),
    false,
    5,
  )
}

function tap(kind: Kind, open: boolean) {
  if (result || !canAct()) return
  if (step) {
    const target = step.targets.find(c => state.queues[c][0].kind === kind)
    if (open && target !== undefined) return send(target)
    return message(step.targets.length ? '请先点金色边框的订单' : step.tip)
  }
  if (!open) return notice((state.split ? '先清空这边四格，' : '先清空金色底行，') + labels[kind] + '才会下移', true, 2)
  if (!state.cars.includes(null)) return notice('车位已满，等一辆空出来', true, 1.4)
  const { options, direct } = floorChoice(state, kind)
  if (direct !== null) return send(direct)
  if (!options.length) {
    if (state.cars.some((j) => j?.order.kind === kind))
      return notice(labels[kind] + '车已在路上，经过时自动收货')
    return notice(labels[kind] + '的补货单还没排到前面', true, 2)
  }
  // Keep both queue heads and their successors visible. Only the player's
  // explicit ticket selection can consume a duplicate order.
  if (!options.includes(tipColumn)) tipColumn = -1
  choosing = kind
  focusCard(tipColumn, options)
  store.mark(kind)
  const amounts = options.map(i => state.queues[i][0].capacity)
  if (new Set(amounts).size < amounts.length)
    return notice('有同款同量的订单，点选要派的列', false, 7)
  notice(labels[kind] + '收 ' + amounts.join(' 或 ') + ' 件？点选高亮单', false, 7)
}
function progress(outcome: 'won' | 'stuck') {
  result = outcome
  clearFocus()
  noticeTime = 0
  if (outcome === 'stuck') {
    sound.no()
    el('ribbon').hidden = true
    el('deck').classList.add('stuck')
    el('orders').inert = true
    el('restart-label').textContent = '重玩本关'
    el('hint-label').textContent = '看原因'
    advise()
    return
  }
  sound.win()
  saved.add(layoutSeed(level))
  try {
    localStorage.setItem(recordKey, JSON.stringify([...saved]))
  } catch {}
  const last = level === levelNames.length - 1
  btn('continue').textContent = last ? '选择关卡' : '下一关'
  btn('continue').onclick = () => (last ? levelPicker() : begin(level + 1))
  store.celebrate()
  finish(level, clock, feedback)
}
function levelPicker() {
  sound.syncIntro(null)
  selectLevel(level, saved, begin)
}
function menu(help = false) {
  sound.syncIntro(null)
  modal(
    help ? '怎么玩' : '游戏暂停',
    help
      ? tips(state)
      : `<p>第 ${level + 1} 关 · ${levelNames[level]}<br>已收集 ${state.picked} / ${totalGoods(level)} 件</p>`,
    [
      [result ? '回到卖场' : '继续补货', () => {}],
      ...(level === 0 && !teaching ? [
        ['重开并学习新手引导', () => begin(0, true), 'bare'] as Action,
      ] : []),
      ['重玩本关', () => begin(level), 'bare'],
      ['选择关卡', levelPicker, 'bare'],
    ],
  )
}
function volume() {
  btn('volume').setAttribute('aria-pressed', String(!sound.muted))
  btn('volume').innerHTML = icon(sound.muted ? 'mute' : 'volume')
}
function bind() {
  document.addEventListener('pointerdown', () => sound.init(), { passive: true })
  document.addEventListener('visibilitychange', () => {
    lastTime = 0
    if (document.hidden) sound.syncIntro(null)
  })
  document.addEventListener('keydown', (e) => {
    if (!canAct() || e.repeat) return
    sound.init()
    if (store.entering && e.key === 'Escape') return finishIntro()
    if (/^[1-4]$/.test(e.key)) send(Number(e.key) - 1)
  })
  store.onTap = tap
  store.onSkip = finishIntro
  btn('skip-lesson').onclick = () => endLesson(false)
  btn('pause').onclick = () => menu()
  btn('help').onclick = () => menu(true)
  btn('levels').onclick = levelPicker
  btn('replay').onclick = () => begin(level)
  btn('restart').onclick = () => {
    if (!sent.length || result === 'stuck') return begin(level)
    modal('重开本关？', '<p>本局进度会清空，所有订单重新排列到初始位置。</p>', [
      ['继续补货', () => {}],
      ['确定重开', () => begin(level), 'bare'],
    ])
  }
  btn('hint').onclick = hintAction
  btn('speed').onclick = () => {
    speed = speed === 1 ? 2 : 1
    rate(speed)
  }
  btn('volume').onclick = () => {
    sound.toggle()
    volume()
    try {
      localStorage.setItem('before-open:muted', sound.muted ? '1' : '0')
    } catch {}
  }
  volume()
  for (let c = 0; c < maxQueues; c++) {
    const card = btn('card' + c)
    card.onclick = () => send(c)
    card.onpointerenter = () => {
      if (!step && tipColumn === -1 && !choosing) store.mark(state.queues[c][0]?.kind)
    }
    card.onpointerleave = () => {
      if (!step && tipColumn === -1 && !choosing) store.mark()
    }
  }
}

function frame(now: number) {
  requestAnimationFrame(frame)
  if (!canAct()) {
    lastTime = 0
    return
  }
  const delta = lastTime ? (now - lastTime) / 1000 : 0
  lastTime = now
  if (store.entering) {
    // Use real time at either belt speed. Don't run the rules, BGM or timer.
    const previous = introTime
    introTime += delta
    if (introTime >= introDuration) return finishIntro()
    sound.syncIntro(introTime)
    if (previous < fallEnd || introTime >= robotEntry) store.showIntro(introTime)
    return
  }
  const elapsed = Math.min(0.075, delta)
  if (result === 'won') {
    store.tick(elapsed)
    return
  }
  const dt = Math.min(0.15, elapsed * (allSent() ? 6 : speed))
  sound.tick()
  tickRibbon(elapsed)
  if (result === 'stuck') {
    store.tick(dt)
    return
  }
  if (sent.length) clock += elapsed
  if (noticeTime > 0 && (noticeTime -= elapsed) <= 0) {
    clearFocus()
    advise()
  }
  const picks = collectPasses(state, store.lane, dt)
  store.tick(dt, picks)
  const current = missedTrucks(state, store.lane)
  if (picks.length || feedback.missed !== current) {
    const { arrivals, chain } = feedback.update(state, picks, current, gameTime)
    store.setWaiting(feedback.waiting, feedback.missed)
    for (const { car } of arrivals) store.resumeCar(car)
    cars(state, feedback, level)
    reward(arrivals, chain)
    if (step) updateLesson()
    else if (!choosing && tipColumn < 0 && !allSent() && picks.some((p) => p.cleared)) {
      const index = picks.find(p => p.cleared)!.index
      notice(state.split ? (index < COLS / 2 ? '左边清空！' : '右边清空！') : '底行清空，下一行补上！', false, 0.38)
    } else if (noticeTime <= 0) advise()
  }
  gameTime += dt
  if (!store.busy) {
    if (step) updateLesson()
    const check = status(state)
    if (check !== 'playing') progress(check)
  }
}
async function boot() {
  el('game').inert = true
  store = new Store(el<HTMLCanvasElement>('view'), sound)
  void sound.prepareIntro()
  await store.prepare()
  bind()
  const params = new URLSearchParams(location.search)
  begin(requestedLevel(params.get('level')), params.get('tutorial') === '1')
  el('loading').hidden = true
  el('game').inert = false
  requestAnimationFrame(frame)
}
boot().catch((error) => {
  console.error(error)
  el('game').inert = false
  el('loading').innerHTML =
    '<b>卖场加载失败，请检查网络，或使用支持 WebGL 2 和 WebP 的浏览器。</b><button class="big">重新加载</button>'
  el('loading').querySelector('button')!.onclick = () => location.reload()
})
