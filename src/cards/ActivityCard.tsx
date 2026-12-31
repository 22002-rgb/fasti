import { useLiveQuery } from 'dexie-react-hooks'
import type { ReactNode } from 'react'
import { dueOf, KINDS, padOf, savePad, sessionsOf, starFor, starSays, timesLabel } from '../../shared/activities'
import { isStarred, timesOf } from '../../shared/daily'
import { byId, membersOf } from '../../shared/groups'
import type { Activity, Part, Tables } from '../../shared/records'
import { dayLabel, formatLength } from '../../shared/time'
import { renameActivity, setActivityDone } from '../data/blocks'
import { db } from '../data/db'
import { useDaily } from '../today/useDaily'
import { change } from '../data/store'
import { useApp, useRows, useTabs } from '../ui/app'
import { DeleteButton, Panel, SavedText, Segments, StarButton } from '../ui/fields'
import { Icon } from '../ui/Icon'
import { DayBox, NumberBox } from '../ui/typed'
import { Notes } from '../ui/Notes'
import { Rich } from '../ui/Rich'
import { GroupFields } from './Group'

export function useSaveActivity(a: Activity) {
  const { run } = useApp()
  return (fields: Partial<Tables['activities']>) =>
    void run(change(`Changed ${a.title}`, null, (tx) => tx.patch('activities', a.id, fields)))
}
export function useFinish() {
  const { run, now } = useApp()
  return (a: Activity, done: boolean) => run(setActivityDone(a, done, now.date))
}

export function Tick(p: { label: string; done: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={p.done} aria-label={`${p.label} done`} className="circle" onClick={p.onToggle}>
      <i />
    </button>
  )
}

/** Whether a task is starred now, and how to change that. */
function useStar(a: Activity) {
  const { run, now } = useApp()
  const daily = useDaily()
  const on = !!daily && isStarred(a, daily, now.date)
  const says = on
    ? `Starred ${a.kind === 'routine' ? timesLabel(a.starTimes) : `for ${a.star! <= now.date ? 'today' : dayLabel(a.star!, now.date)}`}`
    : `Star it for ${starSays(a.kind, a.dueDate, now.date)}`
  const toggle = () => void run(change(on ? `${a.title} no longer starred` : `Starred ${a.title}`, null, (tx) =>
    tx.patch('activities', a.id, { star: on ? null : starFor(a.kind, a.dueDate, now.date) })))
  return { on, says, toggle }
}
export function Star({ activity: a }: { activity: Activity }) {
  const { on, says, toggle } = useStar(a)
  return <StarButton title={a.title} on={on} says={says} onPress={toggle} />
}

export const SIGN = { task: 'check', routine: 'repeat', project: 'project' } as const
/**
 * The circle finishes a to-do. A routine or project stays on its list, so it always shows what it is,
 * and beside a day it can be pressed to tick it for that day.
 */
export function Lead({ activity: a, doneToday, onDay }: { activity: Activity; doneToday?: boolean; onDay?: () => void }) {
  const finish = useFinish()
  if (a.kind === 'task' || a.doneAt !== null)
    return <Tick label={a.title} done={a.doneAt !== null} onToggle={() => void finish(a, a.doneAt === null)} />
  const sign = <Icon name={doneToday ? 'check' : SIGN[a.kind]} />
  const label = KINDS.find((k) => k.value === a.kind)!.label
  return onDay ? (
    <button
      type="button" role="checkbox" className="lead" aria-checked={!!doneToday} aria-label={`${a.title} done`}
      title={doneToday ? 'Done for the day' : `${label}. Press once done for the day`} onClick={onDay}
    >{sign}</button>
  ) : <span className="lead" title={doneToday ? 'Done for the day' : label}>{sign}</span>
}

/** What a project has taken so far. */
export function Sessions({ activity: a }: { activity: Activity }) {
  const blocks = useLiveQuery(() => db.blocks.filter((b) => b.activityId === a.id).toArray(), [a.id])
  if (a.kind !== 'project' || !blocks) return null
  const { count, minutes } = sessionsOf(a, blocks)
  return <p className="key">{count ? `${count} ${count === 1 ? 'session' : 'sessions'} so far, ${formatLength(minutes)}` : 'No sessions yet'}</p>
}

/**
 * A task as it stands, for a glance while planning. What is inside it can be ticked: in a block, for
 * that block. The rest is changed in Tasks.
 */
