import { useContext, useEffect, useRef, useState } from 'preact/hooks'
import { Demo } from './demo.ts'
import { COMMAND } from './project.ts'

const NOTE_MS = 2200

type CopyButtonProps = { text: string; label?: string; isQuiet?: boolean }

/** All three words lie on top of each other, so the button never changes its size. */
export function CopyButton({ text, label = 'Copy', isQuiet }: CopyButtonProps) {
  const [result, setResult] = useState<'Copied' | 'Blocked'>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    await navigator.clipboard.writeText(text).then(
      () => setResult('Copied'),
      () => setResult('Blocked'),
    )

    clearTimeout(timer.current)
    timer.current = setTimeout(() => setResult(undefined), NOTE_MS)
  }

  return (
    <button class={isQuiet ? 'quiet' : ''} onClick={copy}>
      <span class="swap">
        {[label, 'Copied', 'Blocked'].map((word) => (
          <span key={word} data-on={word === (result ?? label)} aria-hidden={word !== label}>
            {word}
          </span>
        ))}
      </span>
      <span class="unseen" role="status">
        {result === 'Blocked'
          ? 'The browser blocked the copy. Select the text and copy it.'
          : result}
      </span>
    </button>
  )
}

export const Command = ({ text = COMMAND }) => (
  <div class="command">
    <code>{text}</code>
    {!useContext(Demo) && <CopyButton text={text} />}
  </div>
)
