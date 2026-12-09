import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppState } from '../shared'
import type { MatchRecord, Stats } from '../core/types'
import { playlistName } from '../core/playlists'
import { computeStats, computeStatsByMode, inPeriod, type Period } from '../core/stats'

const COLORS = ['#1873ff', '#ff8a1f', '#7c3aed', '#10b981', '#ec4899', '#eab308']
const initials = (n: string) => (n.trim().slice(0, 2) || '?').toUpperCase()

const pct = (x: number) => Math.round(x * 100) + ' %'
const f1 = (x: number) => x.toFixed(1)
type View = 'session' | 'history' | 'total'

function Cells({ items }: { items: [string, string][] }) {
  return (
    <div className="cells">
      {items.map(([k, v]) => (
        <div className="cell" key={k}><b>{v}</b><small>{k}</small></div>
      ))}
    </div>
  )
}

const perMatch = (s: Stats): [string, string][] => [
  ['Buts / match', f1(s.avgGoals)],
  ['Passes / match', f1(s.avgAssists)],
  ['Tirs / match', f1(s.avgShots)],
  ['Précision de tir', pct(s.shotAccuracy)],
  ['Arrêts / match', f1(s.avgSaves)],
  ['Points / match', f1(s.avgScore)]
]

function ProfileForm({ initial = '', onSubmit, onCancel }: { initial?: string; onSubmit: (n: string) => Promise<boolean>; onCancel?: () => void }) {
  const [v, setV] = useState(initial)
  const [err, setErr] = useState(false)
  return (
    <form className="pform" onSubmit={async (e) => { e.preventDefault(); setErr(!(await onSubmit(v))) }}>
      <input autoFocus placeholder="Pseudo en jeu" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn small" type="submit" disabled={!v.trim()}>OK</button>
      {onCancel && <button type="button" className="link" onClick={onCancel}>Annuler</button>}
      {err && <small className="err">Pseudo invalide ou déjà utilisé</small>}
    </form>
  )
}

function ModeDetail({ name, s }: { name: string; s: Stats }) {
  return (
    <section className="glass">
      <h3>{name}<span>{s.matches} matchs</span></h3>
      <div className="hero">
        <div><div className="n">{pct(s.winRate)}</div><small>victoires · {s.wins} / {s.losses}</small></div>
        <div className="bar"><i style={{ width: pct(s.winRate) }} /></div>
      </div>
      <Cells items={perMatch(s)} />
    </section>
  )
}

// shortcut: pas de score par équipe dans MatchRecord, le bilan montre le résultat V/D ; ajouter le score si on l'enregistre.
// Auto : le bilan suit chaque match. Sans Auto : il est figé jusqu'à « Recalculer ».
function Bilan({ matches }: { matches: MatchRecord[] }) {
  const [auto, setAuto] = useState(true)
  const [frozen, setFrozen] = useState(matches)
  const shown = auto ? matches : frozen
  const last = shown[shown.length - 1]
  return (
    <aside className="glass">
      <h3>Bilan de fin de match</h3>
      {!last ? (
        <p className="muted">Aucun match terminé pour l'instant.</p>
      ) : (
        <>
          <div className={last.won ? 'result win' : 'result loss'}>{last.won ? 'VICTOIRE' : 'DÉFAITE'}</div>
          <p className="center muted">{playlistName(last.playlist)}</p>
          <div className="dots">
            {shown.slice(-12).map((m) => (
              <i key={m.id} className={m.won ? 'v' : 'd'}>{m.won ? 'V' : 'D'}</i>
            ))}
          </div>
          {([['Buts', last.goals], ['Passes', last.assists], ['Tirs', last.shots], ['Arrêts', last.saves], ['Points', last.score]] as const).map(([k, v]) => (
            <div className="line" key={k}><span>{k}</span><b>{v}</b></div>
          ))}
        </>
      )}
      <div className="pills">
        <button className={auto ? 'pill on' : 'pill'} onClick={() => { setAuto(!auto); setFrozen(matches) }}>Auto</button>
        <button className="pill" disabled={auto || frozen.length === matches.length} onClick={() => setFrozen(matches)}>↻ Recalculer</button>
      </div>
    </aside>
  )
}

