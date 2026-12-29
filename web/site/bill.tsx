import type { Bills } from '../../src/metrics/bill.ts'
import { billFacts } from '../../src/reports/facts.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { price } from '../../src/shared/format.ts'
import { billLines } from '../bill/bill-card.ts'

export const Bill = ({ bills }: { bills: Bills }) => {
  const facts = billFacts(bills)

  return (
    <section class="bill">
      <div class="wide">
        <article class="paper">
          <h3>The bill</h3>
          <p class="dates">Sample data</p>
          <dl>
            {facts.agents.map((agent) => (
              <Line name={AGENTS[agent.agent].name} value={price(agent)} />
            ))}
          </dl>
          <p class="total">
            <b>{price(facts)}</b>
            at API prices
          </p>
          <dl>
            {billLines(facts).map(([name, value]) => (
              <Line name={name} value={value} />
            ))}
          </dl>
        </article>
        <div>
          <h2>There’s a bill, too</h2>
          <p class="lead">
            The same chats show which MCP servers you use and which you connected and forgot, how
            many subagents ran, and what each project, model and chat cost. It ends with tips for
            spending less.
          </p>
          <p class="small">
            Prices are estimates at public API rates. If you’re on a subscription, you paid
            something else.
          </p>
        </div>
      </div>
    </section>
  )
}

const Line = ({ name, value }: { name: string; value: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
)
