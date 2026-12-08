import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'
import type { KickoffApi } from '../shared'

declare global { interface Window { kickoff: KickoffApi } }
createRoot(document.getElementById('root')!).render(<App />)
