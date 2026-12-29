import type { ComponentChildren } from 'preact'
import { More } from './blocks.tsx'

export type Row = {
  key: string
  name: ComponentChildren
  text: ComponentChildren
  note?: string
  value?: number
}

type BarsProps = {
  rows: Row[]
  max?: number
  leader?: number
}

export function Bars({
  rows,
  max = Math.max(...rows.map((row) => row.value ?? 0)),
  leader = rows[0]?.value,
}: BarsProps) {
  return (
    <ol class="rank">
      {rows.map(({ key, name, text, note, value = 0 }) => (
        <li key={key}>
          <span class="name">{name}</span>
          <strong>{text}</strong>
          {note && <small>{note}</small>}
          <i aria-hidden="true">
            {value > 0 && (
              <i
                class={value === leader ? 'lead' : ''}
                style={{ width: `${(value / max) * 100}%` }}
              />
            )}
          </i>
        </li>
      ))}
    </ol>
  )
}

type TopBarsProps = { rows: Row[]; labelForRest: (count: number) => string }

/**
 * The first five, and the rest behind a click, all drawn to the same scale. One
 * leftover does not get its own click.
 */
export function TopBars({ rows, labelForRest }: TopBarsProps) {
  const visible = rows.length > 6 ? 5 : rows.length
  const scale = { max: rows[0]?.value, leader: rows[0]?.value }

  return (
    <>
      <Bars rows={rows.slice(0, visible)} {...scale} />
      {rows.length > visible && (
        <More label={labelForRest(rows.length - visible)}>
          <Bars rows={rows.slice(visible)} {...scale} />
        </More>
      )}
    </>
  )
}
