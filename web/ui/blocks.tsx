import type { ComponentChildren } from 'preact'

export type Children = { children: ComponentChildren }

export const Section = ({ title, children }: Children & { title: string }) => (
  <section>
    <h2 tabIndex={-1}>{title}</h2>
    {children}
  </section>
)

export const More = ({ label, children }: Children & { label: string }) => (
  <details
    onToggle={(event) => {
      if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest' })
    }}
  >
    <summary>{label}</summary>
    <div>{children}</div>
  </details>
)

export const LoadingLines = ({ lines }: { lines: string[] }) => (
  <figure class="terminal" aria-label="Loading lines">
    {lines.map((line) => (
      <p key={line}>{line}…</p>
    ))}
  </figure>
)

export const separator = (index: number, length: number, last: string) => {
  if (index === 0) return ''
  return index === length - 1 ? last : ', '
}
