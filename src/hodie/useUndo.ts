import { useCallback, useRef, useState } from 'react'
import { undo, type UndoStep } from '../data/blocks'

export function useUndo(onUndone: (date: string) => void) {
  const steps = useRef<UndoStep[]>([])
  const [count, setCount] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)

  /** Runs a change, remembers how to reverse it, and says so. */
  const run = useCallback(async (change: Promise<UndoStep | null>) => {
    try {
      const step = await change
      if (!step) return false
      steps.current.push(step)
      setCount(steps.current.length)
      setNotice(step.message)
      return true
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'That could not be saved.')
      return false
    }
  }, [])

  const undoLast = useCallback(async () => {
    const step = steps.current.pop()
    if (!step) return
    setCount(steps.current.length)
    try {
      await undo(step)
      setNotice(`Undone: ${step.message}`)
      onUndone(step.date)
    } catch (e) {
      setNotice(`Could not undo. ${e instanceof Error ? e.message : ''}`)
    }
  }, [onUndone])

  return { run, undoLast, count, notice }
}
