import { lazy, Suspense, useEffect } from 'react'
import { Rich } from './Rich'

/** The editor may be gone if a new version has arrived since this page opened. Notes can then still be read. */
const load = () => import('./Editor').catch(() => ({
  default: ({ value }: NotesProps) => <div className="editor-wait"><Rich text={value} /><p className="key">Fasti has been updated. Reload to change these notes.</p></div>,
}))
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
