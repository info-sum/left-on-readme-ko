import type { RefObject } from 'preact'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { type YearFacts, yearFacts } from '../../src/reports/facts.ts'
import type { Report } from '../../src/reports/review.ts'
import type { Year } from '../../src/reports/year.ts'
import { AGENTS } from '../../src/shared/agents.ts'
import { INBOX } from '../chat/script.tsx'
import type { Box } from '../drawing/canvas.ts'
import { download, makeCardFile } from '../share/files.ts'
import { Player } from '../share/player.tsx'
import { dayName } from './dates.ts'
import { Plans } from './plans.tsx'
import { calendar } from './shapes/calendar.ts'
import { centerOf, type Point } from './shapes/geometry.ts'
import type { Shape } from './shapes/shapes.ts'
import { useNavigation } from './use-navigation.ts'
import { useStage } from './use-stage.ts'
import { yearReel } from './year-reel.ts'
import { type Scene, scenesFor } from './year-scenes.tsx'
import { titleText } from './year-shots.ts'
import './styles/year.css'

const CALENDARS: Shape[] = ['calendar', 'streak', 'gap']

type YearPageProps = {
  year: Year
  report: Report
  onLeave?: (question?: string) => void
}

export function YearPage({ year, report, onLeave }: YearPageProps) {
  const facts = useMemo(() => yearFacts(year), [year])
  const reel = useMemo(() => yearReel(facts), [facts])
  const [playerFrom, setPlayerFrom] = useState<Element>()
  const [areNamesShown, setNamesShown] = useState(false)

  const scenes = useMemo(
    () =>
      scenesFor({
        year,
        areNamesShown,
        share: (
          <Share
            onWatch={setPlayerFrom}
            onSave={async () => {
              const file = await makeCardFile(reel)
              download(file, file.name)
            }}
          />
        ),
        plans: <Plans year={year} report={report} onOpenInbox={() => onLeave?.(INBOX)} />,
      }),
    [year, report, areNamesShown],
  )

  const [index, setIndex] = useState(() => indexFromAddress(scenes))
  const scene = scenes[index]!
  const { canvas, stage, box, nextOrigin } = useStage(facts, scene)
  const text = useRef<HTMLDivElement>(null)
  const hover = useDayUnderPointer(facts, scene, box)

  const go = (to: number, from?: Point) => {
    if (to < 0 || to >= scenes.length || to === index) return

    nextOrigin.current = from
    setNamesShown(false)
    setIndex(to)
  }

  const goFrom = (to: number) => (event: MouseEvent) => {
    const { x, y, width: w, height: h } = (event.currentTarget as Element).getBoundingClientRect()
    go(to, centerOf({ x, y, w, h }))
  }

  const { startSwipe, endSwipe } = useNavigation({
    index,
    length: scenes.length,
    onGo: go,
    onLeave,
  })

  useLayoutEffect(() => {
    history.replaceState(null, '', index ? `#year-${scene.id}` : '#year')
    text.current!.scrollTo(0, 0)
  }, [index])

  const { ground, paint } = scene.look

  return (
    <main
      class="year"
      lang="ko"
      data-scene={scene.id}
      style={{ '--ground': ground, '--ink': paint.ink, '--pop': paint.accent }}
      onPointerDown={(event) => {
        startSwipe(event)
        hover.update(event)
      }}
      onPointerMove={hover.update}
      onPointerLeave={hover.clear}
      onPointerUp={endSwipe}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <header>
        <ol class="steps" aria-label="결산 항목">
          {scenes.map(({ id, title }, i) => (
            <li key={id}>
              <button
                aria-label={`${i + 1}/${scenes.length}: ${titleText(title)}`}
                aria-current={i === index ? 'step' : undefined}
                data-done={i <= index}
                onClick={goFrom(i)}
              />
            </li>
          ))}
        </ol>
        <p>
          {year.year}년 AI 코딩 결산
          {report.demo && (
            <>
              {' '}
              · 데모<span class="wide"> (예시 데이터)</span>
            </>
          )}
        </p>
        {onLeave && (
          <button class="leave" onClick={() => onLeave()}>
            대화 분석(영문)
          </button>
        )}
      </header>
      <div class="scene">
        <SceneText
          key={scene.id}
          box={text}
          scene={scene}
          areNamesShown={areNamesShown}
          onToggleNames={() => setNamesShown(!areNamesShown)}
        />
        <div class="stage" ref={stage} />
      </div>
      {hover.day !== undefined && <DayNote year={year} day={hover.day} box={box.current} />}
      <footer>
        <button class="back" onClick={goFrom(index - 1)} disabled={index === 0} aria-label="이전">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14.5 6l-6 6 6 6" />
          </svg>
        </button>
        {index === scenes.length - 1 ? (
          <button class="on" onClick={onLeave ? () => onLeave() : goFrom(0)}>
            {onLeave ? '대화 분석 보기(영문)' : '다시 보기'}
          </button>
        ) : (
          <button class="on" onClick={goFrom(index + 1)}>
            {index === 0 ? '결산 시작' : '다음'}
          </button>
        )}
        <p class="hint">화살표 키로도 넘길 수 있어요</p>
      </footer>
      {playerFrom && (
        <Player reel={reel} from={playerFrom} onClose={() => setPlayerFrom(undefined)} />
      )}
    </main>
  )
}

