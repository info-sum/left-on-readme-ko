import { useState } from 'preact/hooks'
import { plural } from '../../src/shared/format.ts'
import { dateOf, mirror } from './data.ts'

const { memories, total, eligible } = mirror.replay

export function MemoryGame({ onBack }: { onBack: () => void }) {
  const [index, setIndex] = useState(0)
  const [score, setScore] = useState(0)
  const [picked, setPicked] = useState<string>()

  /** Chosen once, so the two replies do not change places while you think. */
  const [isSwapped] = useState(() => memories.map(() => Math.random() < 0.5))

  const { agent, at, said, reply, alternative } = memories[index]!
  const options = isSwapped[index] ? [alternative, reply] : [reply, alternative]
  const isLast = index === memories.length - 1

  const pick = (option: string) => {
    setPicked(option)
    if (option === reply) setScore(score + 1)
  }

  const goOn = () => {
    setPicked(undefined)
    setIndex(isLast ? 0 : index + 1)
    if (isLast) setScore(0)
  }

  return (
    <main class="replay">
      <section>
        <small>
          Memory　 /　 {index + 1} of {memories.length}
        </small>
        <h1>
          Which reply
          <br />
          <i>was yours?</i>
        </h1>
        <p>
          You wrote both. One came from an earlier chat. Pick the one that followed this response.
        </p>
        <p class="note">
          {score} correct in {plural(index + (picked === undefined ? 0 : 1), 'round')}.
        </p>
        {total ? (
          <button class="primary" onClick={onBack}>
            Try the mirror’s guesses
          </button>
        ) : (
          <p class="note">
            The mirror found no strong pattern in {plural(eligible, 'exchange')}. This is a memory
            game, not a prediction.
          </p>
        )}
      </section>
      <article key={index}>
        <small>
          {agent}　 ·　 {dateOf(at)}
        </small>
        <h3>{said}</h3>
        <hr />
        {picked === undefined ? (
          options.map((option) => (
            <button key={option} class="option" onClick={() => pick(option)}>
              {option}
            </button>
          ))
        ) : (
          <div role="status">
            <small>
              {picked === reply ? 'Correct' : 'That was the earlier chat'} · Your actual reply
            </small>
            <h3 class="guess">{reply}</h3>
            <button class="primary" onClick={goOn}>
              {isLast ? 'Play again' : 'Next exchange'} <b>→</b>
            </button>
          </div>
        )}
      </article>
    </main>
  )
}
