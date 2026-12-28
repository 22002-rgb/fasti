import { useEffect, useState } from 'react'
import { fastiNow } from '../../shared/time'

/** The current Fasti day and minute, kept fresh while open and on return to the app. */
export function useNow() {
  const [now, setNow] = useState(() => fastiNow(new Date()))
  useEffect(() => {
    const tick = () =>
      setNow((old) => {
        const next = fastiNow(new Date())
        return next.date === old.date && next.minute === old.minute ? old : next
      })
    const timer = setInterval(tick, 10_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
