import { useState } from 'preact/hooks'
import type { Children } from '../ui/blocks.tsx'
import { dateOf, type MirrorData, mirror } from './data.ts'
import { MemoryGame } from './memory-game.tsx'

const { rounds, total, hits, eligible, memories } = mirror.replay

type Round = MirrorData['replay']['rounds'][number]

export function Replay() {
  const [isGameOpen, setGameOpen] = useState(!total)
  const [index, setIndex] = useState(0)
  const round = rounds[index]

  if (isGameOpen && memories.length) return <MemoryGame onBack={() => setGameOpen(false)} />

  return (
    <main class="replay">
      <section>
        <small>
          Replay　 /　 {total ? `${index + 1} of ${rounds.length}` : 'Waiting for a pattern'}
        </small>
        <h1>
          Do you know
          <br />
          <i>your next line?</i>
        </h1>
        <p>
          {total
            ? `The mirror guessed the reply type correctly ${hits} out of ${total} times. It skipped ${eligible - total} other exchanges.`
            : 'No strong repeat yet. The mirror needs the same reply type in at least two earlier chats with a similar cue.'}
        </p>
        <details>
          <summary>How guesses work</summary>
          <p>
            We group agent replies by a final question mark, a mention of tests or passing, or
            neither. We count each English reply type once per earlier chat. We guess only when the
            top type appears in at least a third of earlier exchanges with that cue. Unrecognized
            replies count as misses. You see up to 24 recent guesses.
          </p>
        </details>
        {memories.length > 0 && (
          <button class="primary" onClick={() => setGameOpen(true)}>
            Play the memory game
          </button>
        )}
      </section>
      {round && (
        <GuessCard key={index} round={round}>
          <button class="primary" onClick={() => setIndex((index + 1) % rounds.length)}>
            {index === rounds.length - 1 ? 'Play again' : 'Next exchange'} <b>→</b>
          </button>
        </GuessCard>
      )}
    </main>
  )
}

function GuessCard({ round, children }: Children & { round: Round }) {
  const { agent, at, said, guess, support, cue, reply, correct } = round
  const [isBelieved, setBelieved] = useState<boolean>()

  return (
    <article>
      <small>
        {agent}　 ·　 {dateOf(at)}
      </small>
      <h3>{said}</h3>
      <hr />
      <small>Mirror’s guess</small>
      <h3 class="guess">{guess}</h3>
      <p>
        Based on {support} earlier chats after {cue}.
      </p>
      {isBelieved === undefined ? (
        <div class="actions">
          <button class="primary" onClick={() => setBelieved(true)}>
            That sounds like me
          </button>
          <button onClick={() => setBelieved(false)}>I doubt it</button>
        </div>
      ) : (
        <div role="status" class="actual">
          <small>Your actual reply</small>
          <h3>{reply}</h3>
          <p>
            {isBelieved === correct ? 'You called it.' : 'Surprise!'} The mirror{' '}
            {correct ? 'matched the reply type.' : 'missed this one.'}
          </p>
          {children}
        </div>
      )}
    </article>
  )
}
