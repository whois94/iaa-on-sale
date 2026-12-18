import { COLS, type State } from './rules.ts'

// Derive each prompt from real dispatches and pickups. A clock order advances
// the queue immediately, even if its truck cannot pick up a single item yet.
export type Lesson = {
  number: number
  title: string
  detail: string
  tip: string
  targets: readonly number[]
}

function promptFor(number: number, title: string, detail: string, tip: string, targets: number[] = []): Lesson {
  return { number, title, detail, tip, targets }
}

const steps = {
  milk: promptFor(1, '派出第一辆车', '把 72 件商品送上货架就能开店。\n先点「牛奶 ×3」发车。', '也可以直接点金色底行的牛奶', [0]),
  collecting: promptFor(1, '看小车收货', '车开到同款商品下方就会自动收货。', '装满 3 盒就能腾出车位'),
  oats: promptFor(2, '清空金色底行', '点「麦片 ×7」，先收底行的 5 盒。\n剩下 2 盒在下一行。', '清空底行，上面的货就会下移', [1]),
  shifting: promptFor(2, '一次收不完也没关系', '这辆车会绕回来，接着收下一行的麦片。', '先看麦片车收完这 5 盒'),
  pair: promptFor(3, '让小车一起收货', '点可乐单和草莓酱单。\n两张都要派，先点哪张都行。', '共有 3 个车位，不必等上一辆装满', [0, 2]),
  jam: promptFor(3, '再派一辆车', '点「草莓酱 ×4」，让它和其他车一起收货。', '车装满才会离开', [0]),
  cola: promptFor(3, '再派一辆车', '点「可乐 ×5」，清掉挡在前面的可乐。', '车装满才会离开', [2]),
  crossing: promptFor(3, '等小车清行', '车开过头会再绕一圈，留意草莓酱车还差几罐。', '绿色对勾表示底行有同款'),
  tea: promptFor(4, '提前派车等货', '薯片单排在绿茶单后面。\n点「绿茶 ×8」，让它先去等货。', '时钟表示底行暂时没货', [1]),
  chips: promptFor(4, '薯片单露出来了', '点「薯片 ×5」清空底行，\n绿茶就能下来了。', '等货车会占用一个车位', [1]),
  waiting: promptFor(4, '让两辆车接力', '薯片车收完这一排，绿茶车就能接着收。', '提前派车时，记得留出清行的车位'),
  relay: promptFor(4, '绿茶下来了', '这一排有 8 瓶绿茶，刚好能装满一辆车。', '收完这一行就轮到你自己安排了'),
}

export function lesson(s: State): Lesson | null {
  if (s.picked >= 4 * COLS) return null
  // Level one's queue heads are numbered across the three columns. Test
  // the ticket ID so the later milk, jam and chips orders cannot retrigger.
  const [left, middle, right] = s.queues
  if (left[0]?.id === 0) return steps.milk
  if (s.picked < 3) return steps.collecting
  if (middle[0]?.id === 1) return steps.oats
  if (s.picked < COLS) return steps.shifting
  const jam = left[0]?.id === 3
  const cola = right[0]?.id === 2
  if (jam && cola) return steps.pair
  if (jam) return steps.jam
  if (cola) return steps.cola
  if (s.picked < 19) return steps.crossing
  if (middle[0]?.id === 4) return steps.tea
  if (middle[0]?.id === 7) return steps.chips
  if (s.picked < 3 * COLS) return steps.waiting
  return steps.relay
}

export function canSend(step: Lesson, column: number) {
  return step.targets.includes(column)
}
