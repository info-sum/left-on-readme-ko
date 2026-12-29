export const onOneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The text on one line, cut after a whole word. */
export function shorten(text: string, max: number): string {
  const line = onOneLine(text)
  return line.length > max ? `${line.slice(0, max).replace(/\s\S*$/, '')}…` : line
}

/** The end of the text on one line. The last sentence of an answer often has the question. */
export function shortenStart(text: string, max: number): string {
  const line = onOneLine(text)
  return line.length > max ? `…${line.slice(-max).replace(/^\S*\s/, '')}` : line
}
