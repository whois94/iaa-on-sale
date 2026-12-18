import { available, type Kind, type State } from './rules.ts'
import type { Pickup } from './conveyor.ts'

// Matching by SKU alone is ambiguous. Only explicit ticket taps can choose
// between equally visible orders, even if the hint suggests a particular one.
export function floorChoice(s: State, kind: Kind) {
  const options = s.queues.flatMap(([order], i) => (order?.kind === kind ? [i] : []))
  return { options, direct: options.length === 1 ? options[0] : null }
}

export function waitingTrucks(s: State) {
  return s.cars.reduce((mask, job, i) => (job && !available(s, job.order.kind) ? mask | (1 << i) : mask), 0)
}

export type Relay = { car: number; source: Kind; target: Kind }
export const chainWindow = 2.6

/** Remember which pick exposed each waiting order's next product. The relay
 * pays out only when the truck physically reaches it, even on a later pass. */
export class Feedback {
  private leads = new Map<number, Kind>()
  private previous = -Infinity
  private streak = 0
  best = 0
  relays = 0
  waiting = 0
  missed = 0
  returning = 0

  update(state: State, picks: Pickup[], missed: number, time: number) {
    const arrivals: Relay[] = []
    let chain = 0
    // No dispatch can occur within this synchronous frame. Remove pending
    // credit as soon as it is consumed, before its slot can be reused.
    for (const pick of picks) {
      const source = this.leads.get(pick.car)
      if (source) {
        this.leads.delete(pick.car)
        arrivals.push({ car: pick.car, source, target: pick.kind })
        this.relays++
      }
      if (pick.finished) {
        const now = time + pick.time
        this.streak = now - this.previous < chainWindow ? this.streak + 1 : 1
        this.previous = now
        this.best = Math.max(this.streak, this.best)
        chain = this.streak
      }
      if (pick.cleared) {
        // A shift on the opposite lane does not cancel a pending relay.
        if (!state.split) this.leads.clear()
        state.cars.forEach((job, i) => {
          if (job && i !== pick.car && this.waiting & (1 << i) && available(state, job.order.kind)) {
            this.leads.set(i, pick.kind)
          }
        })
      }
    }
    this.waiting = waitingTrucks(state)
    this.returning = (this.returning | this.missed) & ~missed
    for (const { car } of picks) this.returning &= ~(1 << car)
    for (let i = 0; i < state.cars.length; i++) {
      if (!state.cars[i] || this.waiting & (1 << i)) {
        this.leads.delete(i)
        this.returning &= ~(1 << i)
      }
    }
    this.missed = missed
    return { arrivals, chain }
  }
}
