/**
 * Makes the pictures for the gallery of Product Hunt, in their order. Run `npm
 * run shots` first. It needs ffmpeg.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

const ORDER = ['review', 'bill', 'read', 'crew', 'repeat', 'compare', 'year', 'last']
const FOLDER = '../assets/gallery'

const remotion = (...args) => execFileSync('npx', ['remotion', ...args], { stdio: 'inherit' })

mkdirSync(FOLDER, { recursive: true })

for (const [index, id] of ORDER.entries()) {
  remotion('still', 'src/index.ts', `card-${id}`, `${FOLDER}/${index + 1}-${id}.png`, '--scale=2')
}

// 15 pictures a second at 1270 by 760. Product Hunt takes at most 10 MB, and flat
// colours need only a small palette.
const FILM = 'public/loop.mp4'

remotion('render', 'src/index.ts', 'Loop', FILM, '--crf=12', '--image-format=png')

/** Product Hunt shows the first picture as a still, so the GIF starts in the middle of a scene. */
const FIRST_SECOND = 7.6

const turned =
  `split[x][y];[x]trim=start=${FIRST_SECOND},setpts=PTS-STARTPTS[end];` +
  `[y]trim=end=${FIRST_SECOND},setpts=PTS-STARTPTS[start];[end][start]concat`

const small = `${turned},fps=15,scale=1270:760:flags=lanczos,split[a][b]`
const palette = '[a]palettegen=max_colors=80[p];[b][p]paletteuse=dither=none:diff_mode=rectangle'

execFileSync('ffmpeg', [
  ...['-y', '-loglevel', 'error', '-i', FILM],
  ...['-filter_complex', `${small};${palette}`, `${FOLDER}/loop.gif`],
])
