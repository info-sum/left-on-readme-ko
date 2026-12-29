import './styles/mirror.css'
import { render } from 'preact'
import { useState } from 'preact/hooks'
import { plural } from '../../src/shared/format.ts'
import { Coach } from './coach.tsx'
import { dateOf, mirror } from './data.ts'
import { Portrait } from './portrait.tsx'
import { Replay } from './replay.tsx'

const TABS = ['Portrait', 'Daily coach', 'Replay'] as const

type Tab = (typeof TABS)[number]

function App() {
  const [tab, setTab] = useState<Tab>('Portrait')
  const hasMessages = mirror.count > 0

  return (
    <>
      <header>
        <div class="brand">
          <Logo />
          Prompt Mirror
        </div>
        {hasMessages && (
          <nav>
            {TABS.map((name) => (
              <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
                {name}
              </button>
            ))}
          </nav>
        )}
        <span class="badge">{mirror.demo ? 'Demo, sample chats' : 'Local only'}</span>
      </header>
      {hasMessages ? (
        <>
          {tab === 'Portrait' && <Portrait onCoach={() => setTab('Daily coach')} />}
          {/* The coach stays in the page, so a draft survives a look at another tab. */}
          <div hidden={tab !== 'Daily coach'}>
            <Coach />
          </div>
          {tab === 'Replay' && <Replay />}
        </>
      ) : (
        <Empty />
      )}
      <Footer />
    </>
  )
}

const Logo = () => (
  <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
    {[0, 1, 2, 3, 4].map((i) => (
      <ellipse
        key={i}
        cx={11 + i * 3.5}
        cy="18"
        rx="8"
        ry="15"
        fill="none"
        stroke={i < 2 ? '#ffca90' : '#c1adff'}
        stroke-width="1.5"
        transform="rotate(22 18 18)"
      />
    ))}
  </svg>
)

const Empty = () => (
  <main>
    <section>
      <small>Local history</small>
      <h1>
        No readable <i>messages yet.</i>
      </h1>
      <p>
        Run the command again after a chat with Claude Code, Codex, Gemini CLI, OpenCode, Copilot
        CLI or Grok Build. Older logs may lack human labels.
      </p>
    </section>
  </main>
)

function Footer() {
  const { count, first, last, chats, agents, demo, failed, badLines, skipped } = mirror

  const summary = [
    `${dateOf(first)} – ${dateOf(last)}`,
    plural(chats, 'chat'),
    plural(agents.length, 'agent'),
  ]

  const isPartial = failed + badLines + skipped > 0

  return (
    <>
      <footer>
        <span>{count ? summary.join('　 ·　 ') : 'No chats'}</span>
        <details>
          <summary>About the data</summary>
          <p>
            {demo
              ? 'This demo uses sample chats.'
              : 'This snapshot stays on your computer. Run the command again to refresh it. The page includes private excerpts. Do not share it.'}{' '}
            We skip known automated runs, forks, unmarked logs, slash commands, fenced code and
            messages over 2,000 characters. Stops count explicit interruptions. The dial draws up to
            480 points per hour. Coach matches English phrases. Only saved and dismissed IDs stay in
            this browser. No agent settings change.
          </p>
        </details>
      </footer>
      {isPartial && (
        <p class="note">
          Partial history: {failed} read errors, {badLines} damaged lines, {skipped} unreadable
          sessions.
        </p>
      )}
    </>
  )
}

document.title = 'Prompt Mirror'
render(<App />, document.getElementById('app')!)
