import type { Range } from '../domain/layout'
import { db } from './db'

export const DEFAULT_HOURS: Range = { from: 6 * 60, to: 23 * 60 }

export async function getHours(): Promise<Range> {
  return ((await db.settings.get('hours'))?.value as Range | undefined) ?? DEFAULT_HOURS
}

export async function setHours(hours: Range): Promise<void> {
  await db.settings.put({ key: 'hours', value: hours })
}
