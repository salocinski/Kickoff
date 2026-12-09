import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { computeStats, computeStatsByMode, periodStart } from '../core/stats'
import { MatchTracker } from '../core/tracker'
import { addSeason, closeSeason, parseDay, removeSeason, reopenSeason } from '../core/seasons'
import { addProfile, compactSeason, removeProfile, renameProfile, selectProfile, withSession } from '../core/profiles'
import type { Session } from '../core/types'
import type { AppState } from '../shared'
import { backup, load, save, type Data } from './store'
import { configureGame, findGameDir, gameStatus, type GameStatus } from './gameConfig'
import { addMmrPoint } from '../core/ranks'

const STATS_URL = 'ws://localhost:49124' // API Stats officielle de Rocket League : WebPort (49123 = TCP brut)
let data: Data
let current: Session | null = null
let connected = false
let ws: WebSocket | null = null
let retry: ReturnType<typeof setTimeout> | undefined
let win: BrowserWindow | null = null
let tracker: MatchTracker
let game: GameStatus = { dir: null, rate: null } // état de la config du jeu (rafraîchi au démarrage et après action)

const active = () => data.profiles.find((p) => p.id === data.activeProfileId)

function state(): AppState {
  const past = active()?.sessions ?? []
  const all = [...past, ...(current ? [current] : [])]
  return {
    profiles: data.profiles.map(({ id, name }) => ({ id, name })),
    activeProfileId: data.activeProfileId,
    playerName: active()?.name ?? '',
    connected,
    game,
    seasons: data.seasons,
    current,
    currentStats: computeStats(current?.matches ?? []),
    currentByMode: computeStatsByMode(current?.matches ?? []),
    history: [...past].reverse(),
    archive: active()?.archive ?? {},
    teamArchive: active()?.teamArchive ?? {},
    totalStats: computeStats(all.flatMap((s) => s.matches), Object.values(active()?.archive ?? {}).flat())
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

function startSession(opts?: unknown): void {
  if (current || !active()) return
  const o = (opts && typeof opts === 'object' ? opts : {}) as { playlist?: unknown; mateIds?: unknown; team?: unknown }
  const playlist = Number.isInteger(o.playlist) && (o.playlist as number) > 0 ? (o.playlist as number) : 0
  // coéquipiers : profils existants autres que le profil actif, 2 au plus (3v3)
  const mates = [...new Set((Array.isArray(o.mateIds) ? o.mateIds : []).map((id) => data.profiles.find((p) => p.id === String(id) && p.id !== data.activeProfileId)?.name).filter((n): n is string => !!n))].slice(0, 2)
  const team = String(o.team ?? '').trim().slice(0, 64) || [active()!.name, ...mates].join(' & ')
  current = { id: randomUUID(), startedAt: Date.now(), matches: [], ...(playlist ? { playlist } : {}), ...(mates.length ? { group: { name: team, mates } } : {}) }
  tracker.setMates(mates)
  tracker.setPlaylist(playlist)
  connect()
  push()
}

function stopSession(): void {
  if (!current) return
  clearTimeout(retry)
  const s = current
  current = null
  tracker.setMates([])
  tracker.setPlaylist(0)
  ws?.close()
  if (s.matches.length || s.mmr?.length) data = withSession(data, data.activeProfileId, { ...s, endedAt: Date.now() }) // session vide non conservée
  save(data)
  push()
}

app.whenReady().then(() => {
  data = load()
  // Compactage différé : saisons closes, matchs d'avant la semaine en cours (idempotent ; copie de sécurité si quelque chose change)
  const weekStart = periodStart('week', Date.now())
  const compacted = data.seasons.filter((s) => s.end !== undefined).reduce((d, s) => compactSeason(d, s.id, weekStart), data)
  if (compacted !== data) { backup(); data = compacted; save(data) }
  tracker = new MatchTracker(active()?.name ?? '', (m) => {
    if (current && !current.matches.some((x) => x.id === m.id)) {
      current.matches.push(m)
      save(withSession(data, data.activeProfileId, current)) // sauvegarde incrémentale : rien de perdu en cas de crash
      push()
    }
  })
  ipcMain.handle('state:get', state)
  // Profils : verrouillés pendant une session (le suivi appartient au profil actif)
  const apply = (next: Data | null): boolean => {
    if (current || !next) return false
    data = next
    tracker.setPlayerName(active()?.name ?? '')
    save(data)
    push()
    return true
  }
  ipcMain.handle('profile:add', (_e, name: unknown) => apply(addProfile(data, String(name), randomUUID())))
  ipcMain.handle('profile:select', (_e, id: unknown) => apply(selectProfile(data, String(id))))
  ipcMain.handle('profile:rename', (_e, id: unknown, name: unknown) => apply(renameProfile(data, String(id), String(name))))
  ipcMain.handle('profile:remove', (_e, id: unknown) => apply(removeProfile(data, String(id))))
  // Config du jeu : le dossier vient toujours du processus principal (jamais d'un chemin envoyé par l'interface)
  game = gameStatus(findGameDir())
  ipcMain.handle('game:configure', () => { if (game.dir) { game = configureGame(game.dir); push() }; return !game.error })
  ipcMain.handle('game:choose', async () => {
    const r = await dialog.showOpenDialog({ title: 'Dossier de Rocket League', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return false
    const g = gameStatus(r.filePaths[0])
    if (!g.dir) return false // pas de TAGame/Config/DefaultStatsAPI.ini : mauvais dossier
    game = g
    push()
    return true
  })
  // Saisons : communes à tous les profils, modifiables à tout moment (n'affectent pas les matchs)
  const applySeasons = (next: Data['seasons'] | null): boolean => {
    if (!next) return false
    data = { ...data, seasons: next }
    save(data)
    push()
    return true
  }
  ipcMain.handle('season:add', (_e, name: unknown, day: unknown) => applySeasons(addSeason(data.seasons, String(name), parseDay(String(day)) ?? NaN, randomUUID())))
  // Clôture = compactage irréversible (moyennes seulement) : refusée pendant une session, sauvegarde du fichier avant
  ipcMain.handle('season:close', (_e, id: unknown) => {
    if (current) return false
    const seasons = closeSeason(data.seasons, String(id), Date.now())
    if (!seasons) return false
    backup()
    data = compactSeason({ ...data, seasons }, String(id), periodStart('week', Date.now())) // la semaine en cours reste en détail (filtres Jour/Semaine exacts)
    save(data)
    push()
    return true
  })
  ipcMain.handle('season:reopen', (_e, id: unknown) => applySeasons(reopenSeason(data.seasons, String(id))))
  ipcMain.handle('season:remove', (_e, id: unknown) => applySeasons(removeSeason(data.seasons, String(id))))
  ipcMain.handle('session:start', (_e, o: unknown) => startSession(o))
  ipcMain.handle('session:stop', stopSession)
  ipcMain.handle('session:mmr', (_e, mode: unknown, mmr: unknown) => {
    const next = current && addMmrPoint(current, mode, mmr, Date.now())
    if (!next) return false
    current = next
    save(withSession(data, data.activeProfileId, current)) // sauvegarde incrémentale, comme pour les matchs
    push()
    return true
  })

  Menu.setApplicationMenu(null) // pas de barre de menu (Fichier, Édition…) ; shortcut: les raccourcis des outils de dev disparaissent aussi
  win = new BrowserWindow({
    width: 900, height: 700, title: 'Kickoff',
    // Barre de titre masquée : les boutons Windows (réduire, agrandir, fermer) restent, en surimpression sur le design
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 36 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
})

app.on('before-quit', stopSession)
app.on('window-all-closed', () => app.quit())