import type { ComponentChildren } from 'preact'
import type { Year } from '../../src/reports/year.ts'
import { AGENTS, type Agent } from '../../src/shared/agents.ts'
import { present, sum } from '../../src/shared/collections.ts'
import { count } from '../../src/shared/format.ts'
import { longDayName, monthsName, stretchName } from './dates.ts'
import type { Picture } from './draw-scene.ts'
import { LOOKS, lookOf } from './looks.ts'
import { peakHour, type Title } from './year-shots.ts'

export type Scene = Picture & {
  id: string
  title: Title
  body: ComponentChildren
  note?: string
  hidden?: string
}

type Story = {
  year: Year
  names: string
  areNamesShown: boolean
  partialNote?: string
}

type ScenesProps = {
  year: Year
  areNamesShown: boolean
  share: ComponentChildren
  plans: ComponentChildren
}

const WORDS_ON_PAGE = 250

const ENOUGH = { streak: 3, gap: 4, busiest: 5, checked: 50, corrections: 5, repeats: 10, usd: 1 }

export function scenesFor({ year, areNamesShown, share, plans }: ScenesProps): Scene[] {
  const story: Story = {
    year,
    names: year.agents.map(({ agent }) => nameOf(agent)).join(', '),
    areNamesShown,
    partialNote: partialNoteFor(year),
  }

  const { words, streak, gap, busiest, agents, projects, said, price } = year

  return present([
    coverScene(story),
    daysScene(story),
    words > 0 && wordsScene(story),
    streak.days >= ENOUGH.streak && streakScene(story),
    gap && gap.days >= ENOUGH.gap && gapScene(story, gap),
    busiest.prompts >= ENOUGH.busiest && busiestScene(story),
    clockScene(story),
    agents.length > 1 && agentsScene(story),
    projects.count > 1 && foldersScene(story),
    said.checked >= ENOUGH.checked && mannersScene(story),
    said.corrections >= ENOUGH.corrections && correctionsScene(story),
    repeatsScene(story),
    price && price.usd >= ENOUGH.usd && priceScene(story, price),
    labelScene(story, share),
    {
      id: 'next',
      shape: 'next',
      look: LOOKS.leaf,
      title: { before: `${year.year + 1}년에는`, big: '이렇게 해봐요' },
      body: plans,
    },
  ])
}

const nameOf = (agent: Agent) => AGENTS[agent].name

function bigPercent(part: number, whole: number): string {
  const share = (100 * part) / Math.max(1, whole)
  return `${share >= 10 ? Math.round(share) : Math.round(share * 10) / 10}%`
}

/** The browser can be in another time zone than the program that counted. */
const localDay = ({ zone }: Year, at: number) =>
  new Date(at).toLocaleDateString('ko-KR', { day: 'numeric', month: 'long', timeZone: zone })

const localClock = ({ zone }: Year, at: number) =>
  new Date(at).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  })

function partialNoteFor({ partial }: Year): string | undefined {
  if (!partial.length) return
  return `${partial.map(nameOf).join(', ')}의 경우 저장된 대화만 집계했어요.`
}

function dotNote(messages: number, days: number): string | undefined {
  const each = Math.round(messages / days)
  return each > 1 ? `점 하나는 메시지 약 ${count(each)}개예요.` : undefined
}

/** A name that a screenshot must not show by accident. */
const Private = ({ text, isShown }: { text: string; isShown: boolean }) =>
  isShown ? (
    <b>{text}</b>
  ) : (
    <b class="veil" role="img" aria-label="개인정보 숨김">
      {text.replace(/\S/g, 'x')}
    </b>
  )

const coverScene = ({ year, names, partialNote }: Story): Scene => ({
  id: 'cover',
  shape: 'digits',
  look: LOOKS.sun,
  title: { big: '나의 AI 코딩 결산' },
  body: (
    <p>
      {localDay(year, year.since)}부터 {localDay(year, year.until)}까지 남아 있는 기록입니다.
      <br />
      {names}
    </p>
  ),
  note: partialNote,
})

