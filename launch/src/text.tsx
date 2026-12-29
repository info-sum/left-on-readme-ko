import type { CSSProperties, ReactNode } from 'react'
import { glide, move, useTime } from './motion.ts'

type AppearProps = { from: number; children: ReactNode; style?: CSSProperties }

export const Lift = ({ from, children, style }: AppearProps) => (
  <div style={{ overflow: 'hidden', paddingTop: '0.05em', ...style }}>
    <div style={{ translate: `0 ${glide(useTime(), [from, from + 0.7], [108, 0])}%` }}>
      {children}
    </div>
  </div>
)

export function Fade({ from, children, style }: AppearProps) {
  const time = useTime()

  return (
    <div
      style={{
        ...style,
        opacity: move(time, [from, from + 0.4], [0, 1]),
        translate: `0 ${glide(time, [from, from + 0.6], [30, 0])}px`,
      }}
    >
      {children}
    </div>
  )
}
