import { describe, expect, it } from 'vitest'
import { gaps, nearestFit, resize, visibleRange } from '../src/domain/layout'
import { addDays, fastiNow, formatDate, formatLength, formatTime } from '../src/domain/time'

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

describe('resize', () => {
  const others = [slot(480, 60), slot(720, 60)]
  it('stops at neighbours', () => {
    expect(resize(others, slot(600, 60), 'end', 900)).toEqual(slot(600, 120))
    expect(resize(others, slot(600, 60), 'start', 300)).toEqual(slot(540, 120))
  })
  it('never goes below 15 minutes', () => {
    expect(resize(others, slot(600, 60), 'end', 300)).toEqual(slot(600, 15))
    expect(resize(others, slot(600, 60), 'start', 900)).toEqual(slot(645, 15))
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
