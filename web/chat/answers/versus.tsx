import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { CardFacts } from '../../../src/reports/facts.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { decode, encode } from '../../../src/shared/friend-code.ts'
import { type Round, verdict, versus } from '../../../src/shared/versus.ts'
import { friendLink, labelSentence } from '../../share/recap-reel.ts'
import { SaveButtons, usePicture } from '../../share/share.tsx'
import { drawVersus } from '../../share/versus-card.ts'
import { Section } from '../../ui/blocks.tsx'
import { CopyButton } from '../../ui/copy-button.tsx'
import { COMMAND } from '../../ui/project.ts'

function challenge(facts: CardFacts): string {
  const link = friendLink(facts)
  const card = link && `My card: ${link}\n\n`
  return `${labelSentence(facts)}. Are you worse?\n\n${card}To see us side by side, run this in your terminal:\n${COMMAND} vs ${encode(facts)}\n\nThe code at the end holds my numbers, such as my reply time. It has no messages in it, and nothing gets uploaded.`
}

type VersusProps = {
  facts: CardFacts

  /** The code of a friend, when the person started the app with one. */
  start?: string
}

export function Versus({ facts, start = '' }: VersusProps) {
  const [message, setMessage] = useState(start)
  const friend = useMemo(() => decode(message), [message])
  const box = useRef<HTMLDivElement>(null)
  const hadFriend = useRef(!!start)

  // The field and the result replace each other, so the keyboard and the
  // screen reader go to the new one.
  useEffect(() => {
    if (hadFriend.current === !!friend) return

    hadFriend.current = !!friend

    const target = box.current!.querySelector<HTMLElement>(friend ? 'h2' : 'input')!
    target.focus({ preventScroll: true })
  }, [friend])

  return (
    <div ref={box}>
      {friend ? (
        <Result you={facts} friend={friend} onReset={() => setMessage('')} />
      ) : (
        <Challenge facts={facts} message={message} onInput={setMessage} />
      )}
    </div>
  )
}

type ResultProps = { you: CardFacts; friend: CardFacts; onReset: () => void }

function Result({ you, friend, onReset }: ResultProps) {
  const rounds = versus(you, friend)

  const { canvas, picture } = usePicture({
    draw: (ctx) => drawVersus(ctx, you, friend),
    alt: rounds.map(roundInWords).join(' '),
    inputs: [you, friend],
  })

  const yourAgent = AGENTS[you.agent]
  const theirAgent = AGENTS[friend.agent]

  return (
    <Section title={verdict(rounds)}>
      <p>
        You with {yourAgent.name}, your friend with {theirAgent.name}. In each round, the higher
        number is worse. Who loses more rounds is the worse partner.
        {yourAgent.logsRefusals !== theirAgent.logsRefusals &&
          ' One of these agents does not log refused actions, so we left out fights.'}
      </p>
      <div class="versus">{picture}</div>
      <SaveButtons canvas={canvas} name="versus">
        <button class="quiet" onClick={onReset}>
          Try another friend
        </button>
      </SaveButtons>
      <p class="note">Anyone can edit a code, and we cannot check your friend’s numbers.</p>
    </Section>
  )
}

const roundInWords = ({ title, you, friend }: Round) =>
  `${title}: you ${you}, your friend ${friend}.`

type ChallengeProps = { facts: CardFacts; message: string; onInput: (message: string) => void }

const Challenge = ({ facts, message, onInput }: ChallengeProps) => (
  <Section title="Are you worse than your friend?">
    <p>
      Copy your challenge and send it to a friend. The code in it holds your label and seven
      numbers. Your friend’s computer reads the code, counts their own chats, and shows both of you
      on one card. You don’t see their result unless they send it. Nothing is uploaded. If a friend
      challenged you, paste their message here.
    </p>
    <div class="buttons">
      <CopyButton text={challenge(facts)} label="Copy your challenge" />
    </div>
    <label class="field">
      Your friend’s challenge
      <input
        value={message}
        spellcheck={false}
        onInput={(event) => onInput(event.currentTarget.value)}
        placeholder="Paste the whole message"
      />
    </label>
    {message.trim() && (
      <p class="note" role="status">
        This code is not complete. Copy the whole message again.
      </p>
    )}
  </Section>
)
