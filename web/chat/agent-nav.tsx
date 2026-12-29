import type { ComponentChildren, TargetedKeyboardEvent } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import type { Report } from '../../src/reports/review.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { plural, price } from '../../src/shared/format.ts'
import { Brand } from '../ui/brand.tsx'
import { CoffeeLink, GitHubLink, TermsLink } from '../ui/links.tsx'
import { AgentLogo } from '../ui/logos.tsx'
import type { View } from './script.tsx'
import { verdictOf } from './verdict.ts'

type AgentNavProps = {
  report: Report
  view: View
  onGo: (view: View) => void
  onYear?: () => void
  onBill?: () => void
}

export function AgentNav({ report, view, onGo, onYear, onBill }: AgentNavProps) {
  const { reviews, year, bill, demo } = report
  const list = useRef<HTMLUListElement>(null)

  useLayoutEffect(
    () =>
      list
        .current!.querySelector('[aria-current]')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' }),
    [view],
  )

  const chat = (id: View) => ({ isCurrent: view === id, onClick: () => onGo(id) })

  return (
    <nav aria-label="Your agents">
      <Brand href={demo ? './' : SITE} />
      <ul
        ref={list}
        onKeyDown={moveWithArrows}
        onFocusCapture={(event) =>
          (event.target as Element).scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      >
        {reviews.map((review) => (
          <NavItem
            key={review.agent}
            {...chat(review.agent)}
            icon={<AgentLogo agent={review.agent} />}
            title={AGENTS[review.agent].name}
            note={verdictOf(review)}
          />
        ))}
        {reviews.length > 1 && (
          <NavItem
            {...chat('all')}
            icon={<PodiumIcon />}
            title="Compare agents"
            note={`Your ${reviews.length} agents, ranked`}
          />
        )}
        {year && onYear && (
          <NavItem
            onClick={onYear}
            icon={<CalendarIcon />}
            title={`Your ${year.year}`}
            note={`${plural(year.active, 'day')} with us`}
          />
        )}
        {bill && onBill && (
          <NavItem
            onClick={onBill}
            icon={<ReceiptIcon />}
            title="The bill"
            note={`${price(bill.all.total)} at API prices`}
          />
        )}
      </ul>
      <p class="legal">
        <GitHubLink />
        <TermsLink />
        <CoffeeLink />
      </p>
    </nav>
  )
}

type NavItemProps = {
  icon: ComponentChildren
  title: string
  note: string
  isCurrent?: boolean
  onClick: () => void
}

const NavItem = ({ icon, title, note, isCurrent, onClick }: NavItemProps) => (
  <li>
    <button aria-current={isCurrent ? 'page' : undefined} onClick={onClick}>
      {icon}
      <span>
        <b>{title}</b>
        <span>{note}</span>
      </span>
    </button>
  </li>
)

function moveWithArrows(event: TargetedKeyboardEvent<HTMLUListElement>) {
  const buttons = [...event.currentTarget.querySelectorAll('button')]
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement)

  const targets: Record<string, number> = {
    ArrowDown: current + 1,
    ArrowRight: current + 1,
    ArrowUp: current - 1,
    ArrowLeft: current - 1,
    Home: 0,
    End: buttons.length - 1,
  }

  const target = targets[event.key]
  if (target === undefined) return

  event.preventDefault()
  buttons.at(target % buttons.length)!.focus()
}

const PodiumIcon = () => (
  <svg class="logo" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="3" y="11" width="5" height="10" rx="1" />
    <rect x="9.5" y="3" width="5" height="18" rx="1" />
    <rect x="16" y="15" width="5" height="6" rx="1" />
  </svg>
)

const ReceiptIcon = () => (
  <svg class="logo" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path
      d="M4 2l2.7 2L9.3 2 12 4l2.7-2 2.6 2L20 2v20l-2.7-2-2.6 2-2.7-2-2.7 2-2.6-2L4 22zm3 5.5v2.2h10V7.500zm0 4.600v2.200h6v-2.200z"
      fill-rule="evenodd"
    />
  </svg>
)

const DOT_CENTRES = [5, 12, 19]

const CalendarIcon = () => (
  <svg class="logo" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {DOT_CENTRES.flatMap((y) =>
      DOT_CENTRES.map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r={(x * y) % 3 ? 2.9 : 1.7} />),
    )}
  </svg>
)
