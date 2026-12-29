import '@fontsource/cinzel/latin-500.css'
import '@fontsource-variable/inter/wght.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/day.css'
import './styles/pages.css'
import './styles/calendar.css'
import './styles/cards.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
