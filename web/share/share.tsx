import type { ComponentChildren, RefObject } from 'preact'
import { useState } from 'preact/hooks'
import type { Ctx } from '../drawing/canvas.ts'
import { useDrawing } from '../ui/use-drawing.ts'
import { CARD } from './card.ts'
import { download, fileName, succeeds, toPng } from './files.ts'

type PictureProps = {
  draw: (ctx: Ctx) => void
  alt: string

  /** The picture is drawn again when one of these changes. */
  inputs: unknown[]
}

export function usePicture({ draw, alt, inputs }: PictureProps) {
  const canvas = useDrawing((element) => draw(element.getContext('2d')!), inputs)
  const picture = <canvas ref={canvas} {...CARD} role="img" aria-label={alt} />
  return { canvas, picture }
}

type SaveButtonsProps = {
  canvas: RefObject<HTMLCanvasElement | null>
  name: string
  children?: ComponentChildren
}

export function SaveButtons({ canvas, name, children }: SaveButtonsProps) {
  const [note, setNote] = useState('')

  const save = async () => {
    download(await toPng(canvas.current!), fileName(name, 'png'))
    setNote('Saved to your downloads.')
  }

  const copy = async () => {
    // Without a promise in the item, Safari does not see the click any more.
    const write = async () =>
      navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(canvas.current!) })])
    const isCopied = await succeeds(write())

    setNote(
      isCopied
        ? 'Copied. Paste it anywhere.'
        : 'This browser blocked copying. Save the card instead.',
    )
  }

  return (
    <>
      <div class="buttons">
        <button onClick={save}>Save card</button>
        <button class="quiet" onClick={copy}>
          Copy card
        </button>
        {children}
      </div>
      <p class="note" role="status">
        {note || 'A card has only numbers. It never shows your messages or project names.'}
      </p>
    </>
  )
}
