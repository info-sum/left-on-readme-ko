import type { HouseRules as FoundRules } from '../../../src/house-rules/messages.ts'
import { AGENTS } from '../../../src/shared/agents.ts'
import { date, plural } from '../../../src/shared/format.ts'
import { More, Section } from '../../ui/blocks.tsx'
import { CopyButton } from '../../ui/copy-button.tsx'

type Rule = FoundRules['rules'][number]

export function HouseRules({ found: { agent, read, rules } }: { found: FoundRules }) {
  const { name, rulesFile } = AGENTS[agent]

  return (
    <Section title="House rules">
      <p>
        {name} read {plural(read, 'message')}.{' '}
        {rules.length
          ? 'Check each suggestion against its quotes before you use it.'
          : 'No suggestions passed the quote check.'}
      </p>
      {rules.length > 0 && (
        <>
          <ol class="rules">
            {rules.map(({ rule, quotes }) => (
              <li key={rule}>
                <p>{rule}</p>
                <More label={`Show ${plural(quotes.length, 'message')} behind this rule`}>
                  <Quotes quotes={quotes} />
                </More>
              </li>
            ))}
          </ol>
          <div class="buttons">
            <CopyButton
              text={rules.map(({ rule }) => `- ${rule}`).join('\n')}
              label="Copy all rules"
            />
          </div>
          <p class="note">
            We check that the quotes appear in two messages. The AI can still misread them. Paste
            only rules you agree with into {rulesFile}.
          </p>
        </>
      )}
    </Section>
  )
}

const Quotes = ({ quotes }: Pick<Rule, 'quotes'>) => (
  <div class="chat">
    {quotes.map(({ at, text }) => (
      <p class="you" key={at}>
        <b>You, {date(at)}</b>
        {text}
      </p>
    ))}
  </div>
)
