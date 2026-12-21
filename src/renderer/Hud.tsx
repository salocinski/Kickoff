import { useEffect, useState } from 'react'
import type { AppState } from '../shared'
import { computeStats } from '../core/stats'
import { playlistName } from '../core/playlists'
import { Cells, perMatch, pct, rankIcon, rankOf } from './App'

/** Mini-HUD : fenêtre compacte au premier plan. Glisser l'en-tête pour la déplacer, cliquer le corps pour la déplier. shortcut: la saisie du MMR reste dans la fenêtre principale ; la position n'est pas mémorisée. */
export function Hud() {
  const k = window.kickoff
  const [st, setSt] = useState<AppState | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => { void k.getState().then(setSt); k.onState(setSt) }, [k])
  const toggle = () => { setOpen(!open); void k.resizeHud(!open) }
  const s = st?.current
  const stats = s ? computeStats(s.matches) : null
  const rk = s ? rankOf(s) : null
  return (
    <div className={'hudwin ' + (st?.settings.hudDensity ?? 'standard')}>
      <div className="hudbar"><b>KICKOFF</b><button aria-label="Fermer le mini-HUD" title="Fermer" onClick={() => void k.toggleHud()}>✕</button></div>
      <div className="hudbody" role="button" tabIndex={0} title={open ? 'Replier' : 'Voir le détail'} onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') toggle() }}>
        {!s || !stats ? (
          <p className="muted">Aucune session en cours</p>
        ) : (
          <>
            <div className="t">
              {rk && <img src={rankIcon(rk.r.icon)} alt={rk.r.rank} />}
              <div>
                {rk
                  ? <div className="mmr">{rk.x.last} <i className={rk.x.delta >= 0 ? 'up' : 'down'}>{rk.x.delta >= 0 ? '▲ +' : '▼ '}{rk.x.delta}</i></div>
                  : <div className="mmr">{pct(stats.winRate)} <i className="up">{stats.wins} V / {stats.losses} D</i></div>}
                <small>{rk ? rk.r.label + ' · ' + rk.x.mode : s.playlist ? playlistName(s.playlist) : 'Tous les modes'}</small>
              </div>
            </div>
            <div className="dots">{s.matches.slice(-6).map((m) => <i key={m.id} className={m.won ? 'v' : 'd'}>{m.won ? 'V' : 'D'}</i>)}</div>
            {open && (
              <>
                <div className="mmr sm">{pct(stats.winRate)} <i className="up">{stats.wins} V / {stats.losses} D</i></div>
                <Cells items={perMatch(stats).slice(0, 3)} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
