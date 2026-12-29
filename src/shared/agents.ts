type Info = {
  name: string

  /**
   * Only for agents that can write rules without tools and without a saved session.
   * `src/house-rules/ask-agent.ts` starts them.
   */
  rulesFile?: string

  /** The start of the command that opens a saved conversation. The id comes directly after it. */
  resume: string

  /** The folder in the home directory, and the variable that can change it. */
  home: string
  variable: string

  /** The folder inside the variable's folder, when the variable names a parent. */
  inside?: string

  /** False when the log has no exact record of an action that the person refused. */
  logsRefusals: boolean

  /** False when the log does not show that a summary replaced the older messages. */
  logsForgetting: boolean

  /**
   * False when we do not read which skills the agent used, so the page says nothing about skills.
   */
  logsSkills: boolean
  hasLoadingLine: boolean

  /** What to know when the log cannot tell all fights apart. */
  fightsNote?: string

  /**
   * Set when the agent deletes old chats: after how many days, and the line in its
   * settings file that keeps a year.
   */
  cleanup?: { days: number; setting: string }
}

/**
 * Every supported agent. To add one: add it here, then TypeScript lists
 * the reader and the logo it needs.
 */
const INFO = {
  claude: {
    name: 'Claude Code',
    rulesFile: 'CLAUDE.md',
    resume: 'claude --resume ',
    home: '.claude',
    variable: 'CLAUDE_CONFIG_DIR',
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: true,
    hasLoadingLine: true,
    cleanup: { days: 30, setting: '"cleanupPeriodDays": 365' },
  },
  codex: {
    name: 'Codex',
    rulesFile: 'AGENTS.md',
    resume: 'codex resume ',
    home: '.codex',
    variable: 'CODEX_HOME',
    logsRefusals: false,
    logsForgetting: true,
    logsSkills: true,
    hasLoadingLine: false,
  },
  opencode: {
    name: 'OpenCode',
    resume: 'opencode --session ',
    home: '.local/share/opencode',
    variable: 'XDG_DATA_HOME',
    inside: 'opencode',
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false,
  },
  gemini: {
    name: 'Gemini CLI',
    resume: 'gemini --resume ',
    home: '.gemini',
    variable: 'GEMINI_CLI_HOME',
    inside: '.gemini',
    logsRefusals: true,
    logsForgetting: false,
    logsSkills: false,
    hasLoadingLine: false,
    cleanup: { days: 30, setting: '"general": { "sessionRetention": { "maxAge": "365d" } }' },
    fightsNote:
      'Older versions of Gemini CLI save a refusal and a stop in the same way, so we count both as stops.',
  },
  copilot: {
    name: 'Copilot CLI',
    resume: 'copilot --resume=',
    home: '.copilot',
    variable: 'COPILOT_HOME',
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false,
  },
  grok: {
    name: 'Grok Build',
    resume: 'grok --resume ',
    home: '.grok',
    variable: 'GROK_HOME',
    logsRefusals: true,
    logsForgetting: true,
    logsSkills: false,
    hasLoadingLine: false,
  },
} satisfies Record<string, Info>

export type Agent = keyof typeof INFO

export const AGENTS: Record<Agent, Info> = INFO
export const AGENT_IDS = Object.keys(AGENTS) as Agent[]

/** "A", "A and B", or "A, B, and C" */
export const list = (words: string[], last = 'and') =>
  words.length < 3
    ? words.join(` ${last} `)
    : `${words.slice(0, -1).join(', ')}, ${last} ${words.at(-1)}`

/** The settings file of an agent, as people write it. */
export const settingsFile = (agent: Agent) => `~/${AGENTS[agent].home}/settings.json`
export const RULE_WRITERS = AGENT_IDS.filter((id) => AGENTS[id].rulesFile)
export const RULE_FILES = list([...new Set(RULE_WRITERS.map((id) => AGENTS[id].rulesFile!))], 'or')

export const RULE_NAMES = list(
  RULE_WRITERS.map((id) => AGENTS[id].name),
  'or',
)

export const NOT_AFFILIATED =
  'All product names, logos, and trademarks are the property of their respective owners. Their use here is for identification only and does not imply affiliation or endorsement.'

export const ALL_NAMES = list(AGENT_IDS.map((id) => AGENTS[id].name))

export const perAgent = <T>(make: (agent: Agent) => T) =>
  Object.fromEntries(AGENT_IDS.map((id) => [id, make(id)])) as Record<Agent, T>
