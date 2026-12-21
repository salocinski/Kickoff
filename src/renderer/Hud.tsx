import { useEffect, useRef, useState } from 'react'
import type { AppState } from '../shared'
import { computeStats } from '../core/stats'
import { playlistName } from '../core/playlists'
import { lastDelta, streak, tierProgress } from '../core/hud'
import { mmrOf } from '../core/ranks'
import { Cells, perMatch, pct, rankIcon, rankOf } from './App'

const sgn = (n: number): string => (n >= 0 ? '+' : '') + n
const EVENT_MS = 10_000 // durée d'affichage du style « événement » après un nouveau MMR

/** Mini-HUD : fenêtre compacte au premier plan (style au choix dans Paramètres : cartouche ou designs sans fond de KIC-088). Glisser pour la déplacer ; cliquer le corps de la cartouche (ou la pastille) pour déplier. shortcut: la saisie du MMR reste dans la fenêtre principale ; la position n'est pas mémorisée ; fermeture depuis la fenêtre principale pour les styles sans fond. */
export function Hud() {
  const k = window.kickoff
  const [st, setSt] = useState<AppState | null>(null)
  const [open, setOpen] = useState(false)
  const [flash, setFlash] = useState(false)
  const seen = useRef<number | null>(null)
  useEffect(() => { void k.getState().then(setSt); k.onState(setSt) }, [k])
  const style = st?.settings.hudStyle ?? 'carte'
  const s = st?.current
  const own = s ? mmrOf(s.mmr) : []
  // Style « événement » : s'affiche quand un nouveau point MMR arrive (fin de synchronisation), puis disparaît
  useEffect(() => {
    if (seen.current !== null && own.length > seen.current) { setFlash(true); const t = setTimeout(() => setFlash(false), EVENT_MS); seen.current = own.length; return () => clearTimeout(t) }
    seen.current = own.length
  }, [own.length])
  useEffect(() => { setOpen(false) }, [style])
  const toggle = () => { setOpen(!open); void k.resizeHud(!open) }
  const stats = s ? computeStats(s.matches) : null
  const rk = s ? rankOf(s) : null
  const tail = s ? s.matches.slice(-6) : []
  const dots = (cls = '') => <div className={'dots ' + cls}>{tail.map((m) => <i key={m.id} className={m.won ? 'v' : 'd'}>{cls ? '' : m.won ? 'V' : 'D'}</i>)}</div>
  const icon = rk && <img src={rankIcon(rk.r.icon)} alt={rk.r.rank} />
  const big = rk ? String(rk.x.last) : stats ? pct(stats.winRate) : ''
  const dTxt = rk ? (rk.x.delta >= 0 ? '▲ ' : '▼ ') + sgn(rk.x.delta) : stats ? stats.wins + ' V / ' + stats.losses + ' D' : ''
  const dCls = rk && rk.x.delta < 0 ? 'down' : 'up'
  const sub = rk ? rk.r.label + ' · ' + rk.x.mode : s?.playlist ? playlistName(s.playlist) : 'Tous les modes'
  const prog = rk ? tierProgress(rk.x.mode, rk.x.last) : 0

  if (style === 'carte') {
    return (
      <div className={'hudwin ' + (st?.settings.hudDensity ?? 'standard')}>
        <div className="hudbar"><b>KICKOFF</b><button aria-label="Fermer le mini-HUD" title="Fermer" onClick={() => void k.toggleHud()}>✕</button></div>
        <div className="hudbody" role="button" tabIndex={0} title={open ? 'Replier' : 'Voir le détail'} onClick={toggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') toggle() }}>
          {!s || !stats ? (
            <p className="muted">Aucune session en cours</p>
          ) : (
            <>
              <div className="t">
                {icon}
                <div>
                  <div className="mmr">{big} <i className={dCls}>{dTxt}</i></div>
                  <small>{sub}</small>
                </div>
              </div>
              {dots()}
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

  let body
  if (style === 'evenement') {
    const d = lastDelta(own), sr = s ? streak(s.matches) : null, lastWon = s?.matches[s.matches.length - 1]?.won
    body = flash && s && (
      <div className="ev">
        <div className={'hero ' + (d !== null && d < 0 ? 'down' : 'up')}>{d !== null ? sgn(d) : lastWon ? 'Victoire' : 'Défaite'}</div>
        {rk && <div className="mid">{rk.x.last} · {rk.r.label}</div>}
        {sr && <small>Série : {sr.n} {sr.won ? (sr.n > 1 ? 'victoires' : 'victoire') : (sr.n > 1 ? 'défaites' : 'défaite')}</small>}
      </div>
    )
  } else if (!s || !stats) {
    body = <small>Aucune session en cours</small>
  } else if (style === 'texte') {
    body = <><div className="big">{big} <i className={dCls}>{rk ? sgn(rk.x.delta) : dTxt}</i></div><small>{sub}</small></>
  } else if (style === 'ticker') {
    body = <>{icon}<b>{big}</b><i className={dCls}>{dTxt}</i><span className="sep">|</span><span className="dim">{rk ? rk.x.mode : sub}</span><span className="sep">|</span>{dots('mini')}</>
  } else if (style === 'anneau') {
    body = (
      <>
        <div className="ring">
          <svg width="76" height="76" viewBox="0 0 76 76"><circle cx="38" cy="38" r="32" className="trk" /><circle cx="38" cy="38" r="32" className="val" strokeDasharray="201" strokeDashoffset={201 * (1 - prog)} transform="rotate(-90 38 38)" /></svg>
          {icon}
        </div>
        <div><div className="mid">{big}</div><i className={dCls}>{dTxt}</i></div>
      </>
    )
  } else if (style === 'barre') {
    body = (
      <div className="barw">
        <div className="row"><b className="mid">{big}</b><i className={dCls}>{dTxt}</i></div>
        <div className="bar"><i style={{ width: Math.round(prog * 100) + '%' }} /></div>
        <small className="foot"><span>{rk ? rk.r.rank : sub}</span>{rk?.r.nextRank && <span>→ {rk.r.nextRank.label} · {rk.r.nextRank.points}</span>}</small>
      </div>
    )
  } else if (style === 'pastille') {
    body = (
      <>
        <button className="pastille" aria-label={open ? 'Replier' : 'Voir le détail'} onClick={toggle}>{icon ?? <b>{big}</b>}{rk && <span className={'badge ' + dCls}>{sgn(rk.x.delta)}</span>}</button>
        {open && <div className="ext"><div className="mid">{big}</div><small>{sub}</small>{dots('mini')}</div>}
      </>
    )
  } else {
    body = <>{icon}<b>{big}</b>{rk && <i className={dCls}>{sgn(rk.x.delta)}</i>}{dots('mini col')}</>
  }
  return <div className={'hudx ' + style}>{body}</div>
}
