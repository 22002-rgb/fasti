import { useLiveQuery } from 'dexie-react-hooks'
import { booksOf, FIRST_SHELVES, type Reading, type Shelf, SHELVES, withBlocks } from '../../shared/books'
import { useRows } from '../ui/app'
import { bookBlocks } from './books'
import { db } from './db'

export const useBooks = (): Reading[] | undefined => useLiveQuery(async () => withBlocks(booksOf(await db.prefs.toArray()), await bookBlocks()))
export const useShelves = (): Shelf[] => (useRows('prefs')?.find((p) => p.id === SHELVES)?.value as Shelf[] | undefined) ?? FIRST_SHELVES
