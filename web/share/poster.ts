import { type Ctx, drawText, fillPill } from '../drawing/canvas.ts'
import { COMMAND, HOST } from '../ui/project.ts'

export const STORY = { width: 1080, height: 1920 }

export const SAFE_AREA = { top: 270, bottom: 1540, left: 90, width: STORY.width - 180 }

/** The space that the end of a video needs for the command and the address. */
export const COMMAND_HEIGHT = HOST ? 220 : 130

export function drawCommand(
  ctx: Ctx,
  { ink, ground, size }: { ink: string; ground: string; size: number },
) {
  const { bottom, left, width } = SAFE_AREA
  const y = bottom - COMMAND_HEIGHT

  fillPill(ctx, { x: left, y, w: width, h: 130 }, ink)

  const center = { weight: 600, align: 'center' } as const

  drawText(ctx, COMMAND, STORY.width / 2, y + 85, {
    ...center,
    size: 62,
    weight: 700,
    color: ground,
    width: width - 100,
  })

  if (HOST)
    drawText(ctx, HOST, STORY.width / 2, bottom - 10, { ...center, size, color: ink, width })
}