const daysScene = ({ year }: Story): Scene => {
  return {
    id: 'days',
    shape: 'calendar',
    look: LOOKS.sky,
    title: {
      before: '올해 코딩 AI를 사용한 날',
      big: count(year.active),
      after: '일',
    },
    body: (
      <p>
        {year.chats > 0 && <>대화 {count(year.chats)}개에서 </>}메시지 {count(year.prompts)}개를
        보냈어요.
        <br />
        메시지를 많이 보낸 날일수록 점이 커요.
      </p>
    ),
  }
}

const wordsScene = ({ year: { words } }: Story): Scene => ({
  id: 'words',
  shape: 'page',
  look: LOOKS.paper,
  title: { before: '직접 입력한 단어 수', big: count(words), after: '개' },
  body: (
    <p>
      한 쪽에 {WORDS_ON_PAGE}단어씩 담으면 약{' '}
      {count(Math.max(1, Math.round(words / WORDS_ON_PAGE)))}쪽 분량이에요.
    </p>
  ),
  note: '명령어와 길게 붙여 넣은 글은 제외했어요.',
})

const streakScene = ({ year: { year, streak } }: Story): Scene => ({
  id: 'streak',
  shape: 'streak',
  look: LOOKS.leaf,
  title: { before: '가장 오래 연속으로 사용한 기간', big: count(streak.days), after: '일 연속' },
  body: (
    <p>
      {stretchName(year, streak)}
      <br />
      하루도 빠짐없이 메시지를 보냈어요.
    </p>
  ),
})

const gapScene = ({ year: { year } }: Story, gap: NonNullable<Year['gap']>): Scene => ({
  id: 'gap',
  shape: 'gap',
  look: LOOKS.blush,
  title: { before: '가장 길었던 휴식', big: count(gap.days), after: '일' },
  body: <p>{stretchName(year, gap)} 사이에는 메시지를 보내지 않았어요.</p>,
})

const busiestScene = ({ year: { year, busiest, prompts, active } }: Story): Scene => ({
  id: 'busiest',
  shape: 'busiest',
  look: LOOKS.coral,
  title: { before: '하루에 가장 많이 보낸 메시지', big: count(busiest.prompts), after: '개' },
  body: (
    <p>
      {longDayName(year, busiest.day)}에 세운 기록이에요.
      <br />
      사용한 날만 보면 하루 평균 {count(Math.round(prompts / active))}개를 보냈어요.
    </p>
  ),
})

const clockScene = ({ year }: Story): Scene => {
  const { hours, prompts, length, late } = year

  return {
    id: 'clock',
    shape: 'clock',
    look: LOOKS.night,
    title: { before: '가장 자주 메시지를 보낸 시간대', big: peakHour(hours) },
    body: late.latest ? (
      <p>
        자정부터 새벽 5시 전까지 보낸 메시지는 {count(late.prompts)}개예요.
        <br />
        가장 늦게까지 쓴 날은 {localDay(year, late.latest)} {localClock(year, late.latest)}였어요.
      </p>
    ) : (
      <p>자정부터 새벽 5시까지는 메시지를 보내지 않았어요.</p>
    ),
    note: dotNote(prompts, length),
  }
}

function agentsScene({ year, partialNote }: Story): Scene {
  const { agents, eras } = year
  const changes = Math.max(0, eras.length - 1)

  const rows = changes
    ? eras.map(({ agent, from, to }) => ({ key: from, agent, note: monthsName(from, to) }))
    : agents.map(({ agent, prompts }) => ({
        key: agent,
        agent,
        note: `메시지 ${count(prompts)}개`,
      }))

  const { paint } = LOOKS.dusk
  const colorOf = (agent: Agent) => paint.agents[agents.findIndex((a) => a.agent === agent)]

  return {
    id: 'agents',
    shape: 'agents',
    look: LOOKS.dusk,
    title: agentsTitle(changes, nameOf(agents[0]!.agent)),
    body: (
      <>
        <ol class="eras">
          {rows.map(({ key, agent, note }) => (
            <li key={key}>
              <i style={{ background: colorOf(agent) }} />
              <b>{nameOf(agent)}</b>
              <span>{note}</span>
            </li>
          ))}
        </ol>
        <p>{agentsComment(changes)}</p>
      </>
    ),
    note: partialNote,
  }
}

