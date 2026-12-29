import type { ComponentChildren } from 'preact'
import type { MethodId } from './answers/methods.tsx'

export type Bubble = {
  kind: 'say' | 'loud' | 'wide'
  body: ComponentChildren
  canReact?: boolean
}

export type Question = {
  id: string
  ask: string
  bubbles: Bubble[]

  /** Which explanation belongs to the numbers in this answer. */
  method?: MethodId
  isTopic?: boolean
}

export const say = (body: ComponentChildren): Bubble => ({ kind: 'say', body })
export const loud = (body: ComponentChildren): Bubble => ({ kind: 'loud', body })
export const wide = (body: ComponentChildren): Bubble => ({ kind: 'wide', body })
export const judge = (bubble: Bubble): Bubble => ({ ...bubble, canReact: true })
