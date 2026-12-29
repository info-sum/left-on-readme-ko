import type { Type } from '../../src/shared/labels.ts'
import { buddyShapes } from '../drawing/buddy-svg.ts'

export const Buddy = ({ type }: { type: Type }) => (
  <svg
    class="buddy"
    viewBox="-164 -126 330 276"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: buddyShapes(type) }}
  />
)
