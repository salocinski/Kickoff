import { useEffect, useRef, useState, type ReactNode } from 'react'
import logoUrl from './assets/logo.svg'
import type { AppState, ProfileInfo, TeamInfo } from '../shared'
import type { MatchRecord, Session, Stats } from '../core/types'
import { playlistName } from '../core/playlists'
import type { MmrPoint } from '../core/types'
import { mmrDeltas, mmrOf, mmrSuggestions, mmrSummary, rankBands, rankDivisions, rankScale, rankInfo, RANK_MODES, sessionRankModes, TEAM_SIZE, type RankMode } from '../core/ranks'
import { dayAxis } from '../core/curveAxis'
import { mateMatches, memberArchive, recentTeams, teamArchiveOf, teamMatches } from '../core/group'
import { TEAM_MAX } from '../core/teams'
import { compareRows, currentAndPrevious } from '../core/compare'
import { records } from '../core/records'
import { retrospective } from '../core/retro'
import { bestDay, byWeekday, MIN_MATCHES } from '../core/weekday'
import { computeStats, computeStatsByMode, goalDiff, inPeriod, type ModeAgg, type Period } from '../core/stats'
import { activeSeason, currentSeason, inSeason, seasonRange, sortSeasons, type Season } from '../core/seasons'

const COLORS = ['#1873ff', '#ff8a1f', '#7c3aed', '#10b981', '#ec4899', '#eab308']
const initials = (n: string) => (n.trim().slice(0, 2) || '?').toUpperCase()

export const pct = (x: number) => Math.round(x * 100) + ' %'
const f1 = (x: number) => x.toFixed(1)
type View = 'session' | 'progress' | 'seasons' | 'teams' | 'settings'

export function Cells({ items }: { items: [string, string][] }) {
  return (
    <div className="cells">
      {items.map(([k, v]) => (
        <div className="cell" key={k}><b>{v}</b><small>{k}</small></div>
      ))}
    </div>
  )
}

