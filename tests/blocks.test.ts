import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { addBlock as add, type BlockFields, changeBlock as changeB, deleteBlock as deleteB } from '../src/data/blocks'
import { db } from '../src/data/db'
import { blocksOn, undo, type UndoStep } from '../src/data/store'
import { nearestFit, overlaps, resize } from '../shared/layout'

const DATE = '2026-12-29'
const fields = (startMin: number, lengthMin: number, label = 'Read'): BlockFields => ({
  date: DATE, startMin, lengthMin, label, activityId: null, ink: false, done: false,
})
beforeEach(() => db.blocks.clear())
const addBlock = async (f: BlockFields) => {
  const step = (await add(f))!
  return { ...step, id: step.restore[0].id }
}
const get = async (id: string) => (await blocksOn(DATE)).find((b) => b.id === id)!
const changeBlock = async (id: string, f: Partial<BlockFields>, verb: string) => changeB(await get(id), f, verb)
const deleteBlock = async (id: string) => deleteB(await get(id))

it('refuses overlaps and times outside the day', async () => {
  await addBlock(fields(600, 60))
  await expect(addBlock(fields(630, 60))).rejects.toThrow('already there')
  await expect(addBlock(fields(285, 30))).rejects.toThrow()
  await expect(addBlock(fields(607, 30))).rejects.toThrow()
  await addBlock(fields(660, 60))
  expect(await blocksOn(DATE)).toHaveLength(2)
})

it('lets only one of two simultaneous adds win', async () => {
  const r = await Promise.allSettled([addBlock(fields(600, 60)), addBlock(fields(615, 60))])
  expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected'])
})

it('undoes add, change and delete', async () => {
  const added = await addBlock(fields(600, 60))
  const moved = await changeBlock(added.id, { startMin: 900 }, 'Moved')
  const gone = await deleteBlock(added.id)
  expect(await blocksOn(DATE)).toHaveLength(0)
  await undo(gone!)
  expect((await blocksOn(DATE))[0].startMin).toBe(900)
  await undo(moved!)
  expect((await blocksOn(DATE))[0].startMin).toBe(600)
  await undo(added)
  expect(await blocksOn(DATE)).toHaveLength(0)
})

it('reports nothing to undo when nothing changed', async () => {
  const { id } = await addBlock(fields(600, 60))
  expect(await changeBlock(id, { startMin: 600 }, 'Moved')).toBeNull()
})

it('never overlaps across random edits, and undoes back to empty', async () => {
  let seed = 7
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const steps: UndoStep[] = []
  for (let i = 0; i < 300; i++) {
    const all = await blocksOn(DATE)
    const pick = all[rand(all.length || 1)]
    const others = all.filter((b) => b !== pick)
    const at = 200 + rand(1700)
    const op = rand(8)
    let step: UndoStep | null = null
    if (op < 3 || !pick) {
      const lengthMin = 15 * (1 + rand(12))
      const start = nearestFit(all, at, lengthMin)
      if (start !== null) step = await addBlock(fields(start, lengthMin))
    } else if (op < 5) {
      const start = nearestFit(others, at, pick.lengthMin)
      expect(start).not.toBeNull()
      step = await changeBlock(pick.id, { startMin: start! }, 'Moved')
    } else if (op < 7) {
      step = await changeBlock(pick.id, resize(others, pick, op === 5 ? 'start' : 'end', at), 'Resized')
    } else step = await deleteBlock(pick.id)
    if (step) steps.push(step)
    const now = await blocksOn(DATE)
    for (const a of now) for (const b of now) if (a.id < b.id) expect(overlaps(a, b)).toBe(false)
  }
  expect(steps.length).toBeGreaterThan(150)
  while (steps.length) await undo(steps.pop()!)
  expect(await blocksOn(DATE)).toHaveLength(0)
})