export function TaskView({ activity: a, parts, onTick }: { activity: Activity; parts?: Part[]; onTick?: (part: Part) => void }) {
  const { edit } = useEditTask()
  const phone = useApp().phone
  const activities = useRows('activities') ?? []
  const goal = useRows('campaigns')?.find((c) => c.id === a.campaignId)
  const text = padOf(a)
  const members = parts ? [] : membersOf(a, byId(activities))
  return (
    <div className="task-view">
      {text ? <Rich text={text} /> : !members.length && !parts && <p className="key">No notes yet.</p>}
      {(members.length > 0 || parts) && (
        <ul className="held" aria-label="Tasks inside">
          {parts?.map((p) => (
            <li key={p.id} data-done={p.done ? '' : undefined}><Tick label={p.label} done={p.done} onToggle={() => onTick?.(p)} /><span>{p.label}</span><small>{formatLength(Math.round(p.min))}</small></li>
          ))}
          {members.map((m) => <li key={m.id} data-done={m.doneAt !== null ? '' : undefined}><Lead activity={m} /><span>{m.title}</span></li>)}
        </ul>
      )}
      <Sessions activity={a} />
      {goal && <p className="key"><Icon name="goals" />{goal.title}</p>}
      {!phone && <button type="button" className="quiet" onClick={() => edit(a)}><Icon name="tasks" />Edit in Tasks</button>}
    </div>
  )
}

/** Tasks are only ever changed on the Tasks screen, so editing one goes there first. */
export function useEditTask() {
  const { open } = useApp()
  return {
    edit: (a: Activity) => {
      if (!location.hash.startsWith('#tasks')) location.hash = 'tasks'
      open({ kind: 'activity', id: a.id })
    },
  }
}

export function TaskPeek({ activity: a, onClose }: { activity: Activity; onClose: () => void }) {
  const { now } = useApp()
  const due = dueOf(a)
  return (
    <Panel title={a.title} onClose={onClose}>
      <div className="form">
        {due && <Due date={due} today={now.date} />}
        <TaskView activity={a} />
      </div>
    </Panel>
  )
}

export const Due = ({ date, today }: { date: string; today: string }) => (
  <small data-late={date <= today ? '' : undefined}>{date < today ? `Overdue, ${dayLabel(date, today)}` : dayLabel(date, today)}</small>
)

/** Notes to write freely, the tasks inside, and the goal they serve. */
export function PadFields(p: {
  notes: string
  onNotes: (text: string) => void
  /** The tasks inside it. */
  inside: ReactNode
  goalId: string | null
  onGoal: (id: string | null) => void
}) {
  const goals = (useRows('campaigns') ?? []).filter((c) => c.status === 'active' || c.id === p.goalId)
  return (
    <>
      <div className="pad">
        <Notes label="Notes" value={p.notes} onSave={p.onNotes} />
      </div>
      {p.inside}
      {goals.length > 0 && (
        <Segments
          label="Goal" value={p.goalId ?? ''}
          options={goals.map((c) => ({ value: c.id, label: c.title }))}
          // Pressing the goal it already has takes it off again.
          onChange={(id) => p.onGoal(id === p.goalId ? null : id)}
        />
      )}
    </>
  )
}

/** Where a task is changed. */
export function TaskCard({ activity: a, onClose }: { activity: Activity; onClose: () => void }) {
  const { run } = useApp()
  const save = useSaveActivity(a)
  const finish = useFinish()
  const tabs = useTabs() ?? []
  const done = a.doneAt !== null
  const { now } = useApp()
  const starred = useStar(a).on
  return (
    <Panel title={a.title} onClose={onClose} bare>
      <div className="form">
        <div className="card-title">
          <Lead activity={a} />
          <SavedText label="Title" hideLabel value={a.title} required onSave={(title) => void run(renameActivity(a, title))} />
          {!done && <Star activity={a} />}
        </div>
        <PadFields
          notes={padOf(a)} onNotes={(text) => save(savePad(text))} inside={<GroupFields activity={a} />}
          goalId={a.campaignId} onGoal={(campaignId) => save({ campaignId })}
        />
        <Segments
          label="List" value={a.tabId} options={tabs.map((t) => ({ value: t.id, label: t.name }))}
          onChange={(tabId) => save({ tabId, kind: tabs.find((t) => t.id === tabId)!.kind ?? 'task' })}
        />
        {a.kind !== 'routine' && (
          <div className="pair">
            <DayBox label="Due" value={a.dueDate} optional placeholder="No date" onChange={(dueDate) => save({ dueDate })} />
            <DayBox label="Starred for" value={starred ? a.star! : null} optional placeholder="Not starred" onChange={(star) => save({ star: star && star < now.date ? now.date : star })} />
          </div>
        )}
        {a.kind === 'routine' && (
          <NumberBox
            label="Starred, days a week" hint="7 is every day" most={7} optional placeholder="Not starred" value={starred ? timesOf(a) : null}
            // From today, so that days already gone are not judged by it.
            onChange={(n) => save(n ? { star: now.date, starTimes: n < 7 ? n : null } : { star: null })}
          />
        )}
        <Sessions activity={a} />
        <div className="card-foot">
          {a.kind !== 'task' && !done
            ? <button type="button" onClick={() => { onClose(); void finish(a, true) }}>{a.kind === 'project' ? 'Finish project' : 'Finish for good'}</button>
            : <span />}
          <DeleteButton
            what="task"
            onDelete={() => {
              onClose()
              void run(change(`Deleted ${a.title}`, null, (tx) => tx.remove('activities', a.id)))
            }}
          />
        </div>
      </div>
    </Panel>
  )
}
