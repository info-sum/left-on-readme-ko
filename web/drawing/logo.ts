import type { Ctx } from './canvas.ts'
import { PATH, WIDTH } from './logo-path.ts'

export function drawLogo(ctx: Ctx, x: number, y: number, width: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width / WIDTH, width / WIDTH)
  ctx.fillStyle = color
  ctx.fill(new Path2D(PATH))
  ctx.restore()
}
