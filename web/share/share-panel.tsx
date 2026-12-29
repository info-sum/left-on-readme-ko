import { useEffect, useRef, useState } from 'preact/hooks'
import { download, makeCardFile } from './files.ts'
import { postOnX } from './post.ts'
import type { Reel } from './reel.ts'
import { canFilm, film } from './video.ts'

const FAILED = 'This browser could not make the file. Try another browser.'

export function SharePanel({ reel, onClose }: { reel: Reel; onClose: () => void }) {
  const [note, setNote] = useState('')
  const [isSaving, setSaving] = useState(false)
  const { file, progress, kind } = useReelFile(reel)

  const save = async () => {
    setSaving(true)

    try {
      const made = await file.current!
      download(made, made.name)
      setNote('Saved to your downloads.')
    } catch {
      setNote(FAILED)
    }

    setSaving(false)
  }

  return (
    <div class="side">
      <h2>{reel.title}</h2>
      <p>This is what other people see. It has only numbers, never your messages.</p>
      <div class="buttons">
        <button onClick={() => postOnX(reel).then(setNote)}>Post on X</button>
        <button class="quiet" onClick={save} disabled={isSaving}>
          Save {kind}
        </button>
      </div>
      <p class="note" role="status">
        {isSaving ? `Making your ${kind}. ${Math.round(progress * 100)}%` : note}
      </p>
      <button class="close" onClick={onClose}>
        Close
      </button>
    </div>
  )
}

/**
 * The video is made while you watch, so it is ready when you save it. A browser that
 * cannot make one gives the picture.
 */
function useReelFile(reel: Reel) {
  const file = useRef<Promise<File>>(undefined)
  const [progress, setProgress] = useState(0)
  const [kind, setKind] = useState<'video' | 'picture'>(() => (canFilm() ? 'video' : 'picture'))

  useEffect(() => {
    const closing = new AbortController()

    const makeVideo = () =>
      film(reel, closing.signal, setProgress).catch((error) => {
        if (closing.signal.aborted) throw error

        setKind('picture')
        return makeCardFile(reel)
      })

    file.current = canFilm() ? makeVideo() : makeCardFile(reel)

    // The button reports a failure. This only stops a warning when nobody pressed it.
    file.current.catch(() => {})

    return () => closing.abort()
  }, [reel])

  return { file, progress, kind }
}
