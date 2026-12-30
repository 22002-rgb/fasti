import {
  anchors, coveredRules, type DayRule, dayTypesOf, type Every, isHoliday, PICK, ruleLabel, ruleOn, RULE, typeOn,
} from '../../shared/daytypes'
import { originOf } from '../../shared/ordo'
import type { PlanItem, Template } from '../../shared/records'
import { addDays } from '../../shared/time'
import { db } from './db'
import { change, loadPlan, type Tx } from './store'

const HUES = 6
export const newType = (name: string, items: PlanItem[] = [], id: string = crypto.randomUUID()) =>
  change(`Added ${name}`, null, async (tx) => {
    const used = (await db.templates.filter((t) => t.deletedAt === null).toArray()).map((t) => t.hue ?? 0)
    const hue = Array.from({ length: HUES }, (_, h) => h).sort((a, b) => used.filter((u) => u === a).length - used.filter((u) => u === b).length)[0]
    await tx.add('templates', { name, items, hue }, id)
  })
export const copyItems = (items: Omit<PlanItem, 'id'>[]): PlanItem[] =>
  items.map(({ startMin, lengthMin, label, activityId, remind }) => ({ id: crypto.randomUUID(), startMin, lengthMin, label, activityId, remind }))

/** Blocks changed by hand for a type of day that no longer falls there go with it, unless finished. */
async function tidy(tx: Tx, today: string) {
  const plan = await loadPlan()
  const changed = await db.blocks.where('date').aboveOrEqual(today)
    .filter((b) => b.deletedAt === null && !b.done && originOf(b.id)?.kind === 'type').toArray()
  for (const b of changed) {
    const type = plan.templates.find((t) => t.deletedAt === null && t.id === typeOn(b.date, plan.types, plan.events))
    // Void, so that if the type comes back its block does too.
    if (!type?.items.some((i) => i.id === originOf(b.id)!.itemId)) await tx.patch('blocks', b.id, { deletedAt: Date.now(), void: true })
  }
}

const loadTypes = async () => dayTypesOf(await db.prefs.toArray())
const saveRule = (tx: Tx, rule: DayRule) => tx.put('prefs', RULE + rule.id, { value: rule })
/** What a rule did before today stays. One that had not begun goes altogether. */
const stop = (tx: Tx, rule: DayRule, today: string) =>
  rule.dates.some((d) => d < today) ? saveRule(tx, { ...rule, until: addDays(today, -1) }) : tx.remove('prefs', RULE + rule.id)

/** Makes days a type, just this once, or every so often from then on. An empty type is a plain day. */
export const setDays = (dates: string[], type: Template | null, every: Every | null, until: string | null, today: string) => {
  const what = type?.name ?? 'Plain'
  const typeId = type?.id ?? ''
  const label = every ? ruleLabel({ ...every, dates: anchors(dates, every) }) : dates.length === 1 ? '1 day' : `${dates.length} days`
  return change(`${what}: ${label.toLowerCase().replace(/\b(mon|tue|wed|thu|fri|sat|sun)\b/g, (d) => d[0].toUpperCase() + d.slice(1))}`, null, async (tx) => {
    const { rules, picks } = await loadTypes()
    if (every) {
      const events = await db.events.toArray()
      for (const d of dates)
        // A holiday pauses what comes round, but not a day picked by hand.
        if (isHoliday(d, events)) await tx.put('prefs', PICK + d, { value: typeId })
        else if (picks.has(d)) await tx.remove('prefs', PICK + d)
      await saveRule(tx, { id: crypto.randomUUID(), typeId, ...every, dates: anchors(dates, every), until, made: Date.now() })
      for (const r of coveredRules((await loadTypes()).rules, today)) await stop(tx, r, today)
    } else {
      for (const d of dates)
        // Nothing to note if that is what the day would be anyway.
        if ((ruleOn(d, rules)?.typeId ?? '') === typeId && picks.has(d)) await tx.remove('prefs', PICK + d)
        else await tx.put('prefs', PICK + d, { value: typeId })
    }
    await tidy(tx, today)
  })
}

export const endRule = (rule: DayRule, today: string) =>
  change(`Stopped: ${ruleLabel(rule)}`, null, async (tx) => {
    await stop(tx, rule, today)
    await tidy(tx, today)
  })
export const setRuleEnd = (rule: DayRule, until: string | null, today: string) =>
  change(`Changed: ${ruleLabel(rule)}`, null, async (tx) => {
    await saveRule(tx, { ...rule, until })
    await tidy(tx, today)
  })

export const saveType = (t: Template, fields: Partial<Template>, today: string, message = `Changed ${fields.name ?? t.name}`) =>
  change(message, null, async (tx) => {
    await tx.patch('templates', t.id, fields)
    if (fields.items) await tidy(tx, today)
  })
export const deleteType = (t: Template, today: string) =>
  change(`Deleted ${t.name}`, null, async (tx) => {
    await tx.remove('templates', t.id)
    const { rules, picks } = await loadTypes()
    for (const r of rules) if (r.typeId === t.id) await tx.remove('prefs', RULE + r.id)
    for (const [date, id] of picks) if (id === t.id) await tx.remove('prefs', PICK + date)
    await tidy(tx, today)
  })
