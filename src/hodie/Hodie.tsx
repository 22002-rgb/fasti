import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mustToday } from '../../shared/activities'
import { type Range, type Slot, visibleRange } from '../../shared/layout'
import { originOf } from '../../shared/ordo'
import type { Activity, Block } from '../../shared/records'
import { addDays, DAY_END, formatDate, weekday } from '../../shared/time'
import {
  addBlock, applyFromNow, applyTemplate, blockFrom, changeBlock, deleteBlock, placeEarliest, setDone,
} from '../data/blocks'
import { DEFAULT_HOURS, getHours, setHours } from '../data/prefs'
import { change, dayOn } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { Panel, SavedText } from '../ui/fields'
import { ActivityCard, useSaveActivity } from './ActivityCard'
import { DayPanel, type Draft, EditBlock, NewBlock } from './Editor'
import { Timeline } from './Timeline'
import { MustToday, TabsPanel, Tray } from './Tray'
import { type DragMode, type Source, useBlockDrag } from './useBlockDrag'
import { type Mark, MarkPanel, Vota, VowPanel } from './Vota'

const DEFAULT_LENGTH = 60
type Open =
  | { kind: 'new'; draft: Draft }
  | { kind: 'edit' | 'activity' | 'left-off'; id: string }
  | { kind: 'repeat'; id: string; label: string; removed: boolean }
  | { kind: 'mark'; mark: Mark }
  | { kind: 'vow'; id: string | null }
  | { kind: 'day' | 'tabs' | 'vota' }
  | null

