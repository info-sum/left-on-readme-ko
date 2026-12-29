import type { ComponentType } from 'react'
import { AbsoluteFill, Sequence } from 'remotion'
import { colorsOf, type Mood, SUN } from './look.ts'
import { glide, useTime } from './motion.ts'
import { Bill, Crew } from './scenes/bill.tsx'
import { LeftOnRead, Stops, Talk, Wait } from './scenes/chats.tsx'
import { Again, End, Labels, Private, Terminal, Turn } from './scenes/posters.tsx'
import { SCENES, type SceneId } from './story.ts'
import { useFont } from './use-font.ts'

export const FPS = 60

/** Each scene stays a little longer, below the circle of the next one. */
const OVERLAP = 0.5

const VIEWS: Record<SceneId, ComponentType> = {
  turn: Turn,
  terminal: Terminal,
  talk: Talk,
  wait: Wait,
  stops: Stops,
  read: LeftOnRead,
  again: Again,
  bill: Bill,
  crew: Crew,
  labels: Labels,
  private: Private,
  end: End,
}

const toFrames = (seconds: number) => Math.round(seconds * FPS)
const scenesOf = (ids?: SceneId[]) => SCENES.filter(({ id }) => !ids || ids.includes(id))

const secondsBefore = (scenes: readonly { seconds: number }[], index?: number) =>
  scenes.slice(0, index).reduce((total, { seconds }) => total + seconds, 0)

export const framesOf = (ids?: SceneId[]) => toFrames(secondsBefore(scenesOf(ids)))

export function Launch({ only }: { only?: SceneId[] }) {
  const isFontReady = useFont()
  if (!isFontReady) return null

  const scenes = scenesOf(only)

  return (
    <AbsoluteFill style={{ background: SUN.ground }}>
      {scenes.map(({ id, seconds, mood }, index) => {
        const isLast = index === scenes.length - 1

        return (
          <Sequence
            key={id}
            name={id}
            from={toFrames(secondsBefore(scenes, index))}
            durationInFrames={toFrames(seconds + (isLast ? 0 : OVERLAP))}
          >
            <SceneOnGround id={id} mood={mood} isFirst={index === 0} />
          </Sequence>
        )
      })}
    </AbsoluteFill>
  )
}

type SceneProps = { id: SceneId; mood: Mood; isFirst: boolean }

function SceneOnGround({ id, mood, isFirst }: SceneProps) {
  const { ground, ink } = colorsOf(mood)
  const View = VIEWS[id]
  const opened = glide(useTime(), [0, 0.45], [isFirst ? 1 : 0, 1])

  return (
    <AbsoluteFill
      style={{
        background: ground,
        color: ink,
        clipPath: opened < 1 ? `circle(${opened * 2300}px at 120px 1080px)` : undefined,
      }}
    >
      <View />
    </AbsoluteFill>
  )
}