export const perMatch = (s: Stats): [string, string][] => [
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

function ModeDetail({ name, s, diff }: { name: string; s: Stats; diff?: { avg: number; n: number } | null }) {
  return (
    <section className="glass">
      <h3>{name}<span>{s.matches} matchs</span></h3>
      <div className="hero">
        <div><div className="n">{pct(s.winRate)}</div><small>victoires · {s.wins} / {s.losses}</small>{diff && <small className={diff.avg >= 0 ? 'diff up' : 'diff down'} title={`Sur ${diff.n} match(s) avec score`}>écart moyen {diff.avg > 0 ? '+' : ''}{diff.avg.toFixed(1).replace('.', ',')} buts</small>}</div>
        <div className="bar"><i style={{ width: pct(s.winRate) }} /></div>
      </div>
      <Cells items={perMatch(s)} />
    </section>
  )
}

// shortcut: le bilan garde le résultat V/D (le score par match est dans la liste des derniers matchs) ; les anciens matchs n'ont pas de score.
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
function Explorer({ session, past, seasons, archive, side, withAll, defaultPeriod = 'session' }: {
  session: MatchRecord[] | null
  past: MatchRecord[]
  seasons: Season[]
  archive: Record<string, ModeAgg[]> // saisons clôturées : totaux par mode (comptent dans Total et Saison)
  side?: ReactNode
  withAll?: boolean
  defaultPeriod?: Period
}) {
  const [period, setPeriod] = useState<Period | 'season'>(defaultPeriod)
  const [seasonId, setSeasonId] = useState('')
  const [mode, setMode] = useState<number | null>(null)
  const periods: [Period | 'season', string][] = [...PERIODS.filter(([p]) => p !== 'session' || session), ...(seasons.length ? [['season', 'Saison'] as [Period | 'season', string]] : [])]
  const p = periods.some(([x]) => x === period) ? period : periods[0][0]
  const bySeason = sortSeasons(seasons).reverse() // plus récente d'abord
  const sid = bySeason.some((s) => s.id === seasonId) ? seasonId : (currentSeason(seasons, Date.now()) ?? bySeason[0])?.id ?? ''
  const scope = (se: MatchRecord[] | null, pa: MatchRecord[], ar: Record<string, ModeAgg[]>) => {
    const all = [...pa, ...(se ?? [])]
    return {
      ms: p === 'session' ? (se ?? []) : p === 'season' ? inSeason(all, seasons, sid) : inPeriod(all, p, Date.now()),
      extra: p === 'total' ? Object.values(ar).flat() : p === 'season' ? (ar[sid] ?? []) : []
    }
  }
  const { ms, extra } = scope(session, past, archive)
  const byMode = computeStatsByMode(ms, extra)
  const tabs = [...(withAll && byMode.length ? [{ playlist: ALL, stats: computeStats(ms, extra) }] : []), ...byMode]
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
          {p === 'season' && (
            <select className="sel" aria-label="Saison" value={sid} onChange={(e) => setSeasonId(e.target.value)}>
              {bySeason.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </div>
      </div>
      <div className={side ? 'split' : undefined}>
        {shown ? (
          <ModeDetail name={shown.playlist === ALL ? 'Tous les modes' : playlistName(shown.playlist)} s={shown.stats} diff={goalDiff(shown.playlist === ALL ? ms : ms.filter((m) => m.playlist === shown.playlist))} />
        ) : (
          <section className="glass"><p className="muted">{p === 'session' ? 'En attente du premier match…' : 'Aucun match sur cette période.'}</p></section>
        )}
        {side}
      </div>
    </>
  )
}

// Icônes officielles de rang (© Psyonix) : usage personnel, dépôt privé ; ne pas diffuser sans accord (voir KIC-27)
const RANK_ICONS = import.meta.glob('./assets/ranks/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
export const rankIcon = (key: string) => RANK_ICONS[`./assets/ranks/${key}.png`]

/** MMR de départ du profil portant ce pseudo ('' = profil suivi), saisi dans les Paramètres. */
const baseOf = (st: AppState, who: string): MmrPoint[] => st.profiles.find((p) => p.name.toLowerCase() === (who || st.playerName).toLowerCase())?.mmr ?? []

/** MMR saisi à la main (l'API Stats n'en envoie pas) : un bloc par mode, rang, division et points jusqu'aux prochains paliers. */
/** Reprise du dernier MMR connu par mode : une proposition, un clic pour la confirmer (devient une vraie saisie).
 *  shortcut: « Ignorer » n'est pas mémorisé (la proposition revient au prochain affichage de la page). */
function MmrResume({ history, s, who = '', mode, base }: { history: Session[]; s: Session; who?: string; mode?: RankMode; base: MmrPoint[] }) {
  const [skip, setSkip] = useState<string[]>([])
  const list = mmrSuggestions(s, history, who, base).filter((x) => !skip.includes(x.mode) && (!mode || x.mode === mode))
  if (list.length === 0) return null
  return (
    <section className="card resume">
      {list.map((x) => (
        <div className="resumerow" key={x.mode}>
          <span>Reprendre <b>{x.mode} · {x.mmr} MMR</b>{who ? ' pour ' + who : ''} <small>(saisi le {new Date(x.at).toLocaleDateString('fr-FR')})</small> ?</span>
          <button className="btn small" type="button" onClick={() => void window.kickoff.setMmr(x.mode, x.mmr, who || undefined)}>Reprendre</button>
          <button className="pill" type="button" onClick={() => setSkip([...skip, x.mode])}>Ignorer</button>
        </div>
      ))}
    </section>
  )
}

/** Un espace par joueur : rang, MMR, variation, palier suivant, saisie et (groupe) bannière de reprise, sans clic préalable. */
function PlayerSlot({ s, mode, id, label, history, base }: { s: Session; mode: RankMode; id: string; label: string; history: Session[]; base: MmrPoint[] }) {
  const [val, setVal] = useState('')
  const [bad, setBad] = useState(false)
  const x = mmrSummary(s.mmr, id).find((m) => m.mode === mode)
  const r = x ? rankInfo(mode, x.last) : null
  const send = async () => {
    const ok = val.trim() !== '' && (await window.kickoff.setMmr(mode, Number(val), id || undefined))
    setBad(!ok)
    if (ok) setVal('')
  }
  return (
    <div className={id === '' ? 'pslot me' : 'pslot'}>
      <div className="pswho"><span className="psav">{label.slice(0, 2).toUpperCase()}</span><b>{label}</b>{id === '' && <em>vous</em>}</div>
      <div className="psrk">
        {r ? <img src={rankIcon(r.icon)} alt={r.rank} /> : <span className="psnone">?</span>}
        <div>
          {x && r ? (
            <>
              <b>{r.label}</b>
              <span>{x.last} MMR <i className={x.delta >= 0 ? 'up' : 'down'}>{x.delta >= 0 ? '+' : ''}{x.delta}</i></span>
              {r.nextDivision && r.nextRank && r.nextDivision.points !== r.nextRank.points && <small>Prochaine division · {r.nextDivision.label} : +{r.nextDivision.points}</small>}
              <small>{r.nextRank ? 'Prochain rang · ' + r.nextRank.label + ' : +' + r.nextRank.points : 'Rang maximal atteint'}</small>
            </>
          ) : <small>Saisissez le MMR affiché dans le jeu</small>}
        </div>
      </div>
      {s.group && <MmrResume history={history} s={s} who={id} mode={mode} base={base} />}
      <form className="psentry" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <input type="number" min={0} max={3000} value={val} onChange={(e) => setVal(e.target.value)} placeholder={String(x?.last ?? 'MMR')} aria-label={'MMR de ' + label} />
        <button className="btn small" type="submit" disabled={val.trim() === ''}>↻ Mettre à jour</button>
      </form>
      {bad && <small className="err">Valeur invalide : entier entre 0 et 3000.</small>}
    </div>
  )
}

/** Rang et MMR : un espace par joueur de l'équipe, selon le mode de la session (1v1 → 1, 2v2 → 2, 3v3 → 3). */
function RankPanel({ s, me, history, baseOf }: { s: Session; me: string; history: Session[]; baseOf: (who: string) => MmrPoint[] }) {
  const [pick, setPick] = useState<RankMode>('2v2')
  const found = sessionRankModes(s)
  const modes = found.length ? found : [pick]
  const players = [['', me] as const, ...(s.group?.mates ?? []).map((m) => [m, m] as const)]
  return (
    <section className="glass">
      <h3>Rang et MMR</h3>
      {found.length === 0 && (
        <div className="pills" role="group" aria-label="Mode classé">
          {RANK_MODES.map((m) => <button key={m} type="button" className={m === pick ? 'pill on' : 'pill'} onClick={() => setPick(m)}>{m}</button>)}
        </div>
      )}
      {modes.map((mode) => (
        <div key={mode}>
          {modes.length > 1 && <h4 className="psmode">{mode}</h4>}
          <div className="pslots">
            {players.slice(0, TEAM_SIZE[mode]).map(([id, label]) => <PlayerSlot key={id + mode} s={s} mode={mode} id={id} label={label} history={history} base={baseOf(id)} />)}
          </div>
        </div>
      ))}
    </section>
  )
}

// shortcut: liste des modes proposés au démarrage (ceux connus de la table des noms) ; un mode inconnu reste « Tous les modes »
const START_MODES = [0, 10, 11, 13, 12, 1, 2, 3]

/** Démarrage : session solo, de groupe (coéquipiers au choix) ou d'une équipe enregistrée (joueurs fixes), et mode de jeu joué. */
function StartForm({ st }: { st: AppState }) {
  const k = window.kickoff
  const others = st.profiles.filter((p) => p.id !== st.activeProfileId)
  const [kind, setKind] = useState<'solo' | 'group' | 'team'>('solo')
  const [playlist, setPlaylist] = useState(0)
  const [mates, setMates] = useState<string[]>([])
  const [team, setTeam] = useState('')
  const [teamId, setTeamId] = useState('')
  const recent = recentTeams(st.history, others)
  const chosen = st.teams.find((t) => t.id === teamId) ?? st.teams.find((t) => t.available)
  const toggle = (id: string) => setMates((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length < 2 ? [...m, id] : m))
  const why = (t: TeamInfo) => (t.available ? t.members.length + ' joueurs' : t.incomplete ? "indisponible : un joueur n'existe plus" : "indisponible : vous n'en faites pas partie")
  return (
    <>
      <p className="muted">Profil suivi : <b>{st.playerName}</b>. Choisissez le type de session puis démarrez.</p>
      <div className="pills">
        <button className={kind === 'solo' ? 'pill on' : 'pill'} onClick={() => setKind('solo')}>Solo</button>
        <button className={kind === 'group' ? 'pill on' : 'pill'} onClick={() => setKind('group')}>Groupe</button>
        <button className={kind === 'team' ? 'pill on' : 'pill'} onClick={() => setKind('team')}>Équipe</button>
      </div>
      <div className="opts">
        <label>Mode de jeu{' '}
          <select className="sel" value={playlist} onChange={(e) => setPlaylist(Number(e.target.value))} aria-label="Mode de jeu">
            {START_MODES.map((id) => <option key={id} value={id}>{id === 0 ? 'Tous les modes' : playlistName(id)}</option>)}
          </select>
        </label>
        {playlist !== 0 && <small className="muted">Les matchs d'un autre mode ne seront pas enregistrés.</small>}
      </div>
      {kind === 'group' && (others.length === 0 ? (
        <p className="muted">Créez d'abord le profil de votre coéquipier (bouton + de la barre latérale).</p>
      ) : (
        <div className="opts">
          {recent.length > 0 && (
            <div className="pills" aria-label="Équipes récentes" style={{ flexBasis: '100%' }}>
              {recent.map((t) => (
                <button key={t.name + t.mateIds.join()} className="pill" title="Reprendre cette équipe" onClick={() => { setMates(t.mateIds); setTeam(t.name) }}>
                  {t.name || 'Sans nom'} · {t.mateIds.map((id) => others.find((p) => p.id === id)?.name).join(', ')}
                </button>
              ))}
            </div>
          )}
          <span>Coéquipiers (2 au plus)</span>
          {others.map((p) => (
            <label key={p.id} className="chk"><input type="checkbox" checked={mates.includes(p.id)} onChange={() => toggle(p.id)} /> {p.name}</label>
          ))}
          <input aria-label="Nom de l'équipe" placeholder="Nom de l'équipe (facultatif)" maxLength={64} value={team} onChange={(e) => setTeam(e.target.value)} />
        </div>
      ))}
      {kind === 'team' && (st.teams.length === 0 ? (
        <p className="muted">Aucune équipe enregistrée. Créez-en une dans la page Équipes.</p>
      ) : (
        <>
          <div className="tmlist">
            {st.teams.map((t) => (
              <button key={t.id} className={chosen?.id === t.id ? 'tmcard on' : 'tmcard'} disabled={!t.available} onClick={() => setTeamId(t.id)}>
                <b>{t.name}</b><small>{why(t)}</small>
              </button>
            ))}
          </div>
          {chosen?.available && (
            <>
              <p className="tmnote">Joueurs enregistrés de « {chosen.name} » · non modifiable</p>
              <div className="tmwho">
                {chosen.members.map((m) => (
                  <span key={m.id}><i className="tmav" style={{ background: COLORS[st.profiles.findIndex((p) => p.id === m.id) % COLORS.length] }}>{initials(m.name)}</i>{m.name}{m.id === st.activeProfileId && <small className="tmnote"> (vous)</small>}</span>
                ))}
              </div>
            </>
          )}
        </>
      ))}
      <button className="btn" disabled={(kind === 'group' && mates.length === 0) || (kind === 'team' && !chosen?.available)} onClick={() => k.startSession({ playlist, ...(kind === 'group' ? { mateIds: mates, team } : {}), ...(kind === 'team' && chosen ? { teamId: chosen.id } : {}) })}>Démarrer la session</button>
    </>
  )
}

const flat = (a: Record<string, ModeAgg[]>) => Object.values(a).flat()
const COLS = ['Buts', 'Passes', 'Arrêts', 'Tirs', 'Précision', 'Points']
const rowCells = (s: Stats): string[] => { const m = perMatch(s); return [String(s.matches), pct(s.winRate), ...[0, 1, 4, 2, 3, 5].map((i) => m[i][1])] }

/** Cartouche du haut : stats globales à la place du MMR (saisi automatiquement) ; ↻ seul, en haut à droite, ouvre la saisie manuelle si la lecture a échoué. */
function GlobalCartouche({ title, stats, matches, perso, onRefresh }: { title: string; stats: Stats; matches: MatchRecord[]; perso?: ReactNode; onRefresh: () => void }) {
  return (
    <div className="card cartouche g">
      <h4>{title}</h4>
      <div className="bigline">{pct(stats.winRate)} <i>{stats.wins} V / {stats.losses} D</i> <small>{stats.matches} matchs · tous modes</small></div>
      <Cells items={perMatch(stats)} />
      <div className="dots">{matches.slice(-6).map((m) => <i key={m.id} className={m.won ? 'v' : 'd'}>{m.won ? 'V' : 'D'}</i>)}</div>
      {perso && <div className="perso">{perso}</div>}
      <button className="rf" title="Mettre à jour le MMR (si la lecture automatique a échoué)" aria-label="Mettre à jour le MMR" onClick={onRefresh}>↻</button>
    </div>
  )
}

/** Carte de session : résultats de la session et un rang par joueur (MMR, variation, prochain rang). */
function SessionCard({ s, me }: { s: Session; me: string }) {
  const stats = computeStats(s.matches)
  const mode = sessionRankModes(s)[0]
  const players = [['', me] as const, ...(s.group?.mates ?? []).map((m) => [m, m] as const)].slice(0, mode ? TEAM_SIZE[mode] : 1)
  return (
    <div className="card">
      <h4>Session · {stats.matches} match{stats.matches > 1 ? 's' : ''}</h4>
      <div className="bigline">{pct(stats.winRate)} <i>{stats.wins} V / {stats.losses} D</i></div>
      <small>{s.playlist ? playlistName(s.playlist) : 'Tous les modes'}</small>
      <div className="rk2">
        {players.map(([id, label]) => {
          const x = mode ? mmrSummary(s.mmr, id).find((m) => m.mode === mode) : undefined
          const r = x && mode ? rankInfo(mode, x.last) : null
          return (
            <div className="r" key={id}>
              {players.length > 1 && <span className="who">{label}</span>}
              {x && r ? (
                <>
                  <span><b>{r.label}</b></span>
                  <span><b>{x.last}</b> MMR <b className={x.delta >= 0 ? 'up' : 'down'}>{x.delta >= 0 ? '▲ +' : '▼ '}{x.delta}</b></span>
                  <span>{r.nextRank ? <>Prochain : <b>+{r.nextRank.points}</b></> : 'Rang maximal'}</span>
                </>
              ) : <span>MMR inconnu · ↻ pour le saisir</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Tableau par joueur : session en cours | global, moyennes par match ; la première ligne est l'équipe. */
function PlayersTable({ rows, globalLabel }: { rows: { label: string; session: Stats; global: Stats }[]; globalLabel: string }) {
  const head = ['Matchs', 'Victoires', ...COLS]
  const ths = head.map((c, i) => <th key={c} className={i === 0 ? 'sep' : undefined}>{c}</th>)
  const tds = (s: Stats) => rowCells(s).map((v, i) => <td key={i} className={i === 0 ? 'sep' : undefined}>{v}</td>)
  return (
    <table className="board wide">
      <thead>
        <tr className="grp"><th /><th colSpan={8} className="sep">Session en cours (par match)</th><th colSpan={8} className="sep">{globalLabel} (par match)</th></tr>
        <tr><th>Joueur</th>{ths}{ths}</tr>
      </thead>
      <tbody>{rows.map((r, i) => <tr key={r.label} className={i === 0 ? 'team' : undefined}><th>{r.label}</th>{tds(r.session)}{tds(r.global)}</tr>)}</tbody>
    </table>
  )
}

/** Derniers matchs de la session (score, variation de MMR du profil suivi, heure). */
function LastMatches({ s }: { s: Session }) {
  const deltas = mmrDeltas(s.matches, s.mmr)
  return (
    <section className="card list">
      <small>Derniers matchs de la session</small>
      {s.matches.length === 0 && <p className="muted">Aucun match terminé pour l'instant.</p>}
      {s.matches.slice(-5).reverse().map((m) => (
        <div className="line" key={m.id}>
          <b className={m.won ? 'w' : 'x'}>{m.won ? 'V' : 'D'}</b>
          <span>{playlistName(m.playlist)}</span>
          {m.goalsFor !== undefined && m.goalsAgainst !== undefined
            ? <span className="score">{m.goalsFor} – {m.goalsAgainst}</span>
            : <span className="muted">{m.goals} buts · {m.assists} passes · {m.saves} arrêts</span>}
          <DeltaCell d={deltas.get(m.id)} />
          <span className="muted">{new Date(m.endedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      ))}
    </section>
  )
}

/** Session de groupe ou d'équipe : cartouches (stats globales, session et rangs), tableau Équipe + joueurs (ordre alphabétique),
 *  derniers matchs, bilan, puis l'explorateur de l'équipe. Le global du tableau = matchs joués ensemble (le jeu ne donne pas l'historique perso d'un coéquipier). */
function GroupSession({ st }: { st: AppState }) {
  const s = st.current!
  const g = s.group!
  const [mmrOpen, setMmrOpen] = useState(false)
  const pastTeam = st.history.filter((x) => x.group?.name === g.name).flatMap((x) => x.matches)
  const allTeam = [...pastTeam, ...s.matches]
  const teamArch = teamArchiveOf(st.teamArchive, g.name, st.playerName)
  const teamStats = computeStats(teamMatches(allTeam), flat(teamArch))
  const mine = computeStats([...pastMatches(st), ...s.matches], flat(st.archive)) // tous les matchs du profil suivi, tous modes
  const players = [
    { label: st.playerName, id: '', session: computeStats(s.matches), global: computeStats(allTeam, flat(memberArchive(st.teamArchive, g.name, st.playerName))) },
    ...g.mates.map((m) => ({ label: m, id: m, session: computeStats(mateMatches(s.matches, m)), global: computeStats(mateMatches(allTeam, m), flat(memberArchive(st.teamArchive, g.name, m))) }))
  ].sort((x, y) => x.label.localeCompare(y.label, 'fr', { sensitivity: 'base' }))
  const rows = [{ label: 'Équipe', session: computeStats(teamMatches(s.matches)), global: teamStats }, ...players]
  const team = g.teamId !== undefined
  return (
    <>
      <p className="muted">{team ? 'Équipe' : 'Groupe'} <b>{g.name}</b></p>
      <div className="hud g">
        <GlobalCartouche
          title={team ? 'Stats globales · Équipe « ' + g.name + ' »' : 'Stats globales · ' + st.playerName}
          stats={team ? teamStats : mine} matches={s.matches} onRefresh={() => setMmrOpen(!mmrOpen)}
          perso={team ? <>Global perso (tous matchs) — <b>{st.playerName}</b> {pct(mine.winRate)} · {mine.matches} matchs</> : undefined} />
        <SessionCard s={s} me={st.playerName} />
      </div>
      {['', ...g.mates].map((id) => <MmrResume key={id} history={st.history} s={s} who={id} base={baseOf(st, id)} />)}
      {mmrOpen && <RankPanel s={s} me={st.playerName} history={st.history} baseOf={(w) => baseOf(st, w)} />}
      <section className="glass">
        <h3>Statistiques par joueur<span>{team ? 'Équipe enregistrée · joueurs fixes' : 'Équipe = matchs joués ensemble'}</span></h3>
        <PlayersTable rows={rows} globalLabel={'Global ' + (team ? 'équipe' : 'ensemble') + ' (matchs joués ensemble)'} />
      </section>
      <div className="two"><LastMatches s={s} /><Bilan matches={s.matches} /></div>
      <Explorer session={teamMatches(s.matches)} past={teamMatches(pastTeam)} seasons={st.seasons} archive={teamArch} />
    </>
  )
}

/** Dernier mode saisi pour le MMR et son résumé de session. */
/** Variation de MMR d'un match (▲/▼) ; « · N matchs » si une seule saisie couvre plusieurs matchs. */
function DeltaCell({ d }: { d?: { delta: number; span: number } }) {
  if (!d) return <span className="delta" />
  return (
    <span className={d.delta >= 0 ? 'delta up' : 'delta down'} title={d.span > 1 ? `Variation sur ${d.span} matchs (une seule saisie de MMR)` : undefined}>
      {d.delta >= 0 ? '▲ +' : '▼ '}{d.delta}{d.span > 1 ? ` · ${d.span} matchs` : ''}
    </span>
  )
}

export function rankOf(s: Session) {
  const own = mmrOf(s.mmr)
  const last = own[own.length - 1]
  const x = last ? mmrSummary(own).find((m) => m.mode === last.mode) : undefined
  return x ? { x, r: rankInfo(x.mode, x.last) } : null
}

/** Session solo : cartouche de rang, info session, cartes (dernier match, prochain palier, saison), derniers matchs, puis l'explorateur par mode. */
function SoloSession({ st, s }: { st: AppState; s: Session }) {
  const [mmrOpen, setMmrOpen] = useState(false)
  const mine = computeStats([...pastMatches(st), ...s.matches], flat(st.archive)) // tous les matchs du profil suivi, tous modes
  const rk = rankOf(s)
  const season = currentSeason(st.seasons, Date.now())
  const sm = season ? computeStats(inSeason([...pastMatches(st), ...s.matches], st.seasons, season.id)) : null
  return (
    <>
      <div className="hud g">
        <GlobalCartouche title={'Stats globales · ' + st.playerName} stats={mine} matches={s.matches} onRefresh={() => setMmrOpen(!mmrOpen)} />
        <SessionCard s={s} me={st.playerName} />
      </div>
      <MmrResume history={st.history} s={s} base={baseOf(st, '')} />
      {mmrOpen && <RankPanel s={s} me={st.playerName} history={st.history} baseOf={(w) => baseOf(st, w)} />}
      <div className="cards">
        <Bilan matches={s.matches} />
        <section className="card">
          <small>Prochain palier</small>
          {rk?.r.nextDivision ? <div className="big">+{rk.r.nextDivision.points} → {rk.r.nextDivision.label}</div> : <div className="big">{rk ? 'Rang maximal atteint' : '—'}</div>}
          {rk?.r.nextRank && <div className="line"><span>{rk.r.nextRank.label}</span><b>+{rk.r.nextRank.points}</b></div>}
          {!rk && <small>Saisissez votre MMR avec ↻</small>}
        </section>
        <section className="card">
          <small>{season ? season.name : 'Saison'}</small>
          {sm ? (
            <>
              <div className="big">{sm.matches} matchs · {pct(sm.winRate)}</div>
              <div className="line"><span>Victoires</span><b>{sm.wins} V / {sm.losses} D</b></div>
              <div className="line"><span>Précision de tir</span><b>{pct(sm.shotAccuracy)}</b></div>
            </>
          ) : <div className="big">Aucune saison</div>}
        </section>
      </div>
      {s.matches.length > 0 && <LastMatches s={s} />}
      <Explorer session={s.matches} past={pastMatches(st)} seasons={st.seasons} archive={st.archive} />
    </>
  )
}

/** Durée lisible : « 1 h 05 » ou « 42 min ». */
const fmtDuration = (ms: number) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min` }

/** Rétrospective affichée à l'arrêt d'une session (au moins un match). shortcut: pas d'export en image ; fermeture par Échap ou le bouton. */
function RetroModal({ s, st, onClose }: { s: Session; st: AppState; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const past = st.history.filter((h) => h.id !== s.id).flatMap((h) => h.matches)
  const r = retrospective(s, past, Date.now())
  const sign = (n: number) => (n > 0 ? '+' : '') + n
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal glass retro" role="dialog" aria-modal="true" aria-labelledby="retro-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="retro-title">Rétrospective de session</h3>
        <p className="muted">{fmtDuration(r.durationMs)} · {r.matches} matchs · {r.wins} V / {r.losses} D</p>
        <Cells items={[['Victoires', pct(r.wins / r.matches)], ['Meilleur match', r.best ? `${r.best.score} pts` : '—'], ['Meilleure série de victoires', String(r.winStreak)]]} />
        {r.mmr.map((x) => (
          <div className="line" key={x.mode}><span>MMR {x.mode}</span><b>{x.first} → {x.last} ({sign(x.delta)})</b></div>
        ))}
        {r.modes.map((x) => (
          <div className="line" key={x.playlist}>
            <span>{playlistName(x.playlist)} · {x.matches} matchs</span>
            <b>{pct(x.winRate)} de victoires{x.usualWinRate !== null ? ` (habituel ${pct(x.usualWinRate)})` : ''} · précision {pct(x.shotAccuracy)}{x.usualAccuracy !== null ? ` (${pct(x.usualAccuracy)})` : ''}</b>
          </div>
        ))}
        <button ref={closeRef} className="pill on" onClick={onClose}>Fermer</button>
      </div>
    </div>
  )
}

function SessionView({ st }: { st: AppState }) {
  const k = window.kickoff
  const [retro, setRetro] = useState<Session | null>(null)
  if (!st.current) {
    return (
      <>
        {retro && <RetroModal s={retro} st={st} onClose={() => setRetro(null)} />}
        <header className="top"><h2>Nouvelle session</h2></header>
        <GameSetup game={st.game} />
        <section className="glass start">
          {st.activeProfileId ? (
            <>
              <StartForm st={st} />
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
        <h2>Session en cours <span>· {st.playerName}{st.current.playlist ? ' · ' + playlistName(st.current.playlist) : ''}</span></h2>
        <div className="acts">
          <button className="pill" title="Petite fenêtre au premier plan (visible en jeu en plein écran fenêtré ou sans bordure)" onClick={() => void k.toggleHud()}>Mini-HUD</button>
          <button className="btn" onClick={() => { setRetro(st.current!.matches.length ? st.current! : null); void k.stopSession() }}>Arrêter</button>
        </div>
      </header>
      {st.autoMmr && <p className="muted">MMR automatique : {st.autoMmr}</p>}
      {st.current.group ? (
        <GroupSession st={st} />
      ) : (
        <SoloSession st={st} s={st.current} />
      )}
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

const dayText = (ms: number) => new Date(ms).toLocaleDateString('fr-FR')

/** Saisons : définies à la main (début ; la fin est le début de la suivante) + comparaison des résultats. */
function SeasonsView({ st }: { st: AppState }) {
  const [name, setName] = useState('')
  const [day, setDay] = useState(() => new Date().toLocaleDateString('sv-SE')) // AAAA-MM-JJ, heure locale
  const [ok, setOk] = useState(true)
  const k = window.kickoff
  const all = [...pastMatches(st), ...(st.current?.matches ?? [])]
  const active = activeSeason(st.seasons, Date.now())?.id
  return (
    <>
      <header className="top"><h2>Saisons</h2></header>
      <section className="glass">
        {st.seasons.length === 0 && <p className="muted">Aucune saison. Ajoutez la première : elle commence à la date choisie et se termine au début de la suivante.</p>}
        {sortSeasons(st.seasons).reverse().map((s) => {
          const [from, to] = seasonRange(st.seasons, s.id)!
          const x = computeStats(inSeason(all, st.seasons, s.id), st.archive[s.id] ?? [])
          return (
            <div className="hrow" key={s.id}>
              <div className="line">
                <span>{s.name} · du {dayText(from)} {Number.isFinite(to) ? (s.end !== undefined ? 'clôturée le ' : 'au ') + dayText(to - 1) : '(en cours)'}{st.archive[s.id] && ' · moyennes uniquement'}</span>
                <b>{x.matches} matchs · {x.wins} V / {x.losses} D · {pct(x.winRate)} · {pct(x.shotAccuracy)} précision</b>
              </div>
              <small className="avgs">
                {s.id === active && <><button className="link" disabled={!!st.current} title={st.current ? 'Arrêtez la session en cours pour clôturer la saison' : undefined} onClick={() => { if (confirm('Clôturer la saison « ' + s.name + ' » maintenant ?\n\nLe détail des matchs de cette saison sera remplacé par les moyennes (irréversible), sauf ceux de la semaine en cours, compactés ensuite. Une copie du fichier de données est conservée.')) k.closeSeason(s.id) }}>Clôturer la saison</button>{' · '}</>}
                {s.end !== undefined && <><button className="link" onClick={() => k.reopenSeason(s.id)}>Rouvrir</button>{' · '}</>}
                <button className="link" onClick={() => { if (confirm('Supprimer la saison « ' + s.name + ' » ? Les matchs sont conservés.')) k.removeSeason(s.id) }}>Supprimer</button>
              </small>
            </div>
          )
        })}
      </section>
      <form
        className="glass seasonform"
        onSubmit={async (e) => { e.preventDefault(); const r = await k.addSeason(name, day); setOk(r); if (r) setName('') }}
      >
        <input aria-label="Nom de la saison" placeholder="Nom (ex. Saison 20)" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Date de début" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <button className="pill on" type="submit">Ajouter</button>
        {!ok && <span className="muted">Nom vide ou déjà pris, ou date déjà utilisée.</span>}
      </form>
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
          const m = computeStats(s.matches)
          return (
            <div className="hrow" key={s.id}>
              <div className="line">
                <span>{new Date(s.startedAt).toLocaleString('fr-FR')} — {m.matches} matchs{s.group ? ' · ' + s.group.name : ''}</span>
                <b>{m.wins} V / {m.losses} D · {pct(m.winRate)}</b>
              </div>
              <small className="avgs">
                {f1(m.avgGoals)} buts · {f1(m.avgAssists)} passes · {f1(m.avgShots)} tirs · {pct(m.shotAccuracy)} précision · {f1(m.avgSaves)} arrêts · {Math.round(m.avgScore)} pts / match
              </small>
              {mmrSummary(s.mmr).length > 0 && (
                <small className="avgs">MMR : {mmrSummary(s.mmr).map((x) => `${x.mode} ${x.first} → ${x.last} (${x.delta >= 0 ? '+' : ''}${x.delta})`).join(' · ')}</small>
              )}
            </div>
          )
        })}
      </section>
    </>
  )
}

/** Équipes : pour chaque nom d'équipe, stats d'équipe et de chaque joueur (sessions en détail + saisons clôturées). */
function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={on ? 'swt on' : 'swt'} onClick={() => onChange(!on)}><i /></button>
}

/** Paramètres : profil principal et profils masqués de la barre latérale, réglages de l'application, sauvegarde des données. */
/** Saisie du MMR de départ d'un profil, un champ par mode ; la valeur est enregistrée à la validation du champ (Entrée ou sortie du champ). */
function ProfileMmr({ p }: { p: ProfileInfo }) {
  const [bad, setBad] = useState('')
  const save = async (mode: RankMode, raw: string) => {
    const known = p.mmr?.find((x) => x.mode === mode)?.mmr
    if (raw.trim() === '' || Number(raw) === known) return setBad('')
    setBad((await window.kickoff.setProfileMmr(p.id, mode, Number(raw))) ? '' : mode)
  }
  return (
    <div className="strow">
      <div className="stgrow"><b>{p.name}</b>{bad && <small className="err">Valeur invalide ({bad}) : entier entre 0 et 3000.</small>}</div>
      {RANK_MODES.map((mode) => {
        const pt = p.mmr?.find((x) => x.mode === mode)
        return (
          <label className="mmrfield" key={mode + (pt?.mmr ?? '')} title={pt ? 'Saisi le ' + new Date(pt.at).toLocaleDateString('fr-FR') : 'Pas encore saisi'}>
            {mode}
            <input type="number" min={0} max={3000} defaultValue={pt?.mmr} placeholder="MMR" aria-label={'MMR ' + mode + ' de ' + p.name}
              onBlur={(e) => void save(mode, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          </label>
        )
      })}
    </div>
  )
}

function SettingsView({ st }: { st: AppState }) {
  const k = window.kickoff
  const locked = !!st.current
  const [msg, setMsg] = useState('')
  const [wipeHistory, setWipeHistory] = useState(false)
  const [wipeAll, setWipeAll] = useState(false)
  const say: Record<string, string> = { ok: '', cancel: '', invalid: 'Fichier illisible ou sans profil : rien n\'a été modifié.', busy: 'Arrêtez la session avant de restaurer.' }
  const mainName = st.profiles.find((p) => p.id === st.mainProfileId)?.name
  return (
    <>
      <header className="top"><h2>Paramètres</h2></header>
      <section className="glass">
        <h3>Profils</h3>
        <p className="muted">Le profil principal{mainName ? ' (' + mainName + ')' : ''} est suivi à chaque lancement et reste toujours affiché dans la barre latérale.</p>
        {st.profiles.length === 0 && <p className="muted">Aucun profil : créez-en un avec le bouton + de la barre latérale.</p>}
        {st.profiles.map((p, i) => {
          const main = p.id === st.mainProfileId, following = p.id === st.activeProfileId
          return (
            <div className="strow" key={p.id}>
              <i className="tmav lg" style={{ background: COLORS[i % COLORS.length] }}>{initials(p.name)}</i>
              <div className="stgrow"><b>{p.name}</b><small>{following ? 'suivi actuellement' : main ? 'profil principal' : p.hidden ? 'masqué de la barre latérale' : 'visible dans la barre latérale'}</small></div>
              {main ? <span className="sttag">★ Principal</span> : <button className="pill" onClick={() => k.setProfileHidden(p.id, !p.hidden)} title={p.hidden ? 'Afficher dans la barre latérale' : 'Masquer de la barre latérale'}>{p.hidden ? 'Masqué' : 'Visible'}</button>}
              <button className="pill" disabled={locked || following} onClick={() => k.selectProfile(p.id)}>Suivre</button>
              {!main && <button className="pill" onClick={() => k.setMainProfile(p.id)}>Définir principal</button>}
            </div>
          )
        })}
        {locked && <p className="muted">Pendant une session, le changement de profil est bloqué.</p>}
      </section>
      {st.profiles.length > 0 && (
        <section className="glass">
          <h3>MMR de départ</h3>
          <p className="muted">À renseigner pour un joueur déjà enregistré : la valeur sert de base à la lecture automatique et à la reprise du MMR au début d'une session. Une valeur plus récente (session, lecture automatique) la remplace.</p>
          {st.profiles.map((p) => <ProfileMmr key={p.id} p={p} />)}
        </section>
      )}
      <section className="glass">
        <h3>Application</h3>
        <div className="strow">
          <div className="stgrow"><b>Lancer Kickoff au démarrage de Windows</b><small>L'application s'ouvre avec votre session Windows (version installée).</small></div>
          <Switch on={st.settings.openAtLogin} label="Lancer Kickoff au démarrage de Windows" onChange={(v) => void k.setSetting('openAtLogin', v)} />
        </div>
        <div className="strow">
          <div className="stgrow"><b>Ouvrir le mini-HUD au début d'une session</b><small>La petite fenêtre au premier plan s'affiche seule au démarrage du suivi.</small></div>
          <Switch on={st.settings.autoHud} label="Ouvrir le mini-HUD au début d'une session" onChange={(v) => void k.setSetting('autoHud', v)} />
        </div>
      </section>
      <section className="glass">
        <h3>Données</h3>
        <div className="strow">
          <div className="stgrow"><b>Sauvegarde</b><small>Exporte tous vos profils, sessions, saisons et équipes dans un fichier. La restauration remplace les données actuelles après confirmation (copie de sécurité faite avant).</small></div>
          <button className="pill" onClick={() => k.exportData().then((r) => setMsg(say[r] ?? ''))}>Exporter…</button>
          <button className="pill" disabled={locked} onClick={() => k.restoreData().then((r) => setMsg(say[r] ?? ''))}>Restaurer…</button>
        </div>
        <div className="strow">
          <div className="stgrow">
            <b>Effacer des données</b>
            <small>Cochez ce qui doit être supprimé : une confirmation détaille le contenu avant toute suppression. Irréversible, copies de sécurité automatiques comprises (exportez d'abord si besoin).</small>
            <div className="stchecks">
              <label className="chk"><input type="checkbox" checked={wipeHistory || wipeAll} disabled={wipeAll} onChange={(e) => setWipeHistory(e.target.checked)} /> Historique : sessions et moyennes des saisons clôturées, de tous les profils</label>
              <label className="chk"><input type="checkbox" checked={wipeAll} onChange={(e) => setWipeAll(e.target.checked)} /> Tout : profils, saisons, équipes et réglages (repart comme à la première installation)</label>
            </div>
          </div>
          <button className="pill danger" disabled={locked || !(wipeHistory || wipeAll)} onClick={() => k.eraseData({ history: wipeHistory, all: wipeAll }).then((r) => {
            if (r === 'ok') { setWipeHistory(false); setWipeAll(false) }
            setMsg(r === 'ok' ? 'Données effacées.' : r === 'busy' ? "Arrêtez la session avant d'effacer." : '')
          })}>Effacer…</button>
        </div>
        {msg && <p className="muted" role="alert">{msg}</p>}
      </section>
    </>
  )
}

function TeamsView({ st }: { st: AppState }) {
  const k = window.kickoff
  const ta = st.teamArchive
  const sessions = [...st.history, ...(st.current ? [st.current] : [])].filter((s) => s.group)
  const saved = new Map(st.teams.map((t) => [t.name, t]))
  const names = [...new Set([...st.teams.map((t) => t.name), ...sessions.map((s) => s.group!.name), ...Object.values(ta).flatMap((t) => Object.keys(t))])]
  const flat = (r: Record<string, ModeAgg[]>) => Object.values(r).flat()
  const others = st.profiles.filter((p) => p.id !== st.activeProfileId)
  const [creating, setCreating] = useState(false)
  const [tname, setTname] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [err, setErr] = useState('')
  const members = [st.activeProfileId, ...picked]
  const colorOf = (id: string) => COLORS[Math.max(0, st.profiles.findIndex((p) => p.id === id)) % COLORS.length]
  const pick = (id: string) => setPicked((m) => (m.includes(id) ? m.filter((x) => x !== id) : m.length < TEAM_MAX - 1 ? [...m, id] : m))
  const create = async () => {
    if (await k.createTeam(tname, members)) { setCreating(false); setTname(''); setPicked([]); setErr('') }
    else setErr('Création impossible : nom vide ou déjà pris, ou nombre de joueurs invalide.')
  }
  return (
    <>
      <header className="top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>Équipes</h2>
        <button className="pill" disabled={creating || !st.activeProfileId} onClick={() => setCreating(true)}>+ Nouvelle équipe</button>
      </header>
      {creating && (
        <section className="glass">
          <h3>Nouvelle équipe</h3>
          {others.length === 0 ? <p className="muted">Créez d'abord un autre profil (bouton + de la barre latérale).</p> : (
            <div className="opts" style={{ justifyContent: 'flex-start' }}>
              <input aria-label="Nom de l'équipe" placeholder="Nom de l'équipe" maxLength={64} value={tname} onChange={(e) => setTname(e.target.value)} />
              <span>Joueurs (2 ou {TEAM_MAX}, vous compris)</span>
              <label className="chk"><input type="checkbox" checked disabled /> {st.playerName}</label>
              {others.map((p) => <label key={p.id} className="chk"><input type="checkbox" checked={picked.includes(p.id)} onChange={() => pick(p.id)} /> {p.name}</label>)}
            </div>
          )}
          <p className="tmnote">⚠ Une équipe ne peut plus être modifiée après sa création. Pour corriger, supprimez-la puis recréez-la.</p>
          {err && <p className="tmnote" role="alert">{err}</p>}
          <button className="btn" disabled={!tname.trim() || members.length < 2} onClick={create}>Créer l'équipe</button>{' '}
          <button className="pill" onClick={() => { setCreating(false); setErr('') }}>Annuler</button>
        </section>
      )}
      {names.length === 0 && !creating && <section className="glass"><p className="muted">Aucune équipe. Créez-en une avec « + Nouvelle équipe », ou choisissez « Groupe » au démarrage d'une session.</p></section>}
      {names.map((name) => {
        const t = saved.get(name)
        const ss = sessions.filter((s) => s.group!.name === name)
        const ms = ss.flatMap((s) => s.matches)
        const mates = [...new Set([...ss.flatMap((s) => s.group!.mates), ...Object.values(ta).flatMap((x) => Object.keys(x[name] ?? {})), ...(t?.members.map((m) => m.name) ?? [])])].filter((n) => n !== st.playerName)
        const team = computeStats(teamMatches(ms), flat(teamArchiveOf(ta, name, st.playerName)))
        const rows: [string, Stats][] = [
          [st.playerName, computeStats(ms, flat(memberArchive(ta, name, st.playerName)))],
          ...mates.map((m): [string, Stats] => [m, computeStats(mateMatches(ms, m), flat(memberArchive(ta, name, m)))])
        ]
        return (
          <section className="glass" key={name}>
            <div className="tmhead">
              <h3>{name}{t && <small className="tmnote"> · {t.members.length} joueurs · verrouillée{t.incomplete ? " · incomplète : un joueur n'existe plus" : ''}</small>}</h3>
              {t && <button className="link" onClick={() => { if (confirm("Supprimer l'équipe « " + t.name + " » ?\n\nSes sessions passées sont conservées dans l'historique.")) k.removeTeam(t.id) }}>Supprimer</button>}
            </div>
            {t && <div className="tmwho">{t.members.map((m) => <span key={m.id}><i className="tmav" style={{ background: colorOf(m.id) }}>{initials(m.name)}</i>{m.name}</span>)}</div>}
            <p className="muted">{team.matches} matchs · {team.wins} V / {team.losses} D · {pct(team.winRate)}</p>
            <Cells items={perMatch(team)} />
            {rows.map(([n, s]) => (
              <div className="hrow" key={n}>
                <div className="line"><span>{n}</span><b>{s.matches} matchs</b></div>
                <small className="avgs">{f1(s.avgGoals)} buts · {f1(s.avgAssists)} passes · {f1(s.avgShots)} tirs · {pct(s.shotAccuracy)} précision · {f1(s.avgSaves)} arrêts · {Math.round(s.avgScore)} pts / match</small>
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}

function TotalView({ st }: { st: AppState }) {
  return (
    <>
      <header className="top"><h2>Cumul</h2></header>
      <Explorer session={st.current?.matches ?? null} past={pastMatches(st)} seasons={st.seasons} archive={st.archive} withAll defaultPeriod="total" />
    </>
  )
}

// shortcut: axe en jours joués (une colonne par jour, heure à l'intérieur ; échelle non proportionnelle au temps, voir dayAxis) ; toutes les saisies de MMR du profil, sans filtre de période.
/** Courbe d'évolution du rang : MMR saisi, rangs officiels en repères, un point par saisie (vert = hausse, rouge = baisse). */
function RankCurve({ st }: { st: AppState }) {
  const sessions = [...st.history, ...(st.current ? [st.current] : [])]
  const all = sessions.flatMap((s) => mmrOf(s.mmr)).sort((a, b) => a.at - b.at)
  const modes = RANK_MODES.filter((m) => all.some((p) => p.mode === m))
  const [mode, setMode] = useState<RankMode | null>(null)
  if (modes.length === 0) return <section className="glass"><p className="muted">Aucun MMR saisi. Utilisez le bouton ↻ pendant une session pour le renseigner : la courbe se construit à chaque saisie.</p></section>
  const m = mode && modes.includes(mode) ? mode : modes[modes.length - 1]
  const pts = all.filter((p) => p.mode === m)
  const vals = pts.map((p) => p.mmr), vmin = Math.min(...vals), vmax = Math.max(...vals)
  const { lo, hi } = rankScale(m, vmin, vmax)
  const AX = 46, H = Math.min(800, Math.max(340, Math.round((hi - lo) * 1.2) + 40)) + AX, W = 930, X0 = 200, X1 = 880, Y0 = 20, Y1 = H - 20 - AX
  const yPos = (v: number) => Math.min(Math.max(Y1 - ((v - lo) / (hi - lo || 1)) * (Y1 - Y0), Y0), Y1)
  // repères trop proches (rang contenant le bas de la courbe) : on garde le plus élevé
  const bands = rankBands(m, lo, hi).filter((b) => b.start >= lo).reverse().filter((b, j, a) => a.slice(0, j).every((c) => Math.abs(yPos(c.start) - yPos(b.start)) >= 28)).reverse()
  const y = (v: number) => Y1 - ((v - lo) / (hi - lo || 1)) * (Y1 - Y0)
  // interlignes des divisions 2 à 4 ; une ligne trop proche d'une autre (< 10 px) est omise, la plus basse l'emporte
  const gridY = rankBands(m, lo, hi).map((b) => yPos(b.start))
  const divs = rankDivisions(m, lo, hi).filter((d) => { const yy = yPos(d.start); if (gridY.some((g) => Math.abs(g - yy) < 10)) return false; gridY.push(yy); return true })
  const axis = dayAxis(pts.map((p) => p.at), X0, X1)
  const x = (i: number) => axis.xs[i]
  const last = pts[pts.length - 1]
  const info = rankInfo(m, last.mmr)
  return (
    <>
      <div className="tabs">
        <div>{modes.map((x2) => <button key={x2} className={x2 === m ? 'tab on' : 'tab'} onClick={() => setMode(x2)}>{x2}</button>)}</div>
        <span className="muted">{pts.length} saisies · {last.mmr} MMR · {info.label}</span>
      </div>
      <section className="card curve">
        <small>Évolution du rang · {m}</small>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Courbe d'évolution du MMR">
          <defs><linearGradient id="cg"><stop offset="0" stopColor="#1873ff" /><stop offset="1" stopColor="#ff8a1f" /></linearGradient></defs>
          {divs.map((d) => (
            <g key={d.rank + d.division}>
              <line x1={X0} x2={X1 + 4} y1={y(d.start)} y2={y(d.start)} stroke="#ffffff12" strokeWidth={1} />
              <text x={X1 + 8} y={y(d.start) + 3} fill="#9cc0ff77" fontSize={10}>Div {d.division}</text>
            </g>
          ))}
          {bands.map((b) => (
            <g key={b.rank}>
              {b.start >= lo && b.start <= hi && <line x1={X0} x2={X1 + 10} y1={y(b.start)} y2={y(b.start)} stroke="#ffffff22" strokeDasharray="4 6" />}
              <image href={rankIcon(b.icon)} x={6} y={yPos(b.start) - 26} width={52} height={52} />
              <text x={64} y={yPos(b.start) + 4} fill="#9cc0ff" fontSize={13}>{b.rank} · {b.start}{b.start > last.mmr ? ` (+${b.start - last.mmr})` : ''}</text>
            </g>
          ))}
          <g aria-label="Axe des jours joués">
            <line x1={X0} x2={X1} y1={Y1 + 14} y2={Y1 + 14} stroke="#ffffff44" />
            {axis.columns.map((c, i) => (
              <g key={c.label + i}>
                {i > 0 && <line x1={c.x0} x2={c.x0} y1={Y1 + 8} y2={Y1 + 20} stroke="#ffffff55" strokeDasharray="2 3" />}
                {i % axis.labelEvery === 0 && <text x={(c.x0 + c.x1) / 2} y={Y1 + 34} textAnchor="middle" fill="#ffffffbb" fontSize={12}>{c.label}</text>}
                {i > 0 && axis.showGaps && c.gap > 1 && <text x={c.x0} y={Y1 + 48} textAnchor="middle" fill="#9cc0ff" fontSize={11}>+{c.gap} j</text>}
              </g>
            ))}
          </g>
          {pts.length > 1 && <polyline fill="none" stroke="url(#cg)" strokeWidth={4} points={pts.map((p, i) => `${x(i)},${y(p.mmr)}`).join(' ')} />}
          {pts.map((p, i) => (
            <circle key={p.at + '-' + i} cx={x(i)} cy={y(p.mmr)} r={i === pts.length - 1 ? 9 : 6} fill={i === 0 ? '#1873ff' : p.mmr >= pts[i - 1].mmr ? '#22c55e' : '#ef4444'} stroke="#fff" strokeWidth={i === pts.length - 1 ? 3 : 1}>
              <title>{p.mmr} MMR · {new Date(p.at).toLocaleString('fr-FR')}</title>
            </circle>
          ))}
          {pts.map((p, i) => {
            const end = i === pts.length - 1, solo = pts.length === 1
            return (end || i === 0) && (
              <text key={'t' + i} x={end && !solo ? x(i) - 14 : x(i)} y={y(p.mmr) - (end ? 26 : 16)} textAnchor={end && !solo ? 'end' : 'middle'} fill="#fff" fontSize={15} fontWeight={800} stroke="#0a1030" strokeWidth={4} paintOrder="stroke">{end ? p.mmr + ' MMR' : p.mmr}</text>
            )
          })}
        </svg>
      </section>
    </>
  )
}

/** Records personnels par mode : meilleur match par stat et séries. shortcut: matchs détaillés seulement (saisons compactées exclues). */
function RecordsView({ st }: { st: AppState }) {
  const all = [...pastMatches(st), ...(st.current?.matches ?? [])]
  const counts = new Map<number, number>()
  all.forEach((m) => counts.set(m.playlist, (counts.get(m.playlist) ?? 0) + 1))
  const modes = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)
  const [mode, setMode] = useState<number>(ALL)
  if (all.length === 0) return <section className="glass"><p className="muted">Aucun match enregistré : les records apparaissent après votre premier match.</p></section>
  const shown = mode === ALL || modes.includes(mode) ? mode : ALL
  const r = records(shown === ALL ? all : all.filter((m) => m.playlist === shown))
  const day = (b: { at: number } | null) => (b ? new Date(b.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : '')
  const best = (label: string, b: { value: number; at: number } | null): [string, string] => [`${label} · ${day(b)}`, b ? String(b.value) : '—']
  return (
    <>
      <div className="tabs">
        <div>
          {[ALL, ...modes].map((p) => (
            <button key={p} className={p === shown ? 'tab on' : 'tab'} onClick={() => setMode(p)}>{p === ALL ? 'Tous les modes' : playlistName(p)}<i>{p === ALL ? all.length : counts.get(p)}</i></button>
          ))}
        </div>
      </div>
      <section className="glass">
        <h3>Records personnels<span>{r.matches} matchs</span></h3>
        <Cells items={[
          best('Buts (match)', r.bests.goals), best('Passes (match)', r.bests.assists), best('Tirs (match)', r.bests.shots),
          best('Arrêts (match)', r.bests.saves), best('Points (match)', r.bests.score),
          ['Série de victoires', String(r.winStreak)], ['Série de défaites', String(r.lossStreak)]
        ]} />
        {Object.keys(st.archive).length > 0 && <p className="muted">Calculés sur les matchs détaillés : les saisons clôturées et compactées n'y figurent pas.</p>}
      </section>
    </>
  )
}

/** Comparaison : semaine ou jour en cours contre le précédent, ou deux saisons (totaux compactés inclus). shortcut: jour et semaine n'incluent pas les totaux compactés (le détail de la semaine en cours est toujours conservé). */
function CompareView({ st }: { st: AppState }) {
  const all = [...pastMatches(st), ...(st.current?.matches ?? [])]
  const [span, setSpan] = useState<'week' | 'day' | 'season'>('week')
  const [mode, setMode] = useState<number>(ALL)
  const bySeason = sortSeasons(st.seasons).reverse() // plus récente d'abord
  const [ida, setIda] = useState('')
  const [idb, setIdb] = useState('')
  const cur = currentSeason(st.seasons, Date.now())?.id ?? bySeason[0]?.id ?? ''
  const a = bySeason.some((s) => s.id === ida) ? ida : cur
  const b = bySeason.some((s) => s.id === idb) ? idb : (bySeason.find((s) => s.id !== a)?.id ?? '')
  const modes = [...new Set([...all.map((m) => m.playlist), ...Object.values(st.archive).flat().map((x) => x.playlist)])]
  const shown = mode === ALL || modes.includes(mode) ? mode : ALL
  const pick = (ms: MatchRecord[], extra: ModeAgg[] = []) =>
    shown === ALL ? computeStats(ms, extra) : (computeStatsByMode(ms, extra).find((t) => t.playlist === shown)?.stats ?? computeStats([]))
  let sa: Stats, sb: Stats, la: string, lb: string
  if (span === 'season') {
    sa = pick(inSeason(all, st.seasons, a), st.archive[a] ?? [])
    sb = pick(inSeason(all, st.seasons, b), st.archive[b] ?? [])
    la = bySeason.find((s) => s.id === a)?.name ?? '—'
    lb = bySeason.find((s) => s.id === b)?.name ?? '—'
  } else {
    const r = currentAndPrevious(all, span, Date.now())
    sa = pick(r.current)
    sb = pick(r.previous)
    la = span === 'week' ? 'Cette semaine' : "Aujourd'hui"
    lb = span === 'week' ? 'Semaine précédente' : 'Hier'
  }
  const fmt = (v: number, p: boolean, n: number) => (n === 0 ? '—' : p ? pct(v) : f1(v))
  const spans: ['week' | 'day' | 'season', string][] = [['week', 'Semaine'], ['day', 'Jour'], ['season', 'Saison']]
  return (
    <>
      <div className="tabs">
        <div>
          {[ALL, ...modes].map((p) => (
            <button key={p} className={p === shown ? 'tab on' : 'tab'} onClick={() => setMode(p)}>{p === ALL ? 'Tous les modes' : playlistName(p)}</button>
          ))}
        </div>
        <div className="pills">
          {spans.filter(([x]) => x !== 'season' || bySeason.length >= 2).map(([x, label]) => (
            <button key={x} className={x === span ? 'pill on' : 'pill'} onClick={() => setSpan(x)}>{label}</button>
          ))}
        </div>
      </div>
      <section className="glass">
        <h3>Comparaison<span>{la} · {lb}</span></h3>
        {span === 'season' && (
          <div className="pills">
            <select aria-label="Saison A" value={a} onChange={(e) => setIda(e.target.value)}>{bySeason.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <span className="muted">contre</span>
            <select aria-label="Saison B" value={b} onChange={(e) => setIdb(e.target.value)}>{bySeason.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
        )}
        <table className="cmp">
          <thead><tr><th /><th>{la}<small>{sa.matches} matchs</small></th><th>{lb}<small>{sb.matches} matchs</small></th><th>Écart</th></tr></thead>
          <tbody>
            {compareRows(sa, sb).map((r) => {
              const none = sa.matches === 0 || sb.matches === 0
              const flat = Math.abs(r.delta) < 0.005
              const txt = (r.delta > 0 ? '+' : '') + (r.pct ? Math.round(r.delta * 100) + ' pts' : r.delta.toFixed(1))
              return (
                <tr key={r.label}>
                  <td>{r.label}</td><td>{fmt(r.a, r.pct, sa.matches)}</td><td>{fmt(r.b, r.pct, sb.matches)}</td>
                  <td className={none || flat ? 'delta' : r.delta > 0 ? 'delta up' : 'delta down'}>{none ? '—' : flat ? '＝' : (r.delta > 0 ? '▲ ' : '▼ ') + txt}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </>
  )
}

/** Stats par jour de la semaine, par mode. shortcut: matchs détaillés seulement (saisons compactées exclues) ; jours sous ${MIN_MATCHES} matchs grisés, jamais désignés meilleur jour. */
function WeekdayView({ st }: { st: AppState }) {
  const all = [...pastMatches(st), ...(st.current?.matches ?? [])]
  const counts = new Map<number, number>()
  all.forEach((m) => counts.set(m.playlist, (counts.get(m.playlist) ?? 0) + 1))
  const modes = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)
  const [mode, setMode] = useState<number>(ALL)
  if (all.length === 0) return <section className="glass"><p className="muted">Aucun match enregistré : les stats par jour apparaissent après vos premiers matchs.</p></section>
  const shown = mode === ALL || modes.includes(mode) ? mode : ALL
  const days = byWeekday(shown === ALL ? all : all.filter((m) => m.playlist === shown))
  const best = bestDay(days)
  return (
    <>
      <div className="tabs">
        <div>
          {[ALL, ...modes].map((p) => (
            <button key={p} className={p === shown ? 'tab on' : 'tab'} onClick={() => setMode(p)}>{p === ALL ? 'Tous les modes' : playlistName(p)}<i>{p === ALL ? all.length : counts.get(p)}</i></button>
          ))}
        </div>
      </div>
      <section className="glass">
        <h3>Par jour de la semaine<span>{best ? 'Meilleur jour : ' + best.name : 'Pas encore assez de matchs'}</span></h3>
        <table className="cmp">
          <thead><tr><th /><th>Matchs</th><th>Victoires</th><th>Précision de tir</th><th>Points / match</th></tr></thead>
          <tbody>
            {days.map((d) => {
              const n = d.stats.matches
              return (
                <tr key={d.day} className={n > 0 && n < MIN_MATCHES ? 'weak' : ''} title={n > 0 && n < MIN_MATCHES ? `Échantillon faible (moins de ${MIN_MATCHES} matchs)` : undefined}>
                  <td>{best === d ? '★ ' : ''}{d.name}</td>
                  <td>{n}</td>
                  <td>{n ? pct(d.stats.winRate) : '—'}</td>
                  <td>{n ? pct(d.stats.shotAccuracy) : '—'}</td>
                  <td>{n ? f1(d.stats.avgScore) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="muted">★ meilleur taux de victoires parmi les jours d'au moins {MIN_MATCHES} matchs.{Object.keys(st.archive).length > 0 ? ' Les saisons clôturées et compactées n\'y figurent pas.' : ''}</p>
      </section>
    </>
  )
}

/** Progression : courbe du rang, records, comparaison, jours, Historique et Cumul. */
function ProgressView({ st }: { st: AppState }) {
  const [tab, setTab] = useState<'rank' | 'records' | 'compare' | 'days' | 'history' | 'total'>('rank')
  return (
    <>
      <div className="sub">
        <button className={tab === 'rank' ? 'on' : ''} onClick={() => setTab('rank')}>Rang & MMR</button>
        <button className={tab === 'records' ? 'on' : ''} onClick={() => setTab('records')}>Records</button>
        <button className={tab === 'compare' ? 'on' : ''} onClick={() => setTab('compare')}>Comparer</button>
        <button className={tab === 'days' ? 'on' : ''} onClick={() => setTab('days')}>Jours</button>
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>Historique</button>
        <button className={tab === 'total' ? 'on' : ''} onClick={() => setTab('total')}>Cumul</button>
      </div>
      {tab === 'rank' ? <RankCurve st={st} /> : tab === 'records' ? <RecordsView st={st} /> : tab === 'compare' ? <CompareView st={st} /> : tab === 'days' ? <WeekdayView st={st} /> : tab === 'history' ? <HistoryView st={st} /> : <TotalView st={st} />}
    </>
  )
}

export function App() {
  const [st, setSt] = useState<AppState | null>(null)
  const [view, setView] = useState<View>('session')
  const [editing, setEditing] = useState<'add' | 'rename' | null>(null)
  const [panel, setPanel] = useState(false) // panneau de gestion des profils
  useEffect(() => {
    window.kickoff.getState().then(setSt)
    window.kickoff.onState(setSt)
  }, [])
  if (!st) return null
  const k = window.kickoff
  const locked = !!st.current // profils figés pendant une session
  const nav: [View, string, string][] = [['session', '◉', 'Session'], ['progress', '📈', 'Progression'], ['teams', '👥', 'Équipes'], ['seasons', '🗓', 'Saisons'], ['settings', '⚙', 'Paramètres']]

  return (
    <div className="app">
      <div className="drag" />
      <nav className="rail">
        <img className="logo" src={logoUrl} alt="Kickoff" width={52} height={52} />
        {nav.map(([v, icon, label]) => (
          <button key={v} className={view === v ? 'ri on' : 'ri'} title={label} aria-label={label} onClick={() => setView(v)}>{icon}</button>
        ))}
        <div className="sp" />
        <div className={st.current ? (st.connected ? 'dot ok' : 'dot wait') : 'dot'} title={st.current ? (st.connected ? 'Jeu connecté' : 'En attente du jeu…') : 'Aucune session'} />
        <div className="rbub">
        {st.profiles.map((p, i) => ({ p, i })).filter(({ p }) => !p.hidden || p.id === st.activeProfileId).map(({ p, i }) => (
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
        </div>
        <button className="bubble add" title="Profils" aria-label="Gérer les profils" onClick={() => setPanel(!panel)}>{panel ? '×' : '+'}</button>
        {panel && (
          <div className="profpanel">
            <div className="who">Suivi : <b>{st.playerName || '—'}</b></div>
            <ProfileForm
              key={editing ?? 'add'}
              initial={editing === 'rename' ? st.playerName : ''}
              onCancel={() => { setEditing(null); setPanel(false) }}
              onSubmit={async (n) => {
                const ok = editing === 'rename' ? await k.renameProfile(st.activeProfileId, n) : await k.addProfile(n)
                if (ok) { setEditing(null); setPanel(false) }
                return ok
              }}
            />
            {st.activeProfileId && (
              <div className="who">
                <button className="link" disabled={locked} onClick={() => setEditing('rename')}>Renommer {st.playerName}</button>
                {' · '}
                <button className="link" disabled={locked || (st.activeProfileId === st.mainProfileId && st.profiles.length > 1)} title={st.activeProfileId === st.mainProfileId && st.profiles.length > 1 ? "Désignez d'abord un autre profil principal (Paramètres)" : undefined} onClick={() => { if (confirm('Supprimer le profil « ' + st.playerName + ' » et toutes ses sessions ?')) { k.removeProfile(st.activeProfileId); setPanel(false) } }}>Supprimer</button>
              </div>
            )}
          </div>
        )}
      </nav>
      <main>
        {view === 'session' && <SessionView st={st} />}
        {view === 'progress' && <ProgressView st={st} />}
        {view === 'seasons' && <SeasonsView st={st} />}
        {view === 'teams' && <TeamsView st={st} />}
        {view === 'settings' && <SettingsView st={st} />}
      </main>
    </div>
  )
}