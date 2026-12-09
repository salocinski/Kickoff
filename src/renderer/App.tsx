import { useEffect, useState } from 'react'
import type { AppState } from '../shared'
import type { MatchRecord, Stats } from '../core/types'
import { playlistName } from '../core/playlists'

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
function Bilan({ matches }: { matches: MatchRecord[] }) {
  const last = matches[matches.length - 1]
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
            {matches.slice(-12).map((m) => (
              <i key={m.id} className={m.won ? 'v' : 'd'}>{m.won ? 'V' : 'D'}</i>
            ))}
          </div>
          {([['Buts', last.goals], ['Passes', last.assists], ['Tirs', last.shots], ['Arrêts', last.saves], ['Points', last.score]] as const).map(([k, v]) => (
            <div className="line" key={k}><span>{k}</span><b>{v}</b></div>
          ))}
        </>
      )}
      <div className="pills">
        {/* shortcut: Auto fixe, Recalculer inactif en attendant KIC-9 */}
        <span className="pill on">Auto</span>
        <button className="pill" disabled title="Bientôt (KIC-9)">↻ Recalculer</button>
      </div>
    </aside>
  )
}

function SessionView({ st, name, setName }: { st: AppState; name: string; setName: (n: string) => void }) {
  const k = window.kickoff
  const [mode, setMode] = useState<number | null>(null)
  if (!st.current) {
    return (
      <>
        <header className="top"><h2>Nouvelle session</h2></header>
        <section className="glass start">
          <p className="muted">Saisissez votre pseudo en jeu puis démarrez la session.</p>
          <div className="row">
            <input placeholder="Votre pseudo en jeu" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => k.setPlayerName(name)} />
            <button className="btn" disabled={!name.trim()} onClick={async () => { await k.setPlayerName(name); await k.startSession() }}>
              Démarrer la session
            </button>
          </div>
        </section>
      </>
    )
  }
  const modes = st.currentByMode
  const shown = modes.find((m) => m.playlist === mode) ?? modes[0]
  return (
    <>
      <header className="top">
        <h2>Session en cours <span>· {st.playerName}</span></h2>
        <button className="btn" onClick={() => k.stopSession()}>Arrêter</button>
      </header>
      <div className="tabs">
        <div>
          {modes.map((m) => (
            <button key={m.playlist} className={m === shown ? 'tab on' : 'tab'} onClick={() => setMode(m.playlist)}>
              {playlistName(m.playlist)}<i>{m.stats.matches}</i>
            </button>
          ))}
        </div>
        <div className="pills">
          {/* shortcut: seule la période « Session » existe, les autres arrivent avec KIC-10 */}
          <span className="pill on">Session</span>
          {['Jour', 'Semaine', 'Total'].map((p) => <button key={p} className="pill" disabled title="Bientôt (KIC-10)">{p}</button>)}
        </div>
      </div>
      <div className="split">
        {shown ? <ModeDetail name={playlistName(shown.playlist)} s={shown.stats} /> : <section className="glass"><p className="muted">En attente du premier match…</p></section>}
        <Bilan matches={st.current.matches} />
      </div>
    </>
  )
}

function HistoryView({ st }: { st: AppState }) {
  return (
    <>
      <header className="top"><h2>Historique</h2></header>
      <section className="glass">
        {st.history.length === 0 && <p className="muted">Aucune session enregistrée.</p>}
        {st.history.map((s) => {
          const w = s.matches.filter((m) => m.won).length
          return (
            <div className="line" key={s.id}>
              <span>{new Date(s.startedAt).toLocaleString('fr-FR')} — {s.matches.length} matchs</span>
              <b>{w} V / {s.matches.length - w} D</b>
            </div>
          )
        })}
      </section>
    </>
  )
}

function TotalView({ st }: { st: AppState }) {
  const s = st.totalStats
  return (
    <>
      <header className="top"><h2>Cumul</h2></header>
      <section className="glass">
        <h3>Toutes sessions<span>{s.matches} matchs</span></h3>
        <Cells items={[['Victoires / Défaites', `${s.wins} / ${s.losses}`], ['Taux de victoire', pct(s.winRate)], ...perMatch(s)]} />
      </section>
    </>
  )
}

export function App() {
  const [st, setSt] = useState<AppState | null>(null)
  const [name, setName] = useState('')
  const [view, setView] = useState<View>('session')
  useEffect(() => {
    window.kickoff.getState().then((s) => { setSt(s); setName(s.playerName) })
    window.kickoff.onState(setSt)
  }, [])
  if (!st) return null
  const nav: [View, string][] = [['session', 'Session'], ['history', 'Historique'], ['total', 'Cumul']]
  const initials = (st.playerName.trim().slice(0, 2) || '?').toUpperCase()

  return (
    <div className="app">
      <nav className="side">
        <div className="logo">KICK<b>OFF</b></div>
        <div className="sec">Profil</div>
        <div className="bubbles"><div className="bubble on" title={st.playerName}>{initials}</div></div>
        <div className="who">Suivi : <b>{st.playerName || '—'}</b></div>
        <div className="sec">Navigation</div>
        {nav.map(([v, label]) => (
          <button key={v} className={view === v ? 'navitem on' : 'navitem'} onClick={() => setView(v)}>{label}</button>
        ))}
        <div className={st.current ? (st.connected ? 'cnx ok' : 'cnx wait') : 'cnx'}>
          {st.current ? (st.connected ? '● Jeu connecté' : '○ En attente du jeu…') : '○ Aucune session'}
        </div>
      </nav>
      <main>
        {view === 'session' && <SessionView st={st} name={name} setName={setName} />}
        {view === 'history' && <HistoryView st={st} />}
        {view === 'total' && <TotalView st={st} />}
      </main>
    </div>
  )
}
