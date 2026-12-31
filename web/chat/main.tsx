import './styles/chat.css'
import { render } from 'preact'
import { useState } from 'preact/hooks'
import type { Report } from '../../src/reports/review.ts'
import { BillPage } from '../bill/bill-page.tsx'
import { Demo } from '../ui/demo.ts'
import { readPageData } from '../ui/page-data.ts'
import { YearPage } from '../year/year-page.tsx'
import { ChatPage } from './chat-page.tsx'

type Page = 'chat' | 'year' | 'bill'

/**
 * The reviews come first, and the year and the bill are pages behind them.
 * Without saved chats the year is all there is, so it opens, and nothing leads away from it.
 */
function App({ report }: { report: Report }) {
  const { year, reviews, bill } = report

  const [page, setPage] = useState<Page>(() => {
    if (location.hash === '#bill') return 'bill'
    return (year && !report.friend && !location.hash) ||
      location.hash.startsWith('#year') ||
      !reviews.length
      ? 'year'
      : 'chat'
  })

  const [start, setStart] = useState<string>()

  const leave = (question?: string) => {
    history.replaceState(null, '', location.pathname + location.search)
    setStart(question)
    setPage('chat')
  }

  const onLeave = reviews.length ? leave : undefined

  if (bill && page === 'bill')
    return (
      <BillPage bills={bill} retention={report.retention} isDemo={report.demo} onLeave={onLeave} />
    )

  if (year && page === 'year') return <YearPage year={year} report={report} onLeave={onLeave} />

  return (
    <ChatPage
      report={report}
      start={start}
      onYear={year && (() => setPage('year'))}
      onBill={bill && (() => setPage('bill'))}
    />
  )
}

const report = readPageData<Report>()

render(
  <Demo.Provider value={!!report.demo}>
    <App report={report} />
  </Demo.Provider>,
  document.getElementById('app')!,
)