function agentsTitle(changes: number, name: string): Title {
  if (!changes) return { before: '가장 자주 쓴 도구', big: name }
  return { before: '주로 쓰는 도구가 바뀐 횟수', big: count(changes), after: '회' }
}
function agentsComment(changes: number): string {
  return changes
    ? '월별로 메시지를 가장 많이 보낸 도구예요.'
    : '도구별로 보낸 메시지 수를 비교했어요.'
}

function foldersScene({ year, areNamesShown }: Story): Scene | undefined {
  const { projects, agents } = year
  const [biggest] = projects.top
  if (!biggest) return

  const known = projects.top.map((project) => project.prompts)
  const others = projects.all - sum(known)
  const name = (text: string) => <Private text={text} isShown={areNamesShown} />
  const { left } = projects

  return {
    id: 'folders',
    hidden: '폴더명',
    shape: 'folders',
    look: LOOKS.sea,
    extra: { shares: others > 0 ? [...known, others] : known },
    title: { before: '작업한 폴더', big: count(projects.count), after: '개' },
    body: (
      <p>
        폴더를 확인할 수 있는 메시지 중 {bigPercent(biggest.prompts, projects.all)}가{' '}
        {name(biggest.name)} 폴더에서 나왔어요.{' '}
        {left.length > 0 && <>60일 이상 뜸했던 폴더는 {count(left.length)}개예요.</>}
      </p>
    ),
    note: agents.some(({ agent }) => agent === 'codex')
      ? 'Codex 폴더 정보는 저장된 대화에서만 확인할 수 있어요.'
      : undefined,
  }
}

function mannersScene({ year: { said, length } }: Story): Scene {
  const { nice, swear, checked } = said

  return {
    id: 'manners',
    shape: 'share',
    look: LOOKS.rose,
    extra: { shares: [nice / checked, swear / checked] },
    title: {
      before: '영어로 부탁이나 감사를 표현한 비율',
      big: bigPercent(nice, checked),
    },
    body: (
      <p>
        <i class="key pop" />
        부탁이나 감사 표현 {count(nice)}개　
        <i class="key" />
        욕설 {count(swear)}개<br />
        영어 표현만 세므로 한국어 말투는 반영되지 않아요.
      </p>
    ),
    note: dotNote(checked, length),
  }
}

function correctionsScene({ year }: Story): Scene {
  const { said, length } = year
  const { corrections, goAheads, checked } = said

  return {
    id: 'no',
    shape: 'share',
    look: LOOKS.paper,
    extra: { shares: [corrections / checked, goAheads / checked] },
    title: { before: '영어로 정정한 메시지', big: count(corrections), after: '개' },
    body: (
      <p>
        <i class="key pop" />
        no, wait, actually 등으로 시작한 메시지예요.
        <br />
        yes, continue 등으로 짧게 승인한 메시지는 {count(goAheads)}개였어요.
      </p>
    ),
    note: dotNote(checked, length),
  }
}

/**
 * People take pictures of these screens, so a message stands on one only
 * when it is a common short word.
 */
const COMMON_WORDS =
  /^(?:yes|yep|yeah|no|nope|ok|okay|sure|go|go ahead|go on|do it|yes please|continue|proceed|keep going|sounds good|lgtm|try again|again|retry|next|stop|wait|undo|why|thanks|thank you|please|push|commit|ship it|fix it|hi|hello|hey)$/

