import { available, dispatchGroup, layoutSeed, levelNames, levelRows, maxQueues, COLS, type State, type Kind, type Order } from './rules'
import { labels, colors } from './constants'
import { photo } from './goods'
import { carIcon, icon } from './icons'
import type { Feedback, Relay } from './feedback'
export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const btn = (id: string) => el<HTMLButtonElement>(id)
export const popup = el<HTMLDialogElement>('popup')
export const totalGoods = (level: number) => levelRows(level) * COLS
const difficulties = [
  { label: '入门', style: '' },
  { label: '接力', style: '' },
  { label: '竞单', style: 'race' },
  { label: '双线', style: 'split' },
  { label: '联单', style: 'linked' },
]
let previewCount = 0
const picture = (k: Kind) => '<img src="' + photo(k) + '" alt="" draggable="false">'
const columns = Array.from({ length: maxQueues }, (_, c) => {
  const col = document.createElement('div')
  col.className = 'column'
  col.innerHTML =
    '<button id="card' +
    c +
    '" class="ticket"></button><div class="empty" hidden>' +
    icon('tick') +
    '已派完</div><div class="queue"></div>'
  el('orders').append(col)
  return col
})
for (let i = 0; i < 3; i++) {
  const car = document.createElement('div')
  car.className = 'car'
  car.innerHTML = carIcon() + '<span></span>'
  el('cars').append(car)
}

const describe = (order: Order) => labels[order.kind] + order.capacity + '件' + (order.link ? '，联单' + order.link : '')
const badge = (order: Order) => order.link ? '<em data-pair="' + order.link + '">' + order.link + '</em>' : ''

export function orders(s: State) {
  s.queues.forEach((queue, c) => {
    const col = columns[c],
      front = btn('card' + c),
      order = queue[0]
    front.hidden = !order
    ;(col.children[1] as HTMLElement).hidden = !!order
    if (order) {
      const k = order.kind
      front.style.setProperty('--paint', colors[k])
      front.setAttribute('aria-label', '第' + (c + 1) + '列，派车补' + describe(order))
      front.innerHTML =
        picture(k) + '<span>' + labels[k] + '<b>×' + order.capacity + '</b></span><i>' + icon('tick') + '</i>' + badge(order)
    }
    col.children[2].innerHTML = Array.from({ length: previewCount }, (_, i) => {
      const next = queue[i + 1]
      if (!next) return '<div class="blank"></div>'
      const name = describe(next)
      return (
        '<div style="--paint:' +
        colors[next.kind] +
        '" title="' +
        name +
        '" aria-label="后续补货单 ' +
        name +
        '">' +
        picture(next.kind) +
        (s.queues.length > 3 ? '<span>' + labels[next.kind] + '</span>' : '') +
        '<b>' +
        next.capacity +
        '</b>' + badge(next) + '</div>'
      )
    }).join('')
  })
}

export function cars(s: State, fx: Feedback, level: number) {
  s.queues.forEach(([order, next], i) => {
    if (!order) return
    const canPick = available(s, order.kind)
    const card = btn('card' + i)
    card.classList.toggle('later', !canPick)
    const blocked = !!order.link && !dispatchGroup(s, i).length
    card.classList.toggle('locked', blocked)
    card.title =
      (order.link ? '联单 ' + order.link + (blocked ? '，须同到首位且空两车' : '，同时派两车') :
        canPick ? '底行有货' : '提前派车，等货下移') +
      (next ? '，下一单为' + describe(next) : '，本列最后一单')
    card.setAttribute('aria-description', card.title)
  })
  s.cars.forEach((job, i) => {
    const car = el('cars').children[i] as HTMLElement
    const mask = 1 << i
    const status = !job
      ? ''
      : fx.waiting & mask
        ? 'wait'
        : fx.missed & mask
          ? 'missed'
          : fx.returning & mask
            ? 'returning'
            : 'working'
    const caption = { wait: '等货', missed: '下圈', returning: '再来', working: '收货', '': '空闲' }[status]
    car.className = 'car ' + status
    car.setAttribute('aria-label', i + 1 + '号车')
    car.querySelector('span')!.innerHTML = job
      ? labels[job.order.kind] + '<small>' + caption + ' ' + job.done + '/' + job.order.capacity + '</small>'
      : '空闲'
  })
  const total = totalGoods(level)
  el('score').textContent = s.picked + ' / ' + total
  el('fill').style.width = (s.picked / total) * 100 + '%'
}

export function initLevel(level: number, s: State) {
  // Preserve the starting preview slots as queues empty, so tickets never resize.
  previewCount = Math.max(...s.queues.map((queue) => queue.length)) - 1
  columns.forEach((col, i) => (col.hidden = i >= s.queues.length))
  document.body.dataset.level = String(level + 1)
  const { label, style } = difficulties[level]
  document.body.dataset.mode = style
  document.body.toggleAttribute('data-four', s.queues.length === 4)
  el('rank').textContent = label
  el('lv').textContent = '第 ' + (level + 1) + ' 关'
  btn('levels').title = levelNames[level] + (style ? ' · ' + label : '')
  btn('levels').setAttribute('aria-description', el('lv').textContent + '，' + btn('levels').title)
}
export function message(text: string, warning = false) {
  el('message').textContent = text
  el('message').classList.toggle('warn', warning)
}
export function rate(value: number) {
  el('rate').textContent = value === 6 ? '收尾中' : value + '× 速度'
  btn('speed').classList.toggle('on', value !== 1)
  btn('speed').disabled = value === 6
}