function useWide() {
  const query = '(min-width: 900px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

function LeftOff({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const save = useSaveActivity(activity)
  return (
    <Panel title={`${activity.title}: done`} onClose={onClose}>
      <div className="form">
        <SavedText
          label="Where did you leave off? (optional)"
          value={activity.leftOff}
          onSave={(leftOff) => save({ leftOff })}
        />
      </div>
    </Panel>
  )
}

export function Hodie() {
  const { now, date, goDay, run } = useApp()
  const isToday = date === now.date
  const [open, setOpen] = useState<Open>(null)
  const [trayUp, setTrayUp] = useState(false)
  const wide = useWide()
  const pxPerMin = wide ? 16 / 15 : 20 / 15
  const close = () => setOpen(null)
  useEffect(close, [date])

  const loaded = useLiveQuery(async () => ({ date, ...(await dayOn(date)) }), [date])
  const day = loaded?.date === date ? loaded : null
  const blocks = day?.blocks ?? NONE
  const ready = day !== null
  const hours = useLiveQuery(getHours) ?? DEFAULT_HOURS
  const range = visibleRange(hours, blocks, isToday ? now.minute : null)

  const activities = useRows('activities') ?? []
  const tabs = useTabs() ?? []
  const vows = useRows('vows') ?? []
  const checkins = useRows('checkins') ?? []
  const templates = useRows('templates') ?? []
  const live = activities.filter((a) => a.doneAt === null)
  const must = isToday ? mustToday(activities, tabs, blocks, date, now.minute) : []

  // Open on the present: today starts with the now line a third of the way down.
  const timeline = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!ready) return
    const top = timeline.current!.getBoundingClientRect().top + window.scrollY
    const y = isToday ? top + (now.minute - range.from) * pxPerMin - window.innerHeight / 3 : 0
    window.scrollTo(0, Math.max(0, y))
    // Only when a different day appears, not as the clock moves.
  }, [date, ready])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** After a repeated block changes for one day, ask whether the change should carry on. */
  const askRepeat = (b: Block, removed = false) => {
    if (originOf(b.id)) setOpen({ kind: 'repeat', id: b.id, label: b.label, removed })
  }
  const edit = async (b: Block, fields: Partial<Block>, verb: string) => {
    const saved = await run(changeBlock(b, fields, verb))
    if (saved) askRepeat(b)
    return saved
  }
  const drop = async (source: Source, slot: Slot, mode: DragMode) => {
    if (source.startMin === null) {
      const a = live.find((x) => x.id === source.id)
      return a ? run(addBlock(blockFrom(a, date, slot.startMin, slot.lengthMin))) : false
    }
    const b = blocks.find((x) => x.id === source.id)
    return b ? edit(b, slot, mode === 'move' ? 'Moved' : 'Resized') : false
  }
  const dragging = useBlockDrag({ timeline, blocks, range, pxPerMin, onDrop: drop })
  const ghost = dragging.drag?.ghost

  const toggleDone = async (b: Block) => {
    const saved = await run(setDone(b, !b.done))
    if (saved && !b.done && b.activityId) setOpen({ kind: 'left-off', id: b.activityId })
  }
  const pick = (startMin: number, gap: Range) => {
    if (open) return close()
    setTrayUp(false)
    const lengthMin = Math.min(DEFAULT_LENGTH, gap.to - startMin)
    setOpen({ kind: 'new', draft: { startMin, lengthMin, label: '', ink: false } })
  }
  const add = async (draft: Draft) => {
    const fields = { ...draft, label: draft.label.trim(), date, activityId: null, done: false }
    if (await run(addBlock(fields))) close()
  }
  const pickActivity = async (a: Activity, draft: Draft) => {
    const others = blocks.filter((b) => b.startMin > draft.startMin)
    const room = Math.min(DAY_END, ...others.map((b) => b.startMin)) - draft.startMin
    if (await run(addBlock(blockFrom(a, date, draft.startMin, Math.min(a.defaultLength, room))))) close()
  }
  const place = async (a: Activity) => {
    if (await run(placeEarliest(a, date, isToday ? now.minute : range.from, DAY_END))) {
      close()
      setTrayUp(false)
    }
  }

  const editing = open?.kind === 'edit' ? blocks.find((b) => b.id === open.id) : undefined
  const others = blocks.filter((b) => b.id !== editing?.id)
  const shownActivity =
    open?.kind === 'activity' || open?.kind === 'left-off'
      ? activities.find((a) => a.id === open.id)
      : undefined

  const vota = (
    <Vota
      vows={vows}
      checkins={checkins}
      date={date}
      future={date > now.date}
      onMark={(mark) => setOpen({ kind: 'mark', mark })}
      onVow={(id) => setOpen({ kind: 'vow', id })}
    />
  )

  const keeping = vows.filter((v) => v.active)
  const slots = keeping.reduce((n, v) => n + v.times.length, 0)
  const answered = checkins.filter(
    (c) => c.date === date && c.state !== 'blank' && keeping.some((v) => v.id === c.vowId && v.times.includes(c.time)),
  ).length

  const panel = (() => {
    if (!open) return null
    switch (open.kind) {
      case 'new':
        return (
          <NewBlock
            draft={open.draft}
            others={blocks}
            activities={live}
            onChange={(draft) => setOpen({ kind: 'new', draft })}
            onAdd={() => void add(open.draft)}
            onPick={(a) => void pickActivity(a, open.draft)}
            onClose={close}
          />
        )
      case 'edit':
        return (
          editing && (
            <EditBlock
              key={editing.id}
              block={editing}
              others={others}
              activity={activities.find((a) => a.id === editing.activityId)}
              onChange={(fields, verb) => void edit(editing, fields, verb)}
              onDone={() => void toggleDone(editing)}
              onDelete={async () => {
                close()
                if (await run(deleteBlock(editing))) askRepeat(editing, true)
              }}
              onClose={close}
            />
          )
        )
      case 'activity':
        return (
          shownActivity && (
            <ActivityCard
              key={shownActivity.id}
              activity={shownActivity}
              onPlace={shownActivity.doneAt === null ? () => void place(shownActivity) : undefined}
              onClose={close}
            />
          )
        )
      case 'left-off':
        return shownActivity && <LeftOff key={shownActivity.id} activity={shownActivity} onClose={close} />
      case 'repeat': {
        const fromTemplate = originOf(open.id)?.kind === 'template'
        return (
          <Panel title={`${open.label} repeats`} onClose={close}>
            <p>{open.removed ? 'Deleted' : 'Changed'} for {formatDate(date)}. Just this one, or all from now?</p>
            <div className="pair">
              <button type="button" className="primary" onClick={close}>Just this one</button>
              <button
                type="button"
                onClick={() => {
                  close()
                  void run(applyFromNow(open.id, open.removed))
                }}
              >{fromTemplate ? 'Every day using this template' : 'All from now'}</button>
            </div>
          </Panel>
        )
      }
      case 'mark':
        // On the phone the vows are themselves a panel, so go back to them.
        return <MarkPanel mark={open.mark} date={date} onClose={() => (wide ? close() : setOpen({ kind: 'vota' }))} />
      case 'vota':
        return !wide && <Panel title="Today's vows" onClose={close}>{vota}</Panel>
      case 'vow':
        return (
          <VowPanel
            key={open.id}
            vow={vows.find((v) => v.id === open.id) ?? null}
            count={vows.filter((v) => v.active).length}
            onClose={close}
          />
        )
      case 'tabs':
        return <TabsPanel tabs={tabs} activities={activities} onClose={close} />
      case 'day':
        return (
          <DayPanel
            hours={hours}
            templates={templates}
            hasBlocks={blocks.length > 0}
            onHours={(r) => void run(setHours(r))}
            onApply={(t) => {
              close()
              void run(applyTemplate(t.name, t.items, date))
            }}
            onSaveTemplate={(name) =>
              void run(change(`Saved ${name}`, null, (tx) =>
                tx.add('templates', {
                  name,
                  items: blocks.map(({ startMin, lengthMin, label, ink, activityId }) => ({
                    id: crypto.randomUUID(), startMin, lengthMin, label, ink, activityId,
                  })),
                })))}
            onClose={close}
          />
        )
    }
  })()

  return (
    <>
      <header className="bar">
        <h1>{formatDate(date)}</h1>
        <nav aria-label="Day">
          <button type="button" aria-label="Previous day" onClick={() => goDay(addDays(date, -1))}>‹</button>
          <button type="button" disabled={isToday} onClick={() => goDay(now.date)}>Today</button>
          <button type="button" aria-label="Next day" onClick={() => goDay(addDays(date, 1))}>›</button>
          <button type="button" onClick={() => setOpen({ kind: 'day' })}>Options</button>
          {!wide && (
            <button type="button" className="tally" onClick={() => setOpen({ kind: 'vota' })}>
              Vota{slots > 0 && ` ${answered}/${slots}`}
            </button>
          )}
        </nav>
      </header>
      <main className="day" data-panel={panel ? '' : undefined} data-lifting={ghost ? '' : undefined}>
        <div>
          {isToday && weekday(date) === 6 && <p className="line"><a href="#census">Census: look back on the week</a></p>}
          {day && day.clashes.length > 0 && (
            <p className="line" role="alert">
              No room for {day.clashes.map((c) => c.label).join(', ')}: another block is there.
            </p>
          )}
          {ready && (
            <Timeline
              key={date}
              timeline={timeline}
              dragging={dragging}
              blocks={blocks}
              range={range}
              pxPerMin={pxPerMin}
              now={isToday ? now.minute : null}
              past={date < now.date}
              selectedId={editing?.id ?? null}
              draft={open?.kind === 'new' ? open.draft : null}
              onOpen={(id) => {
                setTrayUp(false)
                setOpen({ kind: 'edit', id })
              }}
              onPick={pick}
              onToggleDone={(b) => void toggleDone(b)}
            />
          )}
        </div>
        <aside>
          {panel}
          {wide && vota}
          {wide && <MustToday must={must} today={now.date} onPlace={(a) => void place(a)} />}
          <div className="tray-sheet" data-up={trayUp ? '' : undefined}>
            {!wide && <MustToday must={must} today={now.date} onPlace={(a) => void place(a)} />}
            <button type="button" className="pull" aria-expanded={trayUp} onClick={() => setTrayUp(!trayUp)}>
              Activities
            </button>
            <Tray
              tabs={tabs}
              activities={activities}
              must={must}
              blocked={() => dragging.suppressClick.current}
              onLift={(e, a) =>
                dragging.begin(e, { id: a.id, label: a.title, startMin: null, lengthMin: a.defaultLength }, 'move')}
              onOpen={(a) => setOpen({ kind: 'activity', id: a.id })}
              onPlace={(a) => void place(a)}
              onEditTabs={() => setOpen({ kind: 'tabs' })}
            />
          </div>
        </aside>
      </main>
      {ghost && <div className="ghost" style={{ left: ghost.x, top: ghost.y }}>{ghost.label}</div>}
    </>
  )
}
const NONE: Block[] = []
