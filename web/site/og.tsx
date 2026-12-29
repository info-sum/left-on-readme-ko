import type { Type } from '../../src/shared/labels.ts'
import { COMMAND } from '../ui/project.ts'
import { Buddy } from './character.tsx'
import { renderHtml } from './render-html.ts'

const FACES: Type[] = ['Sweet talker', 'Night owl', 'Ghost']

/** The preview picture for links. `assets/og.mjs` takes a screenshot of it. */
export const og = () =>
  renderHtml(
    <main>
      <h1>How do you treat your coding agents?</h1>
      <p class="code">{COMMAND}</p>
      <div class="faces">
        {FACES.map((type) => (
          <Buddy type={type} />
        ))}
      </div>
    </main>,
  )
