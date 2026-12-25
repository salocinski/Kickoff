import { app, BrowserWindow, dialog, ipcMain, Menu, screen } from 'electron'
import { join } from 'node:path'
import { appendFileSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { computeStats, computeStatsByMode, periodStart } from '../core/stats'
import { MatchTracker } from '../core/tracker'
import { addSeason, closeSeason, parseDay, removeSeason, reopenSeason } from '../core/seasons'
import { createTeam, deleteTeam, teamAvailable, teamGroup } from '../core/teams'
import { addProfile, clearAll, clearHistory, compactSeason, dataSummary, ensureMain, removeProfile, renameProfile, selectProfile, setMainProfile, setProfileHidden, setProfileMmr, startOnMain, withSession, HUD_DENSITIES, HUD_STYLES, type HudDensity, type HudStyle } from '../core/profiles'
import type { Session } from '../core/types'
import type { AppState } from '../shared'
import { backup, eraseBackups, exportTo, load, readBackup, save, type Data } from './store'
import { configureGame, findGameDir, gameStatus, type GameStatus } from './gameConfig'
import { addMmrPoint, TEAM_SIZE, type RankMode } from '../core/ranks'
import { lastMmr, parseRow, planMmr, rankModeOf, rowOf, seedMmr, type Roster, type Tracked } from '../core/scoreboard'
import { closeOcr, openOcr, readImage, readScoreboard } from './scoreboardOcr'
import { closeStreams, openStream, type GameStream } from './streamCapture'
import { hideToast, showToast } from './toast'

const STATS_URL = 'ws://localhost:49124' // API Stats officielle de Rocket League : WebPort (49123 = TCP brut)
let data: Data
let current: Session | null = null
let connected = false
let ws: WebSocket | null = null
let retry: ReturnType<typeof setTimeout> | undefined
let win: BrowserWindow | null = null
let hud: BrowserWindow | null = null // mini-HUD toujours au premier plan (KIC-37)
let tracker: MatchTracker
let game: GameStatus = { dir: null, rate: null } // état de la config du jeu (rafraîchi au démarrage et après action)
let openAtLogin = false // démarrage avec Windows (état du système, relu au lancement et après changement)

const active = () => data.profiles.find((p) => p.id === data.activeProfileId)

// Mini-HUD : petite fenêtre sans bordure au premier plan ; visible par-dessus le jeu en plein écran fenêtré ou sans bordure seulement.
// Taille de la fenêtre selon la densité (largeur, hauteur repliée / dépliée) ; shortcut: valeurs réglées sur la maquette KIC-087, à ajuster à l'usage
const HUD_SIZE: Record<HudDensity, { w: number; h: [number, number] }> = { compact: { w: 280, h: [88, 176] }, standard: { w: 320, h: [104, 210] }, aere: { w: 360, h: [126, 254] } }
let hudOpen = false // HUD déplié
const hudDensity = (): HudDensity => data.settings?.hudDensity ?? 'standard'
const hudStyle = (): HudStyle => data.settings?.hudStyle ?? 'carte'
// Styles sans fond (KIC-089) : largeur et hauteur [replié, déplié] ; la densité ne vaut que pour la cartouche. shortcut: tailles réglées sur les maquettes, à ajuster à l'usage
const STYLE_SIZE: Record<Exclude<HudStyle, 'carte'>, { w: [number, number]; h: [number, number] }> = {
  texte: { w: [240, 240], h: [84, 84] }, ticker: { w: [400, 400], h: [34, 34] }, anneau: { w: [220, 220], h: [92, 92] }, barre: { w: [230, 230], h: [76, 76] },
  pastille: { w: [72, 250], h: [64, 64] }, rail: { w: [64, 64], h: [210, 210] }, evenement: { w: [380, 380], h: [190, 190] }
}
const hudSize = (): { w: number; h: number } => {
  const i = hudOpen ? 1 : 0, st = hudStyle()
  if (st === 'carte') { const s = HUD_SIZE[hudDensity()]; return { w: s.w, h: s.h[i] } }
  return { w: STYLE_SIZE[st].w[i], h: STYLE_SIZE[st].h[i] }
}
const sizeHud = (): void => { if (hud) { const s = hudSize(); hud.setContentSize(s.w, s.h) } }
// Position de départ : le ticker en haut au centre, le rail au bord droit, le reste en haut à gauche (déplaçable ensuite) ; l'événement laisse passer les clics (fenêtre vide la plupart du temps)
function placeHud(): void {
  if (!hud) return
  const a = screen.getPrimaryDisplay().workArea, s = hudSize(), st = hudStyle()
  const sp = data.settings?.hudPos // emplacement mémorisé, s'il est encore dans un écran branché
  if (sp && screen.getAllDisplays().some(({ workArea: w }) => sp.x >= w.x && sp.x < w.x + w.width - 40 && sp.y >= w.y && sp.y < w.y + w.height - 20)) hud.setPosition(sp.x, sp.y)
  else hud.setPosition(st === 'ticker' ? Math.round(a.x + (a.width - s.w) / 2) : st === 'rail' ? a.x + a.width - s.w - 14 : a.x + 24, st === 'rail' ? a.y + 10 : st === 'ticker' ? a.y : a.y + 24)
  hud.setIgnoreMouseEvents(st === 'evenement')
}
const loadPage = (w: BrowserWindow, hash = '') => {
  if (process.env['ELECTRON_RENDERER_URL']) w.loadURL(process.env['ELECTRON_RENDERER_URL'] + hash)
  else w.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash: hash.slice(1) } : undefined)
}
function openHud(): void {
  const h = new BrowserWindow({
    width: hudSize().w, height: hudSize().h, x: 24, y: 24, useContentSize: true, title: 'Kickoff HUD',
    frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true }
  })
  hud = h
  hudOpen = false
  placeHud()
  h.setAlwaysOnTop(true, 'screen-saver') // au-dessus d'une fenêtre plein écran
  h.on('closed', () => { hud = null })
  h.on('moved', () => { const [x, y] = h.getPosition(); data = { ...data, settings: { ...data.settings, hudPos: { x, y } } }; save(data) })
  loadPage(h, '#hud')
}

