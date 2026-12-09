import { useEffect, useState } from 'react'
import type { AppState } from '../shared'
import type { Stats } from '../core/types'
import { playlistName } from '../core/playlists'

const pct = (x: number) => Math.round(x * 100) + ' %'
const f1 = (x: number) => x.toFixed(1)

function StatsGrid({ s }: { s: Stats }) {
  const items: [string, string][] = [
    ['Matchs', String(s.matches)],
    ['Victoires / Défaites', `${s.wins} / ${s.losses}`],
    ['Taux de victoire', pct(s.winRate)],
    ['Buts / match', f1(s.avgGoals)],
    ['Passes / match', f1(s.avgAssists)],
    ['Tirs / match', f1(s.avgShots)],
    ['Précision de tir', pct(s.shotAccuracy)],
    ['Arrêts / match', f1(s.avgSaves)],
    ['Points / match', f1(s.avgScore)]
  ]
  return (
    <div className="grid">
      {items.map(([k, v]) => (
        <div className="card" key={k}><div className="v">{v}</div><div className="k">{k}</div></div>
      ))}
    </div>
  )
}

export function App() {
  const [st, setSt] = useState<AppState | null>(null)
  const [name, setName] = useState('')
  useEffect(() => {
    window.kickoff.getState().then((s) => { setSt(s); setName(s.playerName) })
    window.kickoff.onState(setSt)
  }, [])
  if (!st) return null
  const k = window.kickoff
  const active = !!st.current

  return (
    <main>
      <h1>Kickoff</h1>
      <section className="row">
        <input
          placeholder="Votre pseudo en jeu"
          value={name}
          disabled={active}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => k.setPlayerName(name)}
        />
        {active ? (
          <button onClick={() => k.stopSession()}>Clôturer la session</button>
        ) : (
          <button disabled={!name.trim()} onClick={async () => { await k.setPlayerName(name); await k.startSession() }}>
            Démarrer la session
          </button>
        )}
        {active && <span className={st.connected ? 'ok' : 'wait'}>{st.connected ? '● Jeu connecté' : '○ En attente du jeu…'}</span>}
      </section>

      {active && (
        <>
          <h2>Session en cours</h2>
          {st.currentByMode.length === 0 && <p className="k">Aucun match terminé pour l'instant.</p>}
          {st.currentByMode.map((m) => (
            <section key={m.playlist}>
              <h3>{playlistName(m.playlist)}</h3>
              <StatsGrid s={m.stats} />
            </section>
          ))}
        </>
      )}
      <h2>Cumul global</h2>
      <StatsGrid s={st.totalStats} />

      <h2>Sessions passées</h2>
      {st.history.length === 0 && <p className="k">Aucune session enregistrée.</p>}
      <ul>
        {st.history.map((s) => {
          const w = s.matches.filter((m) => m.won).length
          return (
            <li key={s.id}>
              {new Date(s.startedAt).toLocaleString('fr-FR')} — {s.matches.length} matchs ({w} V / {s.matches.length - w} D)
            </li>
          )
        })}
      </ul>
    </main>
  )
}
