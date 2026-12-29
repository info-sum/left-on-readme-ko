import { useState } from 'preact/hooks'
import { fitToScreen } from '../drawing/canvas.ts'
import { useDrawing } from '../ui/use-drawing.ts'
import { postOnX } from './post.ts'
import { STORY } from './poster.ts'
import { type Reel, STILL_TIME } from './reel.ts'

export type OpenPlayer = (from: Element) => void

type PreviewProps = {
  reel: Reel
  onOpen: OpenPlayer
  cover?: number
}

export function Preview({ reel, onOpen, cover = 0 }: PreviewProps) {
  const [note, setNote] = useState('')

  const canvas = useDrawing(
    (element) => reel.drawShot(fitToScreen(element, STORY), cover, STILL_TIME),
    [reel],
  )

  const watch = () => onOpen(canvas.current!.parentElement!)

  return (
    <div class="offer">
      <button class="cover" onClick={watch} aria-label={`Watch: ${reel.title}`}>
        <canvas ref={canvas} width={STORY.width / 2} height={STORY.height / 2} aria-hidden="true" />
      </button>
      <div>
        <h3>{reel.title}</h3>
        <p>{reel.about}</p>
        <div class="buttons">
          <button onClick={watch}>Watch it</button>
          <button class="quiet" onClick={() => postOnX(reel).then(setNote)}>
            Post on X
          </button>
        </div>
        <p class="note" role="status">
          {note}
        </p>
      </div>
    </div>
  )
}