function state(): AppState {
  const past = active()?.sessions ?? []
  const all = [...past, ...(current ? [current] : [])]
  return {
    profiles: data.profiles.map(({ id, name, hidden, mmr }) => ({ id, name, ...(hidden ? { hidden: true } : {}), ...(mmr ? { mmr } : {}) })),
    activeProfileId: data.activeProfileId,
    mainProfileId: data.mainProfileId ?? '',
    settings: { autoHud: data.settings?.autoHud === true, hudDensity: hudDensity(), hudStyle: hudStyle(), openAtLogin },
    playerName: active()?.name ?? '',
    connected,
    autoMmr: autoMmrStatus,
    game,
    seasons: data.seasons,
    teams: (data.teams ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      members: t.memberIds.flatMap((id) => data.profiles.filter((p) => p.id === id).map(({ id: i, name }) => ({ id: i, name }))),
      incomplete: t.memberIds.some((id) => !data.profiles.some((p) => p.id === id)),
      available: teamAvailable(data, t, data.activeProfileId)
    })),
    current,
    currentStats: computeStats(current?.matches ?? []),
    currentByMode: computeStatsByMode(current?.matches ?? []),
    history: [...past].reverse(),
    archive: active()?.archive ?? {},
    teamArchive: active()?.teamArchive ?? {},
    totalStats: computeStats(all.flatMap((s) => s.matches), Object.values(active()?.archive ?? {}).flat())
  }
}
// Fenêtres déjà détruites (fermeture : window-all-closed puis before-quit → stopSession) : on n'envoie rien.
const push = () => { for (const w of [win, hud]) if (w && !w.isDestroyed()) w.webContents.send('state', state()) }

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

// Reprise d'office du dernier MMR connu dès que le mode de la session est connu : choisi au départ, sinon 1re mise à jour du match en cours (avant son résultat).
// shortcut: la valeur reprise peut être périmée si l'on a joué hors Kickoff ; la saisie manuelle ou la lecture automatique la remplace.
const seeded = new WeakSet<object>() // points repris d'office : seuls, ils ne justifient pas de conserver la session
function seedMmrNow(mode: RankMode | undefined): void {
  if (!current || !mode) return
  const players = [{ name: active()?.name ?? '', key: '' }, ...(current.group?.mates ?? []).map((n) => ({ name: n, key: n }))]
  const base = (name: string) => data.profiles.find((p) => p.name.toLowerCase() === name.toLowerCase())?.mmr
  let s = current
  for (const u of seedMmr(current, active()?.sessions ?? [], mode, players.map((p) => ({ key: p.key, base: base(p.name) })))) {
    const next = addMmrPoint(s, mode, u.mmr, Date.now(), u.key || undefined)
    if (next) { s = next; seeded.add(next.mmr![next.mmr!.length - 1]) }
  }
  if (s !== current) { current = s; push() }
}