function repeatsScene({ year: { said }, areNamesShown }: Story): Scene | undefined {
  const [most, ...others] = said.repeated
  if (!most || most.count < ENOUGH.repeats) return

  const isCommon = COMMON_WORDS.test(most.text)
  const runnersUp = others.slice(0, 3).filter(({ text }) => COMMON_WORDS.test(text))

  return {
    id: 'again',
    hidden: isCommon ? undefined : '반복한 문구',
    shape: 'word',
    look: LOOKS.blush,
    extra: { word: isCommon ? most.text : `${count(most.count)}×` },
    title: {
      before:
        isCommon || areNamesShown ? `‘${most.text}’ 입력 횟수` : '가장 많이 반복한 짧은 메시지',
      big: count(most.count),
      after: '회',
    },
    body: (
      <p>
        {!isCommon && !areNamesShown
          ? '내용은 가려 뒀어요. 아래 버튼으로 확인하세요.'
          : '올해 가장 자주 보낸 짧은 메시지예요.'}
        {runnersUp.length > 0 && (
          <>
            <br />
            {runnersUp.map(({ text, count: times }) => `${text} ${count(times)}회`).join(', ')}
          </>
        )}
      </p>
    ),
  }
}

function priceScene({ year }: Story, price: NonNullable<Year['price']>): Scene {
  const { usd, tokens, cached, priced, since } = price
  const missing = priced < tokens ? ' 단가가 없는 토큰은 금액에서 뺐어요.' : ''

  return {
    id: 'price',
    shape: 'pile',
    look: LOOKS.sky,
    title: {
      before: 'API 요금으로 환산한 예상 비용',
      big: `$${count(Math.round(usd))}${priced < tokens ? '+' : ''}`,
    },
    body: (
      <p>
        {tokens >= 1e8
          ? `약 ${(tokens / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억`
          : count(tokens)}{' '}
        토큰 중 {bigPercent(cached, tokens)}는 캐시에서 다시 읽은 토큰이에요.
      </p>
    ),
    note: `실제 결제액이 아닙니다. ${localDay(year, since)}부터 남아 있는 대화와 하위 에이전트 사용량을 합산했어요.${missing}`,
  }
}

const TYPES_KO: Record<Year['label']['type'], [string, string]> = {
  'Sweet talker': ['다정한 말투', '영어로 부탁하거나 감사한 메시지가 6% 이상이에요.'],
  'Hot-headed': ['다혈질', '영어 욕설이 들어간 메시지가 1% 이상이에요.'],
  'Mixed signals': ['다시 묻는 편', '이해가 안 된다는 영어 표현이 1% 이상이에요.'],
  'Night owl': ['올빼미형', '자정부터 새벽 5시 사이에 메시지의 15% 이상을 보냈어요.'],
  'Broken record': ['반복형', '같은 짧은 문구가 전체의 6% 이상이에요.'],
  Ghost: ['잠수형', '끝난 대화의 10% 이상이 질문으로 끝났어요.'],
  'Control freak': ['꼼꼼한 감독', '대화 두 번에 세 번 이상 멈추거나 거절했어요.'],
  'Dry texter': ['단답형', '메시지 길이의 중앙값이 8단어 이하예요.'],
  Oversharer: ['장문형', '메시지 길이의 중앙값이 20단어 이상이에요.'],
  'Low drama': ['무난한 편', '두드러지는 습관은 없었어요.'],
  'Just met': ['알아가는 중', '아직 기록이 많지 않아요.'],
}
const labelScene = ({ year: { label } }: Story, share: ComponentChildren): Scene => ({
  id: 'label',
  shape: 'ring',
  look: lookOf(label.type),
  title: { before: '올해 나의 대화 습관', big: TYPES_KO[label.type][0] },
  body: (
    <>
      <p>{TYPES_KO[label.type][1]} 재미로만 봐 주세요.</p>
      {share}
    </>
  ),
})
