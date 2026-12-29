import { describe, expect, it } from 'vitest'
import { gaps, nearestFit, squeezeIn, stretch, visibleRange } from '../shared/layout'
import { addDays, fastiNow, formatDate, formatLength, formatTime } from '../shared/time'

const slot = (startMin: number, lengthMin: number) => ({ startMin, lengthMin })

describe('the Fasti day', () => {
  it('ends at 5am', () => {
    expect(fastiNow(new Date(2026, 11, 30, 4, 59))).toEqual({ date: '2026-12-29', minute: 1739 })
    expect(fastiNow(new Date(2026, 11, 30, 5, 0))).toEqual({ date: '2026-12-30', minute: 300 })
    expect(fastiNow(new Date(2027, 0, 1, 1, 0)).date).toBe('2026-12-31')
  })
  it('steps across months and leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
  })
  it('formats dates, times and lengths', () => {
    expect(formatDate('2026-12-29')).toBe('Tuesday 29 December')
    expect([360, 720, 765, 1440, 1500].map(formatTime)).toEqual(['6am', '12pm', '12:45pm', '12am', '1am'])
    expect([15, 60, 210].map(formatLength)).toEqual(['15m', '1h', '3h 30m'])
  })
})

describe('gaps', () => {
  it('lists open time around blocks in any order', () => {
    const r = { from: 360, to: 720 }
    expect(gaps([slot(600, 60), slot(360, 60)], r)).toEqual([
      { from: 420, to: 600 },
      { from: 660, to: 720 },
    ])
    expect(gaps([slot(360, 360)], r)).toEqual([])
    expect(gaps([], r)).toEqual([r])
  })
})

describe('nearestFit', () => {
  it('snaps to 15 minutes', () => {
    expect(nearestFit([], 607, 60)).toBe(600)
    expect(nearestFit([], 608, 60)).toBe(615)
  })
  it('slides to the closest gap that holds the whole block', () => {
    const day = [slot(600, 60), slot(690, 60)]
    expect(nearestFit(day, 610, 60)).toBe(540)
    expect(nearestFit(day, 655, 30)).toBe(660)
    expect(nearestFit(day, 700, 60)).toBe(750)
  })
  it('returns null when nothing fits', () => {
    expect(nearestFit([slot(300, 1440)], 600, 15)).toBeNull()
    expect(nearestFit([slot(400, 1200)], 600, 180)).toBeNull()
  })
  it('stays inside the day', () => {
    expect(nearestFit([], 0, 60)).toBe(300)
    expect(nearestFit([], 5000, 60)).toBe(1680)
  })
})

describe('blocks that touch', () => {
  const at = (id: string, startMin: number, lengthMin: number, more = {}) => ({ id, startMin, lengthMin, ...more })
  const me = slot(600, 60)
  const next = at('n', 660, 60)
  it('share the edge between them as one grows', () => {
    expect(stretch([next], me, 'end', 690)).toEqual({ slot: slot(600, 90), moved: [at('n', 690, 30)] })
    expect(stretch([at('p', 540, 60)], me, 'start', 570)).toEqual({ slot: slot(570, 90), moved: [at('p', 540, 30)] })
  })
  it('go back to how they were when the drag goes back', () => {
    expect(stretch([next], me, 'end', 660)).toEqual({ slot: me, moved: [] })
  })
  it('come apart when one shrinks', () => {
    expect(stretch([next], me, 'end', 630)).toEqual({ slot: slot(600, 30), moved: [] })
    expect(stretch([at('p', 540, 60)], me, 'start', 630)).toEqual({ slot: slot(630, 30), moved: [] })
  })
  it('keep 15 minutes each, then move along', () => {
    expect(stretch([next], me, 'end', 735)).toEqual({ slot: slot(600, 135), moved: [at('n', 735, 15)] })
    expect(stretch([next, at('m', 720, 30)], me, 'end', 735).moved).toEqual([at('n', 735, 15)].concat(at('m', 750, 15)))
  })
  it('never push a fixed or finished one off its time', () => {
    for (const held of [{ ink: true }, { done: true }])
      expect(stretch([at('n', 660, 60, held)], me, 'end', 900)).toEqual({ slot: slot(600, 105), moved: [at('n', 705, 15)] })
  })
  it('stop at the end of the day, and at 15 minutes', () => {
    expect(stretch([at('n', 1680, 60)], slot(1620, 60), 'end', 2000)).toEqual({ slot: slot(1620, 105), moved: [at('n', 1725, 15)] })
    expect(stretch([], me, 'end', 300).slot).toEqual(slot(600, 15))
    expect(stretch([], me, 'start', 900).slot).toEqual(slot(645, 15))
  })
  it('leave alone those across open time until they are reached', () => {
    expect(stretch([at('n', 720, 60)], me, 'end', 720).moved).toEqual([])
    expect(stretch([at('n', 720, 60)], me, 'end', 735).moved).toEqual([at('n', 735, 45)])
  })
  it('make room for a typed time, unless one would vanish or split', () => {
    expect(squeezeIn([next], slot(630, 60))).toEqual([at('n', 690, 30)])
    expect(squeezeIn([next], slot(700, 60))).toEqual([at('n', 660, 40)])
    expect(squeezeIn([next], slot(645, 90))).toBeNull()
    expect(squeezeIn([next], slot(675, 15))).toBeNull()
    expect(squeezeIn([next], me)).toEqual([])
  })
})

describe('visibleRange', () => {
  const hours = { from: 360, to: 1380 }
  it('stretches for late blocks and a late now', () => {
    expect(visibleRange(hours, [], null)).toEqual(hours)
    expect(visibleRange(hours, [slot(1365, 45)], null).to).toBe(1440)
    expect(visibleRange(hours, [], 1500).to).toBe(1560)
    expect(visibleRange(hours, [], 310).from).toBe(300)
  })
})