function startSession(opts?: unknown): void {
  if (current || !active()) return
  const o = (opts && typeof opts === 'object' ? opts : {}) as { playlist?: unknown; mateIds?: unknown; team?: unknown; teamId?: unknown }
  const playlist = Number.isInteger(o.playlist) && (o.playlist as number) > 0 ? (o.playlist as number) : 0
  // équipe enregistrée : joueurs et nom imposés par l'équipe ; indisponible ou inconnue = pas de démarrage
  const tg = o.teamId === undefined ? null : teamGroup(data, String(o.teamId), data.activeProfileId)
  if (o.teamId !== undefined && !tg) return
  // coéquipiers : profils existants autres que le profil actif, 2 au plus (3v3)
  const mates = tg ? tg.mates : [...new Set((Array.isArray(o.mateIds) ? o.mateIds : []).map((id) => data.profiles.find((p) => p.id === String(id) && p.id !== data.activeProfileId)?.name).filter((n): n is string => !!n))].slice(0, 2)
  const team = tg ? tg.name : String(o.team ?? '').trim().slice(0, 64) || [active()!.name, ...mates].join(' & ')
  autoMmrStatus = ''
  current = { id: randomUUID(), startedAt: Date.now(), matches: [], ...(playlist ? { playlist } : {}), ...(mates.length ? { group: tg ?? { name: team, mates } } : {}) }
  tracker.setMates(mates)
  tracker.setPlaylist(playlist)
  seedMmrNow(rankModeOf(playlist))
  connect()
  push()
  if (data.settings?.autoHud && !hud) openHud()
}

function stopSession(): void {
  if (!current) return
  clearTimeout(retry)
  const s = current
  current = null
  tracker.setMates([])
  tracker.setPlaylist(0)
  ws?.close()
  if (s.matches.length || s.mmr?.some((p) => !seeded.has(p))) data = withSession(data, data.activeProfileId, { ...s, endedAt: Date.now() }) // session vide non conservée
  save(data)
  push()
}

