import { parseArgs } from 'node:util'
import { type Agent, list, RULE_NAMES, RULE_WRITERS } from '../shared/agents.ts'
import { decode } from '../shared/friend-code.ts'
import { VERSION } from './assets.ts'
import { fail } from './terminal.ts'

const HELP = `Left on README: how do you treat your coding agents? Runs on your computer.

  npx left-on-readme                 Open the report
  npx left-on-readme bill            See your tokens, their price, your subagents and MCP servers
  npx left-on-readme mirror          Open the experimental Prompt Mirror
  npx left-on-readme rules           Turn what you keep repeating into rules for your agent
  npx left-on-readme vs CODE         Compare yourself with a friend
  npx left-on-readme spinner         Put jokes about you in Claude Code's loading line
  npx left-on-readme spinner off     Put your old loading line back
  npx left-on-readme install-skill   Add the skill to your coding agents

Options
  --with ${RULE_WRITERS.join('|')}   Choose the agent that writes the rules
  --yes                 Do not ask before you start
  --year 2025           Show another year
  --json                Print only the numbers, for other programs
  --no-open             Do not open the browser
  --version, --help`

const COMMANDS = [
  'review',
  'bill',
  'mirror',
  'rules',
  'vs',
  'spinner',
  'spinner off',
  'install-skill',
] as const

export type Command = (typeof COMMANDS)[number]

export type Options = {
  command: Command

  /** The code of a friend, for `vs`. */
  friend?: string

  /** The agent that writes the rules. */
  ruleWriter?: Agent
  year?: number
  isAgreed: boolean
  isJson: boolean
  opensBrowser: boolean
}

/** Reads the command line. It is undefined when --help or --version was all that you wanted. */
export function readOptions(): Options | undefined {
  const { values, positionals } = parse()

  if (values.help || values.version) {
    console.log(values.help ? HELP : VERSION)
    return
  }

  const [name, code, ...rest] = positionals
  const command = name === 'vs' && !rest.length ? 'vs' : commandFrom(positionals)
  if (!command) return fail(`Unknown command.\n\n${HELP}`)

  const ruleWriter = RULE_WRITERS.find((agent) => agent === values.with)
  if (values.with && !ruleWriter) {
    return fail(`Rules work only with ${RULE_NAMES}. Use --with ${list(RULE_WRITERS, 'or')}.`)
  }

  if (values.year && !/^20\d\d$/.test(values.year)) {
    return fail('Use a year with four digits, for example --year 2025.')
  }

  return {
    command,
    friend: command === 'vs' ? checkedCode(code) : undefined,
    ruleWriter,
    year: values.year ? Number(values.year) : undefined,
    isAgreed: !!values.yes,
    isJson: !!values.json,
    opensBrowser: !values['no-open'],
  }
}

function checkedCode(code?: string): string {
  if (!code) {
    return fail(
      'Add the code of your friend: npx left-on-readme vs CODE\nIt is in the message that your friend copied at the end of their chat.',
    )
  }

  if (!decode(code)) {
    return fail('This code is not complete. Copy the whole message from your friend again.')
  }

  return code
}

function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        with: { type: 'string' },
        year: { type: 'string' },
        yes: { type: 'boolean' },
        json: { type: 'boolean' },
        'no-open': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    })
  } catch (error) {
    return fail(`${(error as Error).message}\n\n${HELP}`)
  }
}

function commandFrom(words: string[]): Command | undefined {
  if (!words.length) return 'review'

  const typed = words.join(' ')
  return COMMANDS.find((command) => command === typed && command !== 'review' && command !== 'vs')
}
