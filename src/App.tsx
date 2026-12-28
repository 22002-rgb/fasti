import { fastiNow, formatDate } from './domain/time'

export function App() {
  return (
    <header className="bar">
      <h1>{formatDate(fastiNow(new Date()).date)}</h1>
    </header>
  )
}
