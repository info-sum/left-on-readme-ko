import { parseArgs } from 'node:util'
import { decode } from '../shared/friend-code.ts'
import { VERSION } from './assets.ts'
import { fail } from './terminal.ts'

const HELP = `Left on README 한국어판 · 내 컴퓨터에서 AI 코딩 기록을 분석합니다.

  npx info-sum/left-on-readme-ko                 올해 결산 열기
  npx info-sum/left-on-readme-ko --year 2026     연도 선택
  npx info-sum/left-on-readme-ko bill            토큰과 예상 비용 확인
  npx info-sum/left-on-readme-ko vs CODE         친구와 비교
  npx info-sum/left-on-readme-ko spinner         Claude Code 로딩 문구 설정
  npx info-sum/left-on-readme-ko spinner off     이전 로딩 문구 복원

옵션
  --yes           로딩 문구 변경을 다시 묻지 않음
  --json          통계만 JSON으로 출력
  --no-open       브라우저 자동 실행 끄기
  --version, --help`

const COMMANDS = ['review', 'bill', 'vs', 'spinner', 'spinner off'] as const

export type Command = (typeof COMMANDS)[number]

export type Options = {
  command: Command

  /** The code of a friend, for `vs`. */
  friend?: string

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

  if (values.year && !/^20\d\d$/.test(values.year)) {
    return fail('Use a year with four digits, for example --year 2025.')
  }

  return {
    command,
    friend: command === 'vs' ? checkedCode(code) : undefined,
    year: values.year ? Number(values.year) : undefined,
    isAgreed: !!values.yes,
    isJson: !!values.json,
    opensBrowser: !values['no-open'],
  }
}

function checkedCode(code?: string): string {
  if (!code) {
    return fail(
      'Add the code of your friend: npx info-sum/left-on-readme-ko vs CODE\nIt is in the message that your friend copied at the end of their chat.',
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