export function focusCard(column = -1, candidates: number[] = []) {
  columns.forEach((col, i) => {
    btn('card' + i).classList.toggle('recommended', i === column)
    col.classList.toggle('candidate', candidates.includes(i))
    col.classList.toggle('dim', !!candidates.length && !candidates.includes(i))
  })
}

let ribbonTime = 0
let recentRelays: Relay[] = []
export function tickRibbon(dt: number) {
  if (!el('ribbon').hidden && (ribbonTime -= dt) <= 0) el('ribbon').hidden = true
}

export function reward(arrivals: Relay[], chain: number) {
  if (!arrivals.length && chain < 2) return
  const ribbon = el('ribbon')
  // A single clear can revive two trucks. Keep both visible when a second
  // pickup or a full load follows immediately, even across different frames.
  if (
    ribbon.hidden ||
    ribbonTime < 0.55 ||
    (arrivals.length && arrivals[0].source !== recentRelays[0]?.source)
  )
    recentRelays = []
  recentRelays = [...recentRelays, ...arrivals].slice(-2)
  let text = ''
  for (const { car } of arrivals) {
    const badge = el('cars').children[car]
    badge.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.08)', backgroundColor: '#fffed5' },
        { transform: 'scale(1)' },
      ],
      { duration: 540 },
    )
  }
  if (recentRelays.length) {
    const { source } = recentRelays[0]
    text = picture(source) + labels[source] + '<i>→</i>'
    text += recentRelays.map(({ target }) => picture(target) + labels[target]).join('、') + '接力'
  }
  if (chain >= 2) {
    text += (text ? ' · ' : icon('star')) + chain + ' 车连满'
  }
  ribbon.innerHTML = text
  ribbon.hidden = false
  ribbon.classList.toggle('combo', chain >= 2)
  ribbon.classList.toggle('compact', recentRelays.length > 1)
  ribbonTime = 1.45
  ribbon.animate(
    [
      { opacity: 0, transform: 'translate(-50%,.6em) scale(.88)' },
      { opacity: 1, transform: 'translate(-50%,0) scale(1)' },
    ],
    { duration: 180 },
  )
}

export function finish(level: number, seconds: number, feedback: Feedback) {
  el('deck').classList.add('won')
  el('ribbon').hidden = true
  el('opened').hidden = false
  el('victory').textContent = levelNames[level] + ' · ' + totalGoods(level) + ' 件商品全部上架'
  const stats = [
    ['用时', Math.ceil(seconds) + ' 秒'],
    ['接力', feedback.relays + ' 次'],
    ['最多连满', feedback.best + ' 车'],
  ]
  el('stats').innerHTML = stats
    .map(([k, v]) => '<div><strong>' + v + '</strong><span>' + k + '</span></div>')
    .join('')
}
export type Action = [string, () => void, string?]
export function modal(title: string, body: string, actions: Action[]) {
  popup.innerHTML = '<h2 id="modal-title">' + title + '</h2>' + body
  for (const [label, callback, style = 'big'] of actions) {
    const b = document.createElement('button')
    b.className = style
    b.innerHTML = label
    b.onclick = () => {
      popup.close()
      callback()
    }
    popup.append(b)
  }
  popup.showModal()
}
export function selectLevel(level: number, cleared: Set<number>, go: (n: number) => void) {
  const actions: Action[] = levelNames.map((name, i) => [
    '<span>0' +
      (i + 1) +
      '</span><b>' +
      name +
      '</b>' +
      (cleared.has(layoutSeed(i)) ? icon('tick') : '') +
      '<span class="difficulty">' +
      difficulties[i].label +
      '</span>',
    () => go(i),
    ['level-row', difficulties[i].style, i === level && 'selected'].filter(Boolean).join(' '),
  ])
  modal('选择关卡', '', [...actions, ['返回', () => {}, 'bare']])
}
export function tips(s: State) {
  const linked = s.queues.some(queue => queue.some(o => o.link)) || document.body.dataset.mode === 'linked'
  const special = linked ? '<p><b>联单</b>　相同字母的两张单都要到列首，并空出两个车位。点任一张同时发车，装满后各自离开。只有一个空位也可能被堵住。</p>' : ''
  const direction = s.queues.length === 4 ? '从上到下' : '从左到右'
  const movement = s.split ? '左右分开。哪边清空底部四格，哪边单独下移。' : '清空底行后，所有货品下移一行。'
  return '<div class="rules">' + special +
  '<p><b>① 看件数派车</b>　大单的数字是这辆车要收的件数。下方小单' + direction + '依次补上。点底行同款商品也可派车。</p>' +
  '<p><b>② 对准收货</b>　车经过金色底行的同款商品正下方才收货。' + movement + '开过头就等下一圈。</p>' +
  '<p><b>③ 预留车位</b>　绿勾表示底行有货。时钟单能提前派车，让后面的单子露出来。装满才腾出车位。</p>' +
  '<p><b>④ 接力上架</b>　清行后等货车可接着收。发车后不能撤回，无车能收且无法派单时需要重玩。</p></div>'
}
