import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { computeStats, computeStatsByMode } from '../core/stats'
import { MatchTracker } from '../core/tracker'
import type { Session } from '../core/types'
import type { AppState } from '../shared'
import { load, save, type Data } from './store'

const STATS_URL = 'ws://localhost:49124' // API Stats officielle de Rocket League : WebPort (49123 = TCP brut)
let data: Data
let current: Session | null = null
let connected = false
let ws: WebSocket | null = null
let retry: ReturnType<typeof setTimeout> | undefined
let win: BrowserWindow | null = null
let tracker: MatchTracker

function state(): AppState {
  const all = [...data.sessions, ...(current ? [current] : [])]
  return {
    playerName: data.playerName,
    connected,
    current,
    currentStats: computeStats(current?.matches ?? []),
    currentByMode: computeStatsByMode(current?.matches ?? []),
    history: [...data.sessions].reverse(),
    totalStats: computeStats(all.flatMap((s) => s.matches))
  }
}
const push = () => win?.webContents.send('state', state())

function connect(): void {
  if (!current) return
  ws = new WebSocket(STATS_URL)
  ws.onopen = () => { connected = true; push() }
  ws.onmessage = (e) => tracker.handle(String(e.data))
  ws.onclose = () => {
    connected = false
    ws = null
    push()
    if (current) retry = setTimeout(connect, 2000) // le jeu peut ne pas être lancé : on réessaie
  }
  ws.onerror = () => {} // onclose gère la reconnexion
}

function startSession(): void {
  if (current || !data.playerName.trim()) return
  current = { id: randomUUID(), startedAt: Date.now(), matches: [] }
  connect()
  push()
}

function stopSession(): void {
  if (!current) return
  clearTimeout(retry)
  const s = current
  current = null
  ws?.close()
  if (s.matches.length) data.sessions.push({ ...s, endedAt: Date.now() }) // session vide non conservée
  save(data)
  push()
}

app.whenReady().then(() => {
  data = load()
  tracker = new MatchTracker(data.playerName, (m) => {
    if (current && !current.matches.some((x) => x.id === m.id)) {
      current.matches.push(m)
      save({ ...data, sessions: [...data.sessions, current] }) // sauvegarde incrémentale : rien de perdu en cas de crash
      push()
    }
  })
  ipcMain.handle('state:get', state)
  ipcMain.handle('player:set', (_e, name: unknown) => {
    data.playerName = String(name).slice(0, 64)
    tracker.setPlayerName(data.playerName)
    save(data)
    push()
  })
  ipcMain.handle('session:start', startSession)
  ipcMain.handle('session:stop', stopSession)

  win = new BrowserWindow({
    width: 900, height: 700, title: 'Kickoff',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
})

app.on('before-quit', stopSession)
app.on('window-all-closed', () => app.quit())
