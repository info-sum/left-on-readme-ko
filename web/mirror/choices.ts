import { useState } from 'preact/hooks'
import { mirror } from './data.ts'

/** What you did with each suggestion. Only this stays in the browser. */
type Choice = 'saved' | 'hidden'
type Choices = Record<string, Choice | undefined>

const STORAGE_KEY = mirror.demo ? 'mirror:demo' : 'mirror:choices'

function readChoices(): Choices {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') ?? {}
  } catch {
    return {}
  }
}

export function useChoices() {
  const [choices, setChoices] = useState(readChoices)

  /** A browser can refuse to save. Then the choices last as long as the tab. */
  const [isTemporary, setTemporary] = useState(false)

  const choose = (id: string, choice?: Choice) => {
    const next = { ...choices, [id]: choice }
    setChoices(next)

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      setTemporary(true)
    }
  }

  return { choices, choose, isTemporary }
}
