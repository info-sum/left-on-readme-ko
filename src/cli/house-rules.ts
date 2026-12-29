import { findHouseRules } from '../house-rules/ask-agent.ts'
import { type HouseRules, MIN_MESSAGES, messagesFor, type Said } from '../house-rules/messages.ts'
import { AGENTS, type Agent, RULE_NAMES, RULE_WRITERS } from '../shared/agents.ts'
import { sum } from '../shared/collections.ts'
import { plural } from '../shared/format.ts'
import type { Session } from '../shared/types.ts'
import type { Options } from './options.ts'
import { confirm, fail } from './terminal.ts'

/**
 * Asks your own agent which rules you keep repeating. It says first what it sends.
 * Returns 'refused' when you say no, and undefined when the agent has no answer.
 */
export async function writeHouseRules(
  sessions: Session[],
  { ruleWriter, isAgreed }: Options,
): Promise<HouseRules | 'refused' | undefined> {
  const { agent, messages } = chooseAgent(sessions, ruleWriter)
  const { name } = AGENTS[agent]

  if (messages.length < MIN_MESSAGES) {
    return fail(
      `Rules work only with ${RULE_NAMES}. We need at least ${MIN_MESSAGES} messages of 3 words or more to ${name}. We found ${messages.length}.`,
    )
  }

  const thousandTokens = Math.ceil(sum(messages.map(({ text }) => text.length)) / 4000)

  console.log(`
Your own ${name} will look for things that you keep repeating.
It reads the ${messages.length} newest messages that you typed to ${name}, up to 500 characters each.
They go to the company behind ${name} again, and this uses about ${thousandTokens},000 tokens or more of your plan.
It cannot run commands or open files, and it changes nothing.`)

  if (!(await confirm('Start?', isAgreed))) {
    console.log('Nothing was sent.')
    return 'refused'
  }

  console.log('Looking for repeats. This can take a few minutes.')

  try {
    const found = await findHouseRules(agent, messages)
    console.log(`Found ${plural(found.rules.length, 'rule')}.`)
    return found
  } catch (error) {
    const reason = reasonOf(error as NodeJS.ErrnoException, agent)
    console.error(`We could not write the rules. ${reason}\nYour review still works.`)
  }
}

function chooseAgent(sessions: Session[], wanted?: Agent): { agent: Agent; messages: Said[] } {
  const agents = wanted ? [wanted] : RULE_WRITERS
  return agents
    .map((agent) => ({ agent, messages: messagesFor(sessions, agent) }))
    .reduce((a, b) => (b.messages.length > a.messages.length ? b : a))
}

const reasonOf = ({ code, message }: NodeJS.ErrnoException, agent: Agent) =>
  code === 'ENOENT' ? `The command "${agent}" is not installed in your terminal.` : message