const ALL = -1 // onglet « tous les modes » (les PlaylistId réels sont >= 0)
const PERIODS: [Period, string][] = [['session', 'Session'], ['day', 'Jour'], ['week', 'Semaine'], ['total', 'Total']]
const pastMatches = (st: AppState): MatchRecord[] => st.history.flatMap((s) => s.matches)

/** Onglets par mode + filtre de période ; `session` = matchs de la session en cours (null si aucune). */
function Explorer({ session, past, side, withAll, defaultPeriod = 'session' }: {
  session: MatchRecord[] | null
  past: MatchRecord[]
  side?: ReactNode
  withAll?: boolean
  defaultPeriod?: Period
}) {
  const [period, setPeriod] = useState<Period>(defaultPeriod)
  const [mode, setMode] = useState<number | null>(null)
  const periods = PERIODS.filter(([p]) => p !== 'session' || session)
  const p = periods.some(([x]) => x === period) ? period : periods[0][0]
  const ms = p === 'session' ? (session ?? []) : inPeriod([...past, ...(session ?? [])], p, Date.now())
  const tabs = [...(withAll && ms.length ? [{ playlist: ALL, stats: computeStats(ms) }] : []), ...computeStatsByMode(ms)]
  const shown = tabs.find((t) => t.playlist === mode) ?? tabs[0]

  return (
    <>
      <div className="tabs">
        <div>
          {tabs.map((t) => (
            <button key={t.playlist} className={t === shown ? 'tab on' : 'tab'} onClick={() => setMode(t.playlist)}>
              {t.playlist === ALL ? 'Tous les modes' : playlistName(t.playlist)}<i>{t.stats.matches}</i>
            </button>
          ))}
        </div>
        <div className="pills">
          {periods.map(([x, label]) => (
            <button key={x} className={x === p ? 'pill on' : 'pill'} onClick={() => setPeriod(x)}>{label}</button>
          ))}
        </div>
      </div>
      <div className={side ? 'split' : undefined}>
        {shown ? (
          <ModeDetail name={shown.playlist === ALL ? 'Tous les modes' : playlistName(shown.playlist)} s={shown.stats} />
        ) : (
          <section className="glass"><p className="muted">{p === 'session' ? 'En attente du premier match…' : 'Aucun match sur cette période.'}</p></section>
        )}
        {side}
      </div>
    </>
  )
}

function SessionView({ st }: { st: AppState }) {
  const k = window.kickoff
  if (!st.current) {
    return (
      <>
        <header className="top"><h2>Nouvelle session</h2></header>
        <GameSetup game={st.game} />
        <section className="glass start">
          {st.activeProfileId ? (
            <>
              <p className="muted">Profil suivi : <b>{st.playerName}</b>. Démarrez la session quand vous êtes prêt.</p>
              <button className="btn" onClick={() => k.startSession()}>Démarrer la session</button>
            </>
          ) : (
            <>
              <p className="muted">Créez votre premier profil avec votre pseudo en jeu.</p>
              <ProfileForm onSubmit={(n) => k.addProfile(n)} />
            </>
          )}
        </section>
      </>
    )
  }
  return (
    <>
      <header className="top">
        <h2>Session en cours <span>· {st.playerName}</span></h2>
        <button className="btn" onClick={() => k.stopSession()}>Arrêter</button>
      </header>
      <Explorer session={st.current.matches} past={pastMatches(st)} side={<Bilan matches={st.current.matches} />} />
    </>
  )
}

