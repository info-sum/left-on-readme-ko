import type { ComponentChildren, RefObject } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Retention } from '../../src/logs/retention.ts'
import {
  type Bill,
  type Bills,
  type Cost,
  LONG_CONTEXT,
  type NamedCost,
} from '../../src/metrics/bill.ts'
import { billFacts } from '../../src/reports/facts.ts'
import { AGENTS, type Agent } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import {
  count,
  dateRange,
  duration,
  large,
  moment,
  money,
  percent,
  plural,
  price,
  shortDate,
} from '../../src/shared/format.ts'
import { TYPE_NAMES } from '../../src/shared/labels.ts'
import { SHORT_MONTHS } from '../../src/shared/time.ts'
import { KeepChats, losesChats } from '../chat/answers/coverage.tsx'
import { download, makeCardFile } from '../share/files.ts'
import { postOnX } from '../share/post.ts'
import { Bars, type Row, TopBars } from '../ui/bars.tsx'
import { type Children, More } from '../ui/blocks.tsx'
import { Command } from '../ui/copy-button.tsx'
import { Face } from '../ui/face.tsx'
import { NamedAgent } from '../ui/logos.tsx'
import { billPost } from './bill-card.ts'
import { serverName } from './server-name.ts'
import '../ui/paper.css'
import './bill.css'

const MOST_FACES = 24
const WORTH_A_TIP = 0.1

type BillPageProps = {
  bills: Bills
  retention: Retention
  isDemo?: boolean
  onLeave?: () => void
}

export function BillPage({ bills, retention, isDemo, onLeave }: BillPageProps) {
  const [agent, setAgent] = useState<Agent>()
  const bill = (agent && bills.agents[agent]) ?? bills.all
  const agents = Object.keys(bills.agents) as Agent[]
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    history.replaceState(null, '', '#bill')
    title.current!.focus()
  }, [])

  return (
    <main class="bill">
      <header>
        {onLeave && (
          <button class="leave" onClick={() => onLeave()}>
            Back to the chat
          </button>
        )}
        {agents.length > 1 && (
          <fieldset class="pick">
            <legend class="unseen">Which agent</legend>
            {[undefined, ...agents].map((id) => (
              <label key={id ?? 'all'}>
                <input
                  type="radio"
                  name="agent"
                  checked={agent === id}
                  onChange={() => setAgent(id)}
                />
                {id ? AGENTS[id].name : 'All agents'}
              </label>
            ))}
          </fieldset>
        )}
        {isDemo && <p>Demo with sample numbers</p>}
      </header>
      <div class="desk">
        <Receipt bills={bills} bill={bill} agent={agent} title={title} />
        <div class="details">
          <Tips bill={bill} />
          <Missing agents={agent ? [agent] : agents} retention={retention} />
          <Crew bill={bill} />
          <Servers bill={bill} />
          <Months months={bill.months} />
          <CostlyChats bill={bill} />
          <Costs title="Projects" costs={bill.projects} unit="project" />
          <Costs title="Models" costs={bill.models} unit="model" />
          <Method bills={bills} bill={bill} />
        </div>
      </div>
    </main>
  )
}

const priceOf = (cost: Cost) => {
  if (!cost.priced) return cost.tokens ? 'No price' : 'No tokens saved'
  return price(cost)
}

type ReceiptProps = {
  bills: Bills
  bill: Bill
  agent?: Agent
  title: RefObject<HTMLHeadingElement | null>
}

