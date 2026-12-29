import { useEffect, useState } from 'react'
import { continueRender, delayRender, staticFile } from 'remotion'

/** Loads the font of the app. Remotion waits for it before it takes the first picture. */
export function useFont(): boolean {
  const [isReady, setReady] = useState(false)
  const [handle] = useState(() => delayRender('font'))

  useEffect(() => {
    const url = staticFile('readme-squish.woff2')

    const font = new FontFace('Readme Squish', `url(${url})`, {
      weight: '100 900',
      stretch: '45% 160%',
    })

    font.load().then(() => {
      document.fonts.add(font)
      setReady(true)
      continueRender(handle)
    })
  }, [handle])

  return isReady
}
