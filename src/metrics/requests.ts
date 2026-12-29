/**
 * Finds lasting requests in what a person typed, without AI. Each pattern is one explicit
 * request, and never an action like pushing code.
 */
const KNOWN: [pattern: RegExp, rule: string][] = [
  [
    /^(?:test|check|verify|try) (?:it |this |the changes? )?(?:in (?:a |the )?(?:real )?browser|with playwright)\b/i,
    'Check the changes in a browser.',
  ],
  [
    /^(?:add|write|include) (?:a |some )?(?:regression |unit |integration )?tests?\b/i,
    'Add tests for the change.',
  ],
  [
    /^(?:run (?:the |all |all the )?(?:tests?|test suite|specs?|pytest|rspec)|make sure (?:the |all )?tests pass)\b/i,
    'Run the tests and report any failures.',
  ],
  [
    /^(?:remove (?:the |any )?(?:unnecessary|unused|dead) code|keep (?:it|this) simple|avoid (?:unnecessary )?abstractions)\b/i,
    'Keep the change simple. Remove unnecessary code.',
  ],
  [
    /^(?:show me|send me|take|share) (?:a |the |some )?screenshots?\b/i,
    'Show me a screenshot of the result.',
  ],
  [
    /^(?:review (?:the |your )?(?:diff|changes|code)|do a code review)\b/i,
    'Review the diff for bugs before finishing.',
  ],
  [/^(?:don['’]?t|do not|never) (?:commit|push)\b/i, 'Do not commit or push.'],
  [
    /^(?:give me|make|write|show me|create) (?:a |the )?(?:implementation )?plan\b/i,
    'Show me a plan before editing.',
  ],
]

export const KNOWN_RULES = new Set(KNOWN.map(([, rule]) => rule))

const POLITE = /^(?:please|pls|can you|could you)\s+/i

/** The rule that a sentence asks for, when it is one of the known requests. */
export const ruleFor = (sentence: string) =>
  KNOWN.find(([pattern]) => pattern.test(sentence.replace(POLITE, '')))?.[1]

const ORDER =
  /^(?:(?:please|pls) )?(?:avoid|always|never|do not|don['’]?t|keep|use|make sure|check|verify|test|show|run|remove|add|write)\s+\S+\s+\S+/i

/** A sentence with one of these could hold a secret, a link, or pasted code. */
const UNSAFE = /[<>`]|https?:|\b(?:password|secret|token|api.key)\b/i

export type Request = { text: string; rule?: string }

/**
 * Each sentence that tells the agent how to work. `rule` is set when it is
 * a known request in other words.
 */
export function requestsIn(text: string): Request[] {
  return text.split(/\n+|(?<=[.!?])\s+/).flatMap((line) => {
    const sentence = line.trim().replace(/^[-*] +/, '')
    if (!sentence || sentence.length > 180 || UNSAFE.test(sentence)) return []

    const rule = ruleFor(sentence)

    return rule || ORDER.test(sentence) ? [{ text: sentence, rule }] : []
  })
}