/** Bandeau : l'API Stats du jeu doit être activée (PacketSendRate > 0) et le jeu relancé. */
/** Infobulle « ? » (survol ou focus clavier) : quel dossier choisir. */
function FolderTip() {
  return (
    <span className="tip">
      <button type="button" className="tipbtn" aria-label="Aide : quel dossier choisir ?" aria-describedby="folder-tip">?</button>
      <span id="folder-tip" role="tooltip" className="tipbox">
        Choisissez le dossier d'installation de Rocket League : celui qui contient le dossier <b>TAGame</b>.
        <br />Steam : …\steamapps\common\rocketleague
        <br />Epic : …\Epic Games\rocketleague
      </span>
    </span>
  )
}

// shortcut: pas de piège de focus complet (Tab peut sortir de la modale) ; ajouter un focus-trap si d'autres modales apparaissent.
function ManualHelp({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal glass" role="dialog" aria-modal="true" aria-labelledby="manual-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="manual-title">Activer l'API Stats à la main</h3>
        <ol>
          <li>Ouvrez le dossier de Rocket League, puis <code>TAGame\Config</code>.</li>
          <li>Ouvrez <code>DefaultStatsAPI.ini</code> avec le Bloc-notes (clic droit → « Exécuter en tant qu'administrateur » si l'enregistrement est refusé).</li>
          <li>Repérez la ligne <code>PacketSendRate=0</code> et remplacez-la par <code>PacketSendRate=30</code> (ajoutez-la si elle n'existe pas).</li>
          <li>Enregistrez, puis <b>relancez Rocket League</b>.</li>
        </ol>
        <p className="muted">Kickoff se connecte ensuite tout seul au démarrage d'une session.</p>
        <button ref={closeRef} className="pill on" onClick={onClose}>Fermer</button>
      </div>
    </div>
  )
}

/** Bandeau : l'API Stats du jeu doit être activée (PacketSendRate > 0) et le jeu relancé. */
function GameSetup({ game }: { game: AppState['game'] }) {
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const [help, setHelp] = useState(false)
  const helpBtn = useRef<HTMLButtonElement>(null)
  const k = window.kickoff
  if (done) return <section className="glass warn">Réglage appliqué. <b>Relancez Rocket League</b> pour activer l'API Stats.</section>
  if (game.dir && game.rate) return null // déjà activée
  const act = async (fn: () => Promise<boolean>, onOk?: () => void) => { setErr(''); if (await fn()) onOk?.(); else setErr('Action impossible (mauvais dossier ou droits insuffisants).') }
  const closeHelp = () => { setHelp(false); helpBtn.current?.focus() }
  const failed = !game.dir || !!err || !!game.error
  return (
    <section className="glass warn">
      {game.dir ? <>API Stats du jeu <b>désactivée</b> : sans elle, aucun match n'est suivi. Le fichier d'origine est sauvegardé (.kickoff.bak).</> : <>Dossier de Rocket League <b>introuvable</b>.</>} <FolderTip />
      <div className="actions">
        {game.dir
          ? <button className="pill on" onClick={() => { if (confirm("Modifier DefaultStatsAPI.ini : PacketSendRate=30 ?")) act(k.configureGame, () => setDone(true)) }}>Activer l'API Stats</button>
          : <button className="pill on" onClick={() => act(k.chooseGameDir)}>Choisir le dossier…</button>}
        {failed && <button ref={helpBtn} className="pill" onClick={() => setHelp(true)}>Que faire ?</button>}
      </div>
      {(err || game.error) && <div className="muted">{err || game.error}</div>}
      {help && <ManualHelp onClose={closeHelp} />}
    </section>
  )
}

function HistoryView({ st }: { st: AppState }) {
  return (
    <>
      <header className="top"><h2>Historique</h2></header>
      <section className="glass">
        {st.history.length === 0 && <p className="muted">Aucune session enregistrée.</p>}
        {st.history.map((s) => {
          const m = computeStats(s.matches)
          return (
            <div className="hrow" key={s.id}>
              <div className="line">
                <span>{new Date(s.startedAt).toLocaleString('fr-FR')} — {m.matches} matchs</span>
                <b>{m.wins} V / {m.losses} D · {pct(m.winRate)}</b>
              </div>
              <small className="avgs">
                {f1(m.avgGoals)} buts · {f1(m.avgAssists)} passes · {f1(m.avgShots)} tirs · {pct(m.shotAccuracy)} précision · {f1(m.avgSaves)} arrêts · {Math.round(m.avgScore)} pts / match
              </small>
            </div>
          )
        })}
      </section>
    </>
  )
}

function TotalView({ st }: { st: AppState }) {
  return (
    <>
      <header className="top"><h2>Cumul</h2></header>
      <Explorer session={st.current?.matches ?? null} past={pastMatches(st)} withAll defaultPeriod="total" />
    </>
  )
}

export function App() {
  const [st, setSt] = useState<AppState | null>(null)
  const [view, setView] = useState<View>('session')
  const [editing, setEditing] = useState<'add' | 'rename' | null>(null)
  useEffect(() => {
    window.kickoff.getState().then(setSt)
    window.kickoff.onState(setSt)
  }, [])
  if (!st) return null
  const k = window.kickoff
  const locked = !!st.current // profils figés pendant une session
  const nav: [View, string][] = [['session', 'Session'], ['history', 'Historique'], ['total', 'Cumul']]

  return (
    <div className="app">
      <div className="drag" />
      <nav className="side">
        <div className="logo">KICK<b>OFF</b></div>
        <div className="sec">Profils</div>
        <div className="bubbles">
          {st.profiles.map((p, i) => (
            <button
              key={p.id}
              className={p.id === st.activeProfileId ? 'bubble on' : 'bubble'}
              style={{ background: COLORS[i % COLORS.length] }}
              disabled={locked && p.id !== st.activeProfileId}
              title={locked ? 'Arrêtez la session pour changer de profil' : p.name}
              onClick={() => k.selectProfile(p.id)}
            >
              {initials(p.name)}
            </button>
          ))}
          <button className="bubble add" disabled={locked} title="Nouveau profil" onClick={() => setEditing(editing === 'add' ? null : 'add')}>+</button>
        </div>
        {editing && (
          <ProfileForm
            key={editing}
            initial={editing === 'rename' ? st.playerName : ''}
            onCancel={() => setEditing(null)}
            onSubmit={async (n) => {
              const ok = editing === 'add' ? await k.addProfile(n) : await k.renameProfile(st.activeProfileId, n)
              if (ok) setEditing(null)
              return ok
            }}
          />
        )}
        <div className="who">Suivi : <b>{st.playerName || '—'}</b></div>
        {st.activeProfileId && (
          <div className="who">
            <button className="link" disabled={locked} onClick={() => setEditing('rename')}>Renommer</button>
            {' · '}
            <button
              className="link"
              disabled={locked}
              onClick={() => { if (confirm('Supprimer le profil « ' + st.playerName + ' » et toutes ses sessions ?')) k.removeProfile(st.activeProfileId) }}
            >
              Supprimer
            </button>
          </div>
        )}
        <div className="sec">Navigation</div>
        {nav.map(([v, label]) => (
          <button key={v} className={view === v ? 'navitem on' : 'navitem'} onClick={() => setView(v)}>{label}</button>
        ))}
        <div className={st.current ? (st.connected ? 'cnx ok' : 'cnx wait') : 'cnx'}>
          {st.current ? (st.connected ? '● Jeu connecté' : '○ En attente du jeu…') : '○ Aucune session'}
        </div>
      </nav>
      <main>
        {view === 'session' && <SessionView st={st} />}
        {view === 'history' && <HistoryView st={st} />}
        {view === 'total' && <TotalView st={st} />}
      </main>
    </div>
  )
}