// MMR automatique : à la fin d'un match, lit la variation de chaque joueur suivi sur le tableau des scores (capture + OCR).
// Le tableau apparaît quelques secondes après la fin : plusieurs essais ; une nouvelle fin de match annule la lecture en cours.
// shortcut: fenêtre 16:9 seulement (zones calibrées) ; l'écriture est automatique, la correction passe par la saisie manuelle du MMR.
const saveFail = (png: Buffer): void => { try { writeFileSync(join(app.getPath('userData'), 'mmr-dernier-echec.png'), png) } catch { /* diagnostic seulement */ } }
let autoRun = 0
let autoMmrStatus = '' // dernier état de la lecture automatique, affiché dans l'interface
// Journal de débogage : userData/mmr-auto.log (borné à ~1 Mo : le flux en observation écrit une ligne par seconde) ; dernière capture d'un essai raté : userData/mmr-dernier-echec.png
const logMmr = (msg: string): void => {
  try {
    const f = join(app.getPath('userData'), 'mmr-auto.log')
    if ((statSync(f, { throwIfNoEntry: false })?.size ?? 0) > 1_000_000) truncateSync(f, 0) // shortcut: purge totale, pas de rotation ; à faire évoluer si l'historique manque
    appendFileSync(f, new Date().toISOString() + ' ' + msg + '\n')
  } catch { /* le journal ne doit jamais bloquer la lecture */ }
}
// `status` : texte affiché dans l'interface (vide = l'efface) ; sans lui, `msg` va seulement au journal et à la console.
const say = (msg: string, status?: string): void => { if (status !== undefined) autoMmrStatus = status; console.log('[MMR auto] ' + msg); logMmr(msg); push() }
const syncStatus = (ok: number, total: number): string => (ok >= total ? 'Synchronisation réussie' : 'Synchronisation en cours (' + ok + '/' + total + ')')
// Prototype KIC-095, en observation : lit le même tableau par flux vidéo et journalise les durées ; n'écrit jamais le MMR.
async function probeStream(r: Roster, size: number, todo: Tracked[], stopped: () => boolean): Promise<void> {
  const t0 = Date.now()
  const at = (): string => ((Date.now() - t0) / 1000).toFixed(1) + ' s'
  const done = new Set<string>()
  let stream: GameStream | undefined
  try {
    const page = join(app.getPath('userData'), 'flux.html')
    writeFileSync(page, '<title>flux</title>')
    stream = await openStream(page)
    logMmr('flux : ouvert à ' + at())
    while (!stopped() && done.size < todo.length) {
      const t1 = Date.now()
      const png = await stream.grab()
      if (stopped()) break // l'OCR est fermée : ne pas la relancer
      const t2 = Date.now()
      const read = await readImage(png, r.won, size, 'flux.png')
      if ('error' in read) logMmr('flux à ' + at() + ' : ' + read.error)
      else {
        const plan = planMmr(r, read.rows.map(parseRow), todo.filter((t) => !done.has(t.key)), size)
        plan.forEach((u) => done.add(u.key))
        logMmr('flux à ' + at() + ' (image ' + (t2 - t1) + ' ms, OCR ' + (Date.now() - t2) + ' ms) : lu ' + JSON.stringify(read.rows) + ' → plan ' + JSON.stringify(plan))
      }
      await new Promise((res) => setTimeout(res, 1000))
    }
    logMmr('flux : fermé à ' + at() + ' (' + done.size + '/' + todo.length + ' lus)')
  } catch (e) {
    logMmr('flux : ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)))
  } finally {
    stream?.close()
  }
}
async function autoMmr(r: Roster): Promise<void> {
  const mode = rankModeOf(r.playlist)
  if (!current) return
  if (!mode) return say('ignoré : playlist ' + r.playlist + ' non classée', '')
  const run = ++autoRun
  const size = TEAM_SIZE[mode]
  const done = new Set<string>()
  const t0 = Date.now()
  const lines: string[] = [] // MMR déjà lus, cumulés sur tous les essais
  logMmr('fin de match ' + r.id + ' · ' + mode + ' · ' + (r.won ? 'victoire' : 'défaite') + ' · joueurs ' + JSON.stringify(r.players))
  // Essais en série (l'attente suit la fin de la lecture précédente : jamais deux OCR en parallèle), 0,3 s entre chaque, PowerShell d'OCR ouvert une fois (dès la détection) et fermé en fin de lecture ; arrêt dès que tout est lu ou après 45 s.
  openOcr() // chargé pendant l'attente du 1er essai
  const total = 1 + (current.group?.mates.length ?? 0)
  say('synchronisation démarrée', syncStatus(0, total))
  const syncTitle = 'Synchronisation en cours · ' + mode
  showToast(syncTitle, [], 50) // filet : la lecture s'arrête au plus tard à 45 s
  let over = false
  // Bases figées avant toute mise à jour par la méthode actuelle
  const watched = [{ name: active()?.name ?? '', key: '' }, ...(current.group?.mates ?? []).map((n) => ({ name: n, key: n }))]
    .map((t) => ({ ...t, base: lastMmr(current!, active()?.sessions ?? [], mode, t.key, data.profiles.find((p) => p.name.toLowerCase() === t.name.toLowerCase())?.mmr) }))
  void probeStream(r, size, watched, () => over || run !== autoRun || !current || Date.now() - t0 >= 45000)
  try {
    for (let i = 0; run === autoRun && current && Date.now() - t0 < 45000; i++) {
      await new Promise((res) => setTimeout(res, i === 0 ? 4000 : 300))
      if (run !== autoRun || !current) return
      const read = await readScoreboard(r.won, size).catch((e): { error: string; png?: Buffer } => ({ error: String(e) }))
      if ('error' in read) { say('essai ' + (i + 1) + ' : ' + read.error); if (read.png) saveFail(read.png); continue }
      const rows = read.rows
      const past = active()?.sessions ?? []
      const tracked = [{ name: active()?.name ?? '', key: '' }, ...(current.group?.mates ?? []).map((n) => ({ name: n, key: n }))]
      const todo = tracked.filter((t) => !done.has(t.key)).map((t) => ({ ...t, base: lastMmr(current!, past, mode, t.key, data.profiles.find((p) => p.name.toLowerCase() === t.name.toLowerCase())?.mmr) }))
      const plan = planMmr(r, rows.map(parseRow), todo, size)
      logMmr('essai ' + (i + 1) + ' : lu ' + JSON.stringify(rows) + ' → plan ' + JSON.stringify(plan))
      if (!plan.length && read.png) saveFail(read.png)
      if (!plan.length) say('essai ' + (i + 1) + ' : rien d’exploitable — lu ' + JSON.stringify(rows) + ' ; ' + (r.won ? 'victoire' : 'défaite') + ' ; lignes ' + todo.map((t) => t.name + '=' + (rowOf(r, t.name, size) ?? 'introuvable')).join(', '))
      let any = false
      for (const u of plan) {
        const next = addMmrPoint(current, mode, u.mmr, Date.now(), u.key || undefined)
        if (next) { current = next; done.add(u.key); any = true; lines.push((tracked.find((t) => t.key === u.key)?.name ?? '?') + ' : ' + u.mmr + ' MMR') }
      }
      if (any) {
        save(withSession(data, data.activeProfileId, current))
        say('MMR mis à jour (' + done.size + '/' + tracked.length + ')', syncStatus(done.size, tracked.length))
        // La notification de synchronisation reste affichée tant que tout n'est pas lu
        if (done.size >= tracked.length) showToast('MMR mis à jour · ' + mode, lines)
        else showToast(syncTitle, [...lines, syncStatus(done.size, tracked.length)], 50)
      }
      if (done.size === tracked.length) return
    }
  } finally {
    over = true
    if (run === autoRun) { closeOcr(); hideToast(syncTitle) } // une lecture plus récente garde le PowerShell et sa notification
  }
}

app.whenReady().then(() => {
  data = startOnMain(ensureMain(load())) // l'application revient toujours au profil principal
  openAtLogin = app.getLoginItemSettings().openAtLogin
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
  tracker.onRoster = (r) => void autoMmr(r)
  tracker.onPlaylist = (pid) => { if (!current?.playlist || current.playlist === pid) seedMmrNow(rankModeOf(pid)) }
  ipcMain.handle('state:get', state)
  // Profils : verrouillés pendant une session (le suivi appartient au profil actif)
  const apply = (next: Data | null): boolean => {
    if (current || !next) return false
    data = ensureMain(next) // premier profil créé ou dernier supprimé : le principal suit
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
  // Équipes : communes à tous les profils, créées une fois (non modifiables) et supprimables à tout moment
  const applyData = (next: Data | null): boolean => {
    if (!next) return false
    data = next
    save(data)
    push()
    return true
  }
  ipcMain.handle('team:create', (_e, name: unknown, ids: unknown) => applyData(createTeam(data, String(name ?? ''), Array.isArray(ids) ? ids.map(String) : [], randomUUID())))
  ipcMain.handle('team:remove', (_e, id: unknown) => applyData(deleteTeam(data, String(id))))
  // Profil principal, profils masqués et réglages : modifiables à tout moment (ne changent pas le profil suivi)
  ipcMain.handle('profile:main', (_e, id: unknown) => applyData(setMainProfile(data, String(id))))
  ipcMain.handle('profile:hidden', (_e, id: unknown, hidden: unknown) => applyData(setProfileHidden(data, String(id), hidden === true)))
  ipcMain.handle('profile:mmr', (_e, id: unknown, mode: unknown, mmr: unknown) => applyData(setProfileMmr(data, String(id), mode, mmr, Date.now())))
  ipcMain.handle('setting:set', (_e, key: unknown, value: unknown) => {
    const v = value === true
    if (key === 'hudStyle') {
      const d = HUD_STYLES.find((x) => x === value)
      if (!d) return false
      const ok = applyData({ ...data, settings: { ...data.settings, hudStyle: d } })
      hudOpen = false
      sizeHud()
      placeHud()
      return ok
    }
    if (key === 'hudDensity') {
      const d = HUD_DENSITIES.find((x) => x === value)
      if (!d) return false
      const ok = applyData({ ...data, settings: { ...data.settings, hudDensity: d } })
      sizeHud()
      return ok
    }
    if (key === 'autoHud') return applyData({ ...data, settings: { ...data.settings, autoHud: v } })
    if (key === 'openAtLogin' && app.isPackaged) { // jamais depuis le développement : cela enregistrerait electron.exe au démarrage de Windows
      app.setLoginItemSettings({ openAtLogin: v })
      openAtLogin = app.getLoginItemSettings().openAtLogin
      push()
      return openAtLogin === v
    }
    return false
  })
  // Sauvegarde : export de toutes les données ; restauration refusée pendant une session, confirmée, avec copie de sécurité avant
  ipcMain.handle('data:export', async () => {
    const r = await dialog.showSaveDialog({ title: 'Exporter la sauvegarde', defaultPath: 'kickoff-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json', filters: [{ name: 'Sauvegarde Kickoff', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return 'cancel'
    exportTo(r.filePath, current ? withSession(data, data.activeProfileId, current) : data)
    return 'ok'
  })
  // Effacement : refusé pendant une session ; confirmation détaillée (comptes réels), « Annuler » par défaut ; copies de sécurité supprimées aussi
  ipcMain.handle('data:erase', async (_e, scope: unknown) => {
    if (current) return 'busy'
    const s = (scope && typeof scope === 'object' ? scope : {}) as { history?: unknown; all?: unknown }
    const all = s.all === true
    if (!all && s.history !== true) return 'cancel'
    const n = dataSummary(data)
    const lines = [
      '• ' + n.sessions + ' session(s), ' + n.matches + ' match(s) et ' + n.archives + ' moyenne(s) de saison(s) clôturée(s), de tous les profils',
      ...(all ? ['• ' + n.profiles + ' profil(s) : ' + (data.profiles.map((p) => p.name).join(', ') || 'aucun'), '• ' + n.seasons + ' saison(s) et ' + n.teams + ' équipe(s) enregistrée(s)', '• le profil principal, les profils masqués et les réglages'] : []),
      '• les copies de sécurité automatiques'
    ]
    const c = await dialog.showMessageBox({
      type: 'warning', buttons: ['Annuler', all ? 'Tout effacer' : "Effacer l'historique"], defaultId: 0, cancelId: 0, title: 'Effacer des données',
      message: all ? 'Tout effacer et repartir de zéro ?' : "Effacer l'historique de tous les profils ?",
      detail: 'Seront supprimés :\n' + lines.join('\n') + '\n\nCette action est irréversible, sauf si vous avez exporté une sauvegarde avant.'
    })
    if (c.response !== 1) return 'cancel'
    data = all ? clearAll() : clearHistory(data)
    tracker.setPlayerName(active()?.name ?? '')
    save(data)
    eraseBackups()
    push()
    return 'ok'
  })
  ipcMain.handle('data:restore', async () => {
    if (current) return 'busy'
    const r = await dialog.showOpenDialog({ title: 'Restaurer une sauvegarde', properties: ['openFile'], filters: [{ name: 'Sauvegarde Kickoff', extensions: ['json'] }] })
    if (r.canceled || !r.filePaths[0]) return 'cancel'
    const next = readBackup(r.filePaths[0])
    if (!next) return 'invalid'
    const c = await dialog.showMessageBox({
      type: 'warning', buttons: ['Restaurer', 'Annuler'], defaultId: 1, cancelId: 1, title: 'Restaurer une sauvegarde',
      message: 'Remplacer toutes les données actuelles par cette sauvegarde ?',
      detail: next.profiles.length + ' profil(s) : ' + next.profiles.map((p) => p.name).join(', ') + '.\nUne copie de sécurité des données actuelles est faite avant.'
    })
    if (c.response !== 0) return 'cancel'
    backup('avant-restauration')
    data = startOnMain(ensureMain(next))
    tracker.setPlayerName(active()?.name ?? '')
    save(data)
    push()
    return 'ok'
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
  ipcMain.handle('session:mmr', (_e, mode: unknown, mmr: unknown, player?: unknown) => {
    const next = current && addMmrPoint(current, mode, mmr, Date.now(), player)
    if (!next) return false
    current = next
    save(withSession(data, data.activeProfileId, current)) // sauvegarde incrémentale, comme pour les matchs
    push()
    return true
  })

  ipcMain.handle('hud:toggle', () => {
    const open = !hud
    if (hud) hud.close()
    else openHud()
    applyData({ ...data, settings: { ...data.settings, autoHud: open } }) // choix de l'utilisateur mémorisé : il rouvre le HUD au prochain démarrage de session
    return open
  })
  ipcMain.handle('hud:size', (_e, expanded: unknown) => { hudOpen = expanded === true; sizeHud() })

  Menu.setApplicationMenu(null) // pas de barre de menu (Fichier, Édition…) ; shortcut: les raccourcis des outils de dev disparaissent aussi
  win = new BrowserWindow({
    width: 900, height: 700, title: 'Kickoff',
    // Barre de titre masquée : les boutons Windows (réduire, agrandir, fermer) restent, en surimpression sur le design
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 36 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: true }
  })
  win.on('closed', () => { hud?.close(); closeStreams() }) // sinon le HUD ou le flux garderaient l'application ouverte
  loadPage(win)
})

app.on('before-quit', stopSession)
app.on('before-quit', closeOcr)
app.on('window-all-closed', () => app.quit())