function Receipt({ bills, bill, agent, title }: ReceiptProps) {
  const [note, setNote] = useState('')
  const { total, crew, servers, tools } = bill
  const calls = sum(servers.map((server) => server.count))
  const agents = Object.entries(bills.agents) as [Agent, Bill][]
  const items = agent ? agents.filter(([id]) => id === agent) : agents

  // A picture with one agent shows only the numbers of that agent.
  const facts = billFacts({ ...bills, all: bill, agents: Object.fromEntries(items) })
  const post = billPost(facts)

  const save = () =>
    makeCardFile(post).then(
      (file) => {
        download(file, file.name)
        setNote('Saved to your downloads.')
      },
      () => setNote('This browser could not make the picture.'),
    )

  return (
    <div class="counter">
      <article class="paper">
        <h1 ref={title} tabIndex={-1}>
          The bill
        </h1>
        <p class="dates">
          {items.length > 1 ? 'From the chats still on this computer' : dateRange(bill)}
        </p>
        <dl>
          {items.map(([id, item]) => (
            <div key={id}>
              <dt>
                <NamedAgent agent={id} />
                {items.length > 1 && <small>{dateRange(item)}</small>}
              </dt>
              <dd>{priceOf(item.total)}</dd>
            </div>
          ))}
        </dl>
        <p class="total">
          <span class="unseen">Total: </span>
          <b data-long={price(total).length > 6}>{price(total)}</b>
          at API prices. A plan costs less.
        </p>
        <dl>
          <Line name="Tokens" value={large(total.tokens)} />
          <Line name="Read more than once" value={percent(total.cached, total.tokens)} />
          <Line name="Tool calls" value={count(tools)} />
          <Line name="MCP calls" value={count(calls)} />
          <Line name="Subagents" value={count(crew.subagents)} />
          <Line name="Agents at the same time" value={`up to ${count(crew.peak)}`} />
        </dl>
        <p class="thanks">You were served by {servedBy(items.length, crew.subagents)}.</p>
      </article>
      <div class="buttons">
        <button onClick={() => postOnX(post).then(setNote)}>Post on X</button>
        <button class="quiet" onClick={save}>
          Save the picture
        </button>
      </div>
      <p class="note" role="status">
        {note || 'The picture has only these numbers. No names of projects, models or servers.'}
      </p>
    </div>
  )
}

const servedBy = (agents: number, subagents: number) =>
  present([plural(agents, 'agent'), subagents && plural(subagents, 'subagent')]).join(' and ')

const Line = ({ name, value }: { name: string; value: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
)

const Part = ({ title, children }: Children & { title: string }) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
)

type Tip = { key: string; title: string; text: ComponentChildren; command?: string }

function Tips({ bill }: { bill: Bill }) {
  const { total, long, subagents, idle } = bill
  const isWorth = ({ usd }: Cost) => usd >= total.usd * WORTH_A_TIP && usd > 1

  const tips: Tip[] = present([
    isWorth(long) && {
      key: 'long',
      title: `${percent(long.usd, total.usd)} went to very long chats`,
      text: `${money(long.usd)} paid for answers that first read more than ${count(LONG_CONTEXT)} tokens. In a long chat, every small question pays for the whole chat again. Start a new chat for a new task, or make the old one shorter.`,
      command: '/compact',
    },
    isWorth(subagents) && {
      key: 'crew',
      title: `${percent(subagents.usd, total.usd)} went to subagents`,
      text: `${money(subagents.usd)} paid for ${plural(bill.crew.subagents, 'subagent')}. A search or a small check does not need your most expensive model. In Claude Code, the file of a subagent can name another one.`,
      command: 'model: haiku',
    },
    idle.length > 0 && {
      key: 'idle',
      title: `${plural(idle.length, 'MCP server')} did nothing`,
      text: 'They were connected, and nobody called them. Each one takes some space in the chat. Turn off the ones that you do not miss.',
      command: '/mcp',
    },
  ])

  if (!tips.length) return null

  return (
    <Part title="Make the next one smaller">
      <ul class="tips">
        {tips.map(({ key, title, text, command }) => (
          <li key={key}>
            <h3>{title}</h3>
            <p>{text}</p>
            {command && <Command text={command} />}
          </li>
        ))}
      </ul>
    </Part>
  )
}

/** Agents that delete old chats make the bill too low. */
function Missing({ agents, retention }: { agents: Agent[]; retention: Retention }) {
  const forgetful = agents.filter((agent) => losesChats(agent, retention))
  if (!forgetful.length) return null

  return (
    <Part title="What’s missing">
      {forgetful.map((agent) => (
        <div class="missing" key={agent}>
          <p>
            {AGENTS[agent].name} only keeps chats that you used in the last{' '}
            {plural(retention[agent]!, 'day')}. If it deleted older ones, their cost is not in this
            bill. You can make it keep a year from now on.
          </p>
          <KeepChats agent={agent} />
        </div>
      ))}
    </Part>
  )
}

