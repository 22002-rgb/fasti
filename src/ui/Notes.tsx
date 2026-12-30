import { lazy, Suspense, useEffect } from 'react'
import { Rich } from './Rich'

const load = () => import('./Editor')
const Editor = lazy(load)

export interface NotesProps {
  label: string
  value: string
  placeholder?: string
  onSave: (html: string) => void
}
/** Notes to write. The editor is fetched only when first needed. */
export function Notes(p: NotesProps) {
  useEffect(() => void load(), [])
  return <Suspense fallback={<div className="editor-wait"><Rich text={p.value} /></div>}><Editor {...p} /></Suspense>
}
