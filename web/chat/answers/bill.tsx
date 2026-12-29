import type { Bill } from '../../../src/metrics/bill.ts'
import { present, sum } from '../../../src/shared/collections.ts'
import { large, percent, plural, price } from '../../../src/shared/format.ts'
import { serverName } from '../../bill/server-name.ts'
import { type Question, say, wide } from '../bubbles.ts'
import { NameBars } from './usage.tsx'

type BillProps = {
  bill: Bill
  we: 'I' | 'We'
  onOpen?: () => void
}

export function billQuestions(props: BillProps): Question[] {
  const { total, servers, crew } = props.bill

  return present([
    total.tokens > 0 && priceQuestion(props),
    crew.subagents > 0 && crewQuestion(props),
    servers.length > 0 && serversQuestion(props),
  ]).map((question) => ({ ...question, isTopic: true }))
}

const OpenBill = ({ onOpen }: Pick<BillProps, 'onOpen'>) => (
  <button class="open-year" onClick={onOpen}>
    Open the bill
  </button>
)

const priceQuestion = ({ bill: { total }, we, onOpen }: BillProps): Question => ({
  id: 'price',
  ask: we === 'I' ? 'What did you cost me?' : 'What did you all cost me?',
  method: 'price',
  bubbles: present([
    say(
      total.priced ? (
        <>
          <b>{price(total)}</b> at API prices, for {large(total.tokens)} tokens. A plan costs less,
          so this is not what you paid.
        </>
      ) : (
        <>
          {large(total.tokens)} tokens. {we} have no price for the model.
        </>
      ),
    ),
    total.priced > 0 &&
      total.priced < total.tokens &&
      say(`The + is for ${large(total.tokens - total.priced)} tokens that have no known price.`),
    total.cached > 0 &&
      say(
        `${percent(total.cached, total.tokens)} of that was ${we === 'I' ? 'me' : 'us'} reading the same thing again.`,
      ),
    onOpen && wide(<OpenBill onOpen={onOpen} />),
  ]),
})

const crewQuestion = ({ bill: { crew, subagents, total }, we }: BillProps): Question => ({
  id: 'crew',
  ask: 'How many subagents did I use?',
  method: 'crew',
  bubbles: present([
    say(
      <>
        <b>{plural(crew.subagents, 'subagent')}</b> in {plural(crew.chats, 'chat')}.
        {crew.mostInChat > 1 && ` One chat had ${crew.mostInChat} of them.`}
      </>,
    ),
    crew.peak > 1 &&
      say(`At the busiest moment, ${crew.peak} of us worked for you at the same time.`),
    subagents.usd > 0 &&
      say(
        `${we} count them in the bill. They are ${percent(subagents.usd, total.usd)} of the price.`,
      ),
  ]),
})

const serversQuestion = ({ bill: { servers }, we }: BillProps): Question => ({
  id: 'servers',
  ask: 'Which MCP servers do I use most?',
  method: 'servers',
  bubbles: [
    say(
      <>
        {we} called {plural(servers.length, 'MCP server')}{' '}
        <b>{plural(sum(servers.map(({ count }) => count)), 'time')}</b>.
      </>,
    ),
    wide(
      <NameBars
        names={servers.map((server) => ({ ...server, name: serverName(server.name) }))}
        unit="call"
        labelForRest={(n) => `Show ${plural(n, 'more server')}`}
      />,
    ),
  ],
})
