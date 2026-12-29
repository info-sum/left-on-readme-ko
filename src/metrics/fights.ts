import { firstTime } from '../shared/collections.ts'
import { continuedChats, isTalk } from '../shared/sessions.ts'
import { DAY_MS } from '../shared/time.ts'
import type { Agent, Event, Moment, Session } from '../shared/types.ts'

type AgentMoment = Moment & { agent: Agent }
type RefusedEvent = Extract<Event, { type: 'refused' }>
export type Fight = AgentMoment & { kind: 'stopped' | 'refused' | 'plan'; tool: string }

export type Fights = {
  fights: Fight[]
  forgot: (AgentMoment & { manual: boolean })[]
  walkedOut: AgentMoment[]
}

type Stop = AgentMoment & { isContinued: boolean }

type Shared = {
  measured: Fights
  stops: Map<string, Stop>
  isNew: (key: string) => boolean
}

/** `now` decides if a stopped conversation has waited for 24 hours. */
export function measureFights(sessions: Session[], now: number): Fights {
  const measured: Fights = { fights: [], forgot: [], walkedOut: [] }
  const stops = new Map<string, Stop>()
  const isNew = firstTime()
  const continued = continuedChats(sessions)

  for (const session of sessions.filter(isTalk)) {
    const isContinued = continued.has(`${session.agent}|${session.id}`)
    const chat = new ChatFights(session.agent, isContinued, { measured, stops, isNew })
    for (const event of session.events) chat.add(event)
  }

  for (const { at, ref, agent, isContinued } of stops.values()) {
    if (!isContinued && now - at >= DAY_MS) measured.walkedOut.push({ at, ref, agent })
  }

  return measured
}

class ChatFights {
  private readonly agent: Agent

  /** True when another chat goes on where this one ends. */
  private readonly isContinued: boolean
  private readonly shared: Shared

  /** Refusing an action can also write a stop. Both records are one moment. */
  private justRefused = false
  private lastStop: Stop | undefined

  constructor(agent: Agent, isContinued: boolean, shared: Shared) {
    this.agent = agent
    this.isContinued = isContinued
    this.shared = shared
  }

  add(event: Event) {
    if (event.type === 'auto') return

    const moment = { at: event.at, ref: event.ref, agent: this.agent }

    if (event.type === 'compacted') return this.addForgotten(moment, event.manual)

    if (this.lastStop) this.lastStop.isContinued = true

    this.lastStop = undefined

    if (event.type === 'refused') return this.addRefusal(moment, event)

    if (event.type === 'turn_stop' && event.byPerson) this.addStop(moment)

    this.justRefused = false
  }

  private addForgotten(moment: AgentMoment, manual: boolean) {
    const { measured, isNew } = this.shared
    if (isNew(`forgot|${moment.agent}|${moment.at}`)) measured.forgot.push({ ...moment, manual })
  }

  private addRefusal(moment: AgentMoment, { tool, batch, wasRunning }: RefusedEvent) {
    const { measured, isNew } = this.shared

    this.justRefused = true

    // Closing a question is not a fight.
    if (tool === 'AskUserQuestion') return

    // OpenCode gives new ids to the messages in a fork, but not new times. Both keys must be seen.
    const isNewBatch = isNew(`refused|${batch}`)
    const isNewTime = isNew(`refused|${moment.agent}|${moment.at}`)
    if (!isNewBatch || !isNewTime) return

    if (tool === 'ExitPlanMode') measured.fights.push({ ...moment, kind: 'plan', tool })
    else if (wasRunning) measured.fights.push({ ...moment, kind: 'stopped', tool: '' })
    else measured.fights.push({ ...moment, kind: 'refused', tool })
  }

  private addStop(moment: AgentMoment) {
    const { measured, stops, isNew } = this.shared
    const key = `${moment.agent}|${moment.at}`

    if (isNew(`stop|${key}`) && !this.justRefused) {
      measured.fights.push({ ...moment, kind: 'stopped', tool: '' })
    }

    if (!stops.has(key)) stops.set(key, { ...moment, isContinued: this.isContinued })

    this.lastStop = stops.get(key)
  }
}
