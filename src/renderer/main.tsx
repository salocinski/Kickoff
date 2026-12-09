import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Hud } from './Hud'
import './styles.css'
import type { KickoffApi } from '../shared'

declare global { interface Window { kickoff: KickoffApi } }
const isHud = location.hash === '#hud' // la même page sert la fenêtre principale et le mini-HUD
if (isHud) document.body.classList.add('is-hud')
createRoot(document.getElementById('root')!).render(isHud ? <Hud /> : <App />)
