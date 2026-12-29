import type { Ctx } from '../drawing/canvas.ts'

export type Shot = { id: string; say: string[]; seconds: number }

/** What a post needs: a picture, and words to go with it. */
export type Post = {
  name: string
  drawCard: (ctx: Ctx) => void
  words: string

  /** The link of a post. It is empty when the project has no website. */
  link: string
}

/**
 * All that the player, the video maker, and the share buttons need to know. A
 * recap and a year are both a reel.
 */
export type Reel = Post & {
  title: string
  about: string
  shots: Shot[]

  /** Draws one moment. The preview, the picture, and the video all use it, so they always agree. */
  drawShot: (ctx: Ctx, index: number, time: number) => void
}

export const STILL_TIME = 9

/** What a screen reader says about one moment. */
export const spoken = (shot: Shot) => shot.say.join(' ')
