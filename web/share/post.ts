import { makeCardFile, succeeds } from './files.ts'
import type { Post } from './reel.ts'

const NEW_POST = 'https://x.com/intent/tweet'

/**
 * Opens a post on X with the text and the link, and gives back a note for the person. A website
 * cannot attach a picture there, so the card goes to the clipboard.
 */
export async function postOnX(reel: Post) {
  const { words, link } = reel
  const query = new URLSearchParams(link ? { text: words, url: link } : { text: words })
  const isCopied = await copyCard(reel)
  const tab = window.open(`${NEW_POST}?${query}`, '_blank')
  if (!tab) return 'Your browser blocked the new tab. Allow it, then try again.'

  tab.opener = null

  return isCopied ? 'Your post is open. Paste to add your card.' : 'Your post is open.'
}

async function copyCard(reel: Post): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined') return false

  const picture = new ClipboardItem({ 'image/png': makeCardFile(reel) })
  return succeeds(navigator.clipboard?.write?.([picture]))
}