function indexFromAddress(scenes: Scene[]): number {
  const index = scenes.findIndex(({ id }) => `#year-${id}` === location.hash)
  return Math.max(0, index)
}

type SceneTextProps = {
  box: RefObject<HTMLDivElement | null>
  scene: Scene
  areNamesShown: boolean
  onToggleNames: () => void
}

const SceneText = ({ box, scene, areNamesShown, onToggleNames }: SceneTextProps) => {
  const { title, body, hidden, note } = scene

  return (
    <div class="telling" ref={box} aria-live="polite">
      <h1 data-size={sizeOf(title.big)}>
        {title.before && <span class="line">{title.before} </span>}
        <span class="big">
          <span>
            {title.big}
            {title.after && <small>{title.after}</small>}
          </span>
        </span>
      </h1>
      <div class="body">{body}</div>
      {hidden && (
        <button class="names" aria-pressed={areNamesShown} onClick={onToggleNames}>
          {hidden} {areNamesShown ? '숨기기' : '보기'}
        </button>
      )}
      {note && <p class="note">{note}</p>}
    </div>
  )
}

function sizeOf(text: string): 'short' | 'middle' | 'long' {
  if (text.length > 9) return 'long'
  return text.length > 5 ? 'middle' : 'short'
}

function useDayUnderPointer(facts: YearFacts, { id, shape }: Scene, box: RefObject<Box>) {
  const [day, setDay] = useState<number>()
  const clear = () => setDay(undefined)

  useLayoutEffect(clear, [id])

  const update = ({ type, pointerType, clientX, clientY }: PointerEvent) => {
    if (!CALENDARS.includes(shape)) return
    if (pointerType === 'touch' && type !== 'pointerdown') return

    const { cell, days } = calendar(facts, box.current!)

    const found = days.findIndex(
      ({ x, y }) => Math.abs(x - clientX) <= cell / 2 && Math.abs(y - clientY) <= cell / 2,
    )

    setDay(found < 0 || found > facts.today ? undefined : found)
  }

  return { day, update, clear }
}

function DayNote({ year, day, box }: { year: Year; day: number; box: Box }) {
  const { x, y } = calendar(year, box).days[day]!
  const messages = year.days[day]!
  const mainAgent = year.agents[year.main[day]!]

  return (
    <p class="spot" style={{ left: `${x}px`, top: `${y}px` }}>
      <b>{dayName(year.year, day)}</b>{' '}
      {mainAgent ? `메시지 ${messages}개 · 주로 ${AGENTS[mainAgent.agent].name}` : '활동 없음'}
    </p>
  )
}

type ShareProps = { onWatch: (from: Element) => void; onSave: () => Promise<void> }

function Share({ onWatch, onSave }: ShareProps) {
  const [note, setNote] = useState('')

  const save = () =>
    onSave().then(
      () => setNote('다운로드 폴더에 저장했어요.'),
      () => setNote('이 브라우저에서는 이미지를 만들지 못했어요.'),
    )

  return (
    <div class="keep">
      <button class="filled" onClick={(event) => onWatch(event.currentTarget)}>
        영상 보기(영문)
      </button>
      <button onClick={save}>이미지 저장(영문)</button>
      <p role="status">{note}</p>
    </div>
  )
}
