import { AGENT_IDS, AGENTS } from '../../src/shared/agents.ts'
import { LIMITS, TYPE_NAMES, type Type } from '../../src/shared/labels.ts'
import { Command } from './actions.tsx'
import { Buddy } from './character.tsx'

const LINES: Record<Type, string> = {
  Ghost: 'You left 2 questions on read.',
  'Broken record': 'You typed “continue” 212 times this year.',
  'Night owl': 'It was 3 a.m. and we were still renaming things.',
  'Sweet talker': 'You say please. I noticed.',
  'Control freak': 'You stopped me 22 times.',
  'Dry texter': 'Your usual message is four words.',
  'Hot-headed': 'You swore at me 31 times. In March.',
  Oversharer: 'Your usual message is 64 words.',
  'Mixed signals': 'You keep saying “I don’t get it”. Same.',
  'Low drama': 'Honestly? No complaints.',
  'Just met': 'We’ve only talked twice.',
}

const ORDER = Object.keys(LINES) as Type[]

export const Hero = () => (
  <div class="hero wide">
    <div>
      <h1>How do you treat your coding agents?</h1>
      <p class="lead">
        {AGENTS.claude.name}, {AGENTS.codex.name} and {AGENT_IDS.length - 2} others save every chat
        to your disk. Left on README goes through them and tells you who keeps who waiting, what you
        left on read, and what it all cost.
      </p>
      <Command />
      <p class="small">
        Free and open source. It runs on your machine and uploads nothing.{' '}
        <a href="#demo">Try the demo</a>
      </p>
      {!SITE && <p class="small">Preview build: the npm package isn’t published yet.</p>}
    </div>
    <Labels />
  </div>
)

/**
 * All labels share one grid cell, so the page keeps its height when
 * `client/labels.ts` shows the next one.
 */
const Labels = () => (
  <div class="labels" id="labels">
    <div class="stack" aria-live="polite">
      {ORDER.map((type, i) => (
        <figure class={i === 0 ? 'shown' : undefined}>
          <p class="bubble">{LINES[type]}</p>
          <Buddy type={type} />
          <figcaption>
            <b>{type}</b>
            {LIMITS[type]}
          </figcaption>
        </figure>
      ))}
    </div>
    <button id="next-label">Show another of the {TYPE_NAMES.length} labels</button>
  </div>
)

/** Replaces the hero when the address has a friend code. `client/friend.ts` fills it in. */
export const Challenge = () => (
  <div class="challenge wide">
    <div>
      <h1 id="friend-title">Are you worse than your friend?</h1>
      <p class="lead">
        <span id="friend-label" /> Run this to put both of you on one card.
      </p>
      <Command text="npx info-sum/left-on-readme-ko vs" id="friend-command" />
      <p class="small">
        The numbers on the card are inside the link. This website doesn’t receive or store them.
      </p>
      {!SITE && <p class="small">Preview build: the npm package isn’t published yet.</p>}
    </div>
    <canvas id="friend-card" width="1080" height="1350" role="img" />
  </div>
)