function Crew({ bill: { crew, subagents, total } }: { bill: Bill }) {
  if (!crew.subagents && crew.peak < 2) return null

  const { peak, peakAt, mostInChat, workMs, clockMs } = crew

  return (
    <Part title="Your crew">
      {peak > 1 && (
        <>
          <p>
            On {moment(peakAt)}, <b>{peak} agents</b> worked for you at the same time.
          </p>
          <div class="crew" aria-hidden="true">
            {Array.from({ length: Math.min(peak, MOST_FACES) }, (_, i) => (
              <Face key={i} type={TYPE_NAMES[i % TYPE_NAMES.length]!} />
            ))}
          </div>
        </>
      )}
      <dl class="facts">
        <Line name="Subagents" value={count(crew.subagents)} />
        <Line name="Chats that used them" value={count(crew.chats)} />
        <Line name="Most in one chat" value={count(mostInChat)} />
        <Line name="Their part of the price" value={percent(subagents.usd, total.usd)} />
        <Line name="Work of all agents together" value={duration(workMs)} />
        <Line name="Time on the clock" value={duration(clockMs)} />
      </dl>
    </Part>
  )
}

function Servers({ bill: { servers, idle } }: { bill: Bill }) {
  if (!servers.length && !idle.length) return null

  return (
    <Part title="MCP servers">
      {servers.length > 0 && (
        <TopBars
          rows={servers.map((server) => ({
            key: server.name,
            name: serverName(server.name),
            value: server.count,
            text: plural(server.count, 'call'),
          }))}
          labelForRest={(n) => `Show ${plural(n, 'more server')}`}
        />
      )}
      {idle.length > 0 && (
        <More label={`${plural(idle.length, 'server')} that nobody called`}>
          <ul class="names">
            {idle.map(({ name, count: chats }) => (
              <li key={name}>
                {serverName(name)}, connected in {plural(chats, 'chat')}
              </li>
            ))}
          </ul>
        </More>
      )}
    </Part>
  )
}

function Months({ months }: { months: NamedCost[] }) {
  if (months.length < 2) return null

  const most = Math.max(...months.map(({ usd }) => usd))
  if (!most) return null

  return (
    <Part title="Month by month">
      <ol class="months">
        {months.map(({ name, usd }) => (
          <li key={name}>
            <b>{money(Math.round(usd)).replace('.00', '')}</b>
            <i style={{ height: `${(usd / most) * 100}%` }} aria-hidden="true" />
            <span>{SHORT_MONTHS[Number(name.slice(5)) - 1]}</span>
          </li>
        ))}
      </ol>
    </Part>
  )
}

function CostlyChats({ bill: { chats, total } }: { bill: Bill }) {
  const priced = chats.filter(({ usd }) => usd > 0)
  if (!priced.length) return null

  return (
    <Part title="Your most expensive chats">
      <ol class="chats">
        {priced.map((chat) => (
          <li key={`${chat.agent}${chat.open}${chat.at}`}>
            <h3>
              {chat.project} <b>{priceOf(chat)}</b>
            </h3>
            <p>
              {AGENTS[chat.agent].name}, {shortDate(chat.at)}, {large(chat.tokens)} tokens,{' '}
              {percent(chat.usd, total.usd)} of the bill
            </p>
            {chat.open && <Command text={chat.open} />}
          </li>
        ))}
      </ol>
    </Part>
  )
}

type CostsProps = { title: string; costs: NamedCost[]; unit: string }

/** Tokens without a price still count, so their row has a bar when nothing here has a price. */
function Costs({ title, costs, unit }: CostsProps) {
  const hasPrices = costs.some(({ usd }) => usd > 0)

  const rows: Row[] = costs.map((cost) => ({
    key: cost.name,
    name: cost.name,
    value: hasPrices ? cost.usd : cost.tokens,
    text: priceOf(cost),
    note: `${large(cost.tokens)} tokens`,
  }))

  return (
    <Part title={title}>
      {rows.length > 1 ? (
        <TopBars rows={rows} labelForRest={(n) => `Show ${plural(n, `more ${unit}`)}`} />
      ) : (
        <Bars rows={rows} />
      )}
    </Part>
  )
}

function Method({ bills, bill }: { bills: Bills; bill: Bill }) {
  const { tokens, priced } = bill.total

  return (
    <Part title="How we counted">
      <p>
        This is every chat on your disk from the last 365 days, with subagents and automated runs.
        Deleted chats are missing, so the real number can be higher.
      </p>
      <p>
        The price is an estimate with the public API prices from {bills.rates}. It is not what you
        paid. It leaves out plans, discounts and tool fees.
        {priced < tokens &&
          ` ${large(tokens - priced)} tokens have no known price, so there is a + after the price.`}
      </p>
      <p>
        An agent is at work between two saved steps that are at most 5 minutes apart. A longer step
        does not count, so the true number of agents at the same time can be higher. An agent that
        waits for its subagents is also at work.
      </p>
    </Part>
  )
}
