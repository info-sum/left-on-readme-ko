import { loadFonts } from '../drawing/canvas.ts'
import { CARD } from './card.ts'
import type { Post } from './reel.ts'

const DOWNLOAD_MS = 10_000

export const fileName = (name: string, extension: string) => `left-on-readme-${name}.${extension}`

export const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png')
  })

export async function makeCardFile(post: Post): Promise<File> {
  await loadFonts()

  const canvas = document.createElement('canvas')
  Object.assign(canvas, CARD)
  post.drawCard(canvas.getContext('2d')!)

  return new File([await toPng(canvas)], fileName(post.name, 'png'), { type: 'image/png' })
}

export function download(content: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_MS)
}

/** True when the promise ends well. For steps that a browser can refuse. */
export const succeeds = (action: Promise<unknown> | undefined) =>
  action
    ? action.then(
        () => true,
        () => false,
      )
    : Promise.resolve(false)
