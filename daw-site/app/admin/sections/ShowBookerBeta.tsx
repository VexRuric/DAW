'use client'

/* Icons and portraits are uploaded files of any size, so plain <img> is intentional here. */
/* eslint-disable @next/next/no-img-element */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localToday } from '@/lib/today'
import { addDays } from '@/lib/show-recurrence'
import { groupSides } from '@/lib/results'
import { layoutFor, initialsOf, STACK_VISIBLE } from '@/lib/booked-card'
import type { Tier } from '@/lib/booked-card'
import MatchSetup from '../match-select/MatchSetup'

/* ── Types ───────────────────────────────────────────────── */

interface Person { name: string; render_url: string | null }
interface Part {
  id: string; wrestler_id: string | null; team_id: string | null; write_in_name: string | null
  side: number | null; result: string | null
  wrestlers: Person | null; teams: (Person & { team_memberships?: Member[] }) | null
}
interface Member { start_date: string | null; end_date: string | null; wrestlers: Person | null }
export interface BMatch {
  id: string; match_number: number; match_type: string; stipulation: string | null; is_title_match: boolean
  titles: { id: string; name: string } | null
  match_participants: Part[]
}
interface BShow {
  id: string; name: string; show_date: string; show_type: string; ppv_name: string | null
  matchcard_locked: boolean; matches: { id: string }[] | null
  icon_url?: string | null; planned_matches?: number | null
}
interface Entry { key: string; name: string; img: string | null; winner: boolean }

const BASE_COLS = 'id, name, show_date, show_type, ppv_name, matchcard_locked, matches(id)'
const FULL_COLS = `${BASE_COLS}, icon_url, planned_matches`

/** Supabase returns a single related row as an object, but be safe if it ever arrives as a list. */
function one<T>(v: T | T[] | null | undefined): T | null { return Array.isArray(v) ? (v[0] ?? null) : (v ?? null) }
function chipName(n: string): string { return n.replace(/\s+—\s+[A-Z][a-z]{2}\s+\d{1,2}$/, '') }
function dayLabel(d: string): string {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
function typeLabel(t: string): string { return t === 'ppv' ? 'PPV' : t === 'special' ? 'Special' : t === 'skip' ? 'Skipped' : 'Regular' }

function toEntries(p: Part): Entry[] {
  const winner = p.result === 'winner'
  // A team shows each member who was on it that night; a team with no members on record shows its logo
  const members = (one(p.teams)?.team_memberships ?? []).flatMap(m => one(m.wrestlers) ?? [])
  if (members.length) return members.map((w, i) => ({ key: `${p.id}:${i}`, name: w.name, img: w.render_url ?? null, winner }))
  const person = one(p.wrestlers) ?? one(p.teams)
  return [{ key: p.id, name: person?.name ?? p.write_in_name ?? 'TBD', img: person?.render_url ?? null, winner }]
}

/* ── A face: portrait with an initials fallback ───────────── */

function Face({ e, size }: { e: Entry; size: number }) {
  const [bad, setBad] = useState(false)
  return (
    <span className={`bk-face${e.winner ? ' win' : ''}`} style={{ width: size, height: size }}>
      {e.img && !bad
        ? <img src={e.img} alt="" onError={() => setBad(true)} />
        : <span className="ini" style={{ fontSize: Math.max(size * 0.34, 11) }}>{initialsOf(e.name)}</span>}
    </span>
  )
}

/** One side (or the whole field) at the density the cast size calls for. */
function Group({ entries, tier, expanded, onToggle, align }: {
  entries: Entry[]; tier: Tier; expanded: boolean; onToggle: () => void; align: 'left' | 'right' | 'center'
}) {
  if (tier === 'stack') {
    const shown = entries.slice(0, STACK_VISIBLE)
    const more = entries.length - shown.length
    return (
      <div className={`bk-group stack ${align}`}>
        <div className="bk-stack">
          {shown.map(e => <Face key={e.key} e={e} size={40} />)}
          {more > 0 && <span className="bk-more-n">+{more}</span>}
        </div>
        <button type="button" className="bk-expand" aria-expanded={expanded} onClick={onToggle}>
          {expanded ? 'Hide names' : `Show all ${entries.length} names`}
        </button>
        {expanded && (
          <ul className="bk-names">
            {entries.map(e => <li key={e.key} className={e.winner ? 'win' : ''}>{e.name}{e.winner && <span className="sr"> (winner)</span>}</li>)}
          </ul>
        )}
      </div>
    )
  }
  const size = tier === 'full' ? 64 : tier === 'compact' ? 44 : 32
  return (
    <div className={`bk-group ${tier} ${align}`}>
      {entries.map(e => (
        <div key={e.key} className={`bk-person ${tier}`} title={e.name}>
          <Face e={e} size={size} />
          <span className="nm">{e.name}{e.winner && <span className="sr"> (winner)</span>}</span>
        </div>
      ))}
    </div>
  )
}

/* ── The booked match row ────────────────────────────────── */

export function MatchRow({ m, locked, expanded, onToggle, confirming, onAskRemove, onCancelRemove, onRemove, busy }: {
  m: BMatch; locked: boolean; expanded: boolean; onToggle: () => void
  confirming: boolean; onAskRemove: () => void; onCancelRemove: () => void; onRemove: () => void; busy: boolean
}) {
  const sides = useMemo(() => {
    const ents = m.match_participants.map(p => ({ mp_id: p.id, wrestler_id: p.wrestler_id, team_id: p.team_id, side: p.side, result: p.result, part: p }))
    return groupSides(ents, m.match_type).map(g => g.flatMap(x => toEntries(x.part)))
  }, [m])
  const layout = layoutFor(sides.map(s => s.length))
  const total = sides.reduce((a, s) => a + s.length, 0)

  return (
    <article className="bk-match" aria-label={`Match ${m.match_number}`}>
      <header className="bk-mh">
        <span className="no">{m.match_number}</span>
        <span className="ty">{m.match_type}{m.stipulation ? ` · ${m.stipulation}` : ''}</span>
        {m.titles && <span className="belt">{m.titles.name}</span>}
        {!m.titles && m.is_title_match && <span className="belt">Title match</span>}
        <span className="sp" />
        {!locked && !confirming && <button type="button" className="bk-rm" onClick={onAskRemove} aria-label={`Remove match ${m.match_number}`}>Remove</button>}
      </header>

      {total === 0 ? <p className="bk-empty-m">No one booked in this match yet</p> : layout.mode === 'versus' ? (
        <div className="bk-vs">
          <Group entries={sides[0]} tier={layout.tier} expanded={expanded} onToggle={onToggle} align="right" />
          <span className="vs" aria-hidden="true">VS</span>
          <Group entries={sides[1] ?? []} tier={layout.tier} expanded={expanded} onToggle={onToggle} align="left" />
        </div>
      ) : layout.mode === 'sides' ? (
        <div className="bk-sides">
          {sides.map((side, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="vs" aria-hidden="true">VS</span>}
              <Group entries={side} tier={layout.tier} expanded={expanded} onToggle={onToggle} align="center" />
            </Fragment>
          ))}
        </div>
      ) : (
        <div className="bk-field">
          <Group entries={sides.flat()} tier={layout.tier} expanded={expanded} onToggle={onToggle} align="center" />
          <p className="bk-fnote">{total} entrants{layout.tier !== 'stack' && sides.length > 1 ? ' · every wrestler for themselves' : ''}</p>
        </div>
      )}

      {confirming && (
        <div className="bk-confirm" role="alertdialog" aria-label={`Confirm removing match ${m.match_number}`}>
          <span>Remove match {m.match_number} from this card? This cannot be undone.</span>
          <button type="button" className="bk-btn red" onClick={onRemove} disabled={busy}>{busy ? 'Removing…' : 'Yes, remove'}</button>
          <button type="button" className="bk-btn ghost" onClick={onCancelRemove} disabled={busy}>Keep it</button>
        </div>
      )}
    </article>
  )
}

function ShowItem({ s, selected, onSelect }: { s: BShow; selected: boolean; onSelect: () => void }) {
  const n = s.matches?.length ?? 0
  return (
    <li>
      <button type="button" className={`bk-item${selected ? ' on' : ''}`} aria-current={selected ? 'true' : undefined} onClick={onSelect}>
        <img src={s.icon_url || '/dawlogo.png'} alt="" className={`ic${s.icon_url ? '' : ' dflt'}`} />
        <span className="tx">
          <span className="n">{chipName(s.name)}</span>
          <span className="d">{dayLabel(s.show_date)}</span>
        </span>
        <span className="st">
          <span>{s.planned_matches != null ? `${n}/${s.planned_matches}` : n} {n === 1 && s.planned_matches == null ? 'match' : 'matches'}</span>
          {s.matchcard_locked && <span className="lk">Committed</span>}
        </span>
      </button>
    </li>
  )
}

/* ── Show Booker (Beta) ──────────────────────────────────── */

export function ShowBookerBeta({ initialShowId, onNewShow }: { initialShowId?: string; onNewShow: () => void }) {
  const today = localToday()
  const [shows, setShows]   = useState<BShow[] | null>(null)
  const [full, setFull]     = useState(true)
  const fullRef = useRef(true)
  const [listErr, setListErr] = useState<string | null>(null)
  const [selId, setSelId]   = useState<string | null>(initialShowId ?? null)
  const [matches, setMatches] = useState<BMatch[] | null>(null)
  const [cardErr, setCardErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [confirmRm, setConfirmRm] = useState<string | null>(null)
  const [confirmLock, setConfirmLock] = useState<'commit' | 'reopen' | null>(null)
  const [busy, setBusy]     = useState(false)
  const [msg, setMsg]       = useState<{ ok: boolean; text: string } | null>(null)
  const reqId = useRef(0)

  const loadShows = useCallback(async () => {
    const run = (cols: string) => supabase.from('shows').select(cols).eq('status', 'committed').neq('show_type', 'skip')
      .gte('show_date', addDays(today, -14)).order('show_date', { ascending: true }).limit(80)
    let res = await run(fullRef.current ? FULL_COLS : BASE_COLS)
    if (res.error && fullRef.current && /icon_url|planned_matches|column/i.test(res.error.message)) {
      fullRef.current = false; setFull(false)
      res = await run(BASE_COLS)
    }
    if (res.error) { setListErr(res.error.message); setShows([]); return }
    setListErr(null)
    const list = (res.data ?? []) as unknown as BShow[]
    setShows(list)
    // First load: open the requested show, else the next card that still needs booking
    setSelId(prev => prev && list.some(s => s.id === prev)
      ? prev
      : (list.find(s => s.show_date >= today && !s.matchcard_locked) ?? list.find(s => s.show_date >= today) ?? list[0])?.id ?? null)
  }, [today])

  useEffect(() => { loadShows() }, [loadShows])

  const loadCard = useCallback(async (id: string) => {
    const mine = ++reqId.current
    const { data, error } = await supabase.from('matches')
      .select(`id, match_number, match_type, stipulation, is_title_match,
        titles(id, name), shows(show_date),
        match_participants(id, wrestler_id, team_id, write_in_name, side, result, wrestlers(name, render_url),
          teams(name, render_url, team_memberships(start_date, end_date, wrestlers(name, render_url))))`)
      .eq('show_id', id).order('match_number', { ascending: true })
    if (mine !== reqId.current) return // a newer request replaced this one
    if (error) { setCardErr(error.message); setMatches([]); return }
    setCardErr(null)
    const rows = (data ?? []) as unknown as (Omit<BMatch, 'titles'> & { titles: BMatch['titles'] | BMatch['titles'][]; shows: { show_date: string } | { show_date: string }[] | null })[]
    setMatches(rows.map(r => {
      const date = one(r.shows)?.show_date ?? ''
      // Keep only members who were on the team on show night
      const onTeam = (m: Member) => (!m.start_date || m.start_date <= date) && (!m.end_date || m.end_date >= date)
      const match_participants = r.match_participants.map(p => p.teams?.team_memberships
        ? { ...p, teams: { ...p.teams, team_memberships: p.teams.team_memberships.filter(onTeam) } } : p)
      return { ...r, match_participants, titles: one(r.titles) }
    }))
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMatches(null); setAdding(false); setConfirmRm(null); setConfirmLock(null); setMsg(null); setExpanded(new Set())
    if (selId) loadCard(selId)
  }, [selId, loadCard])

  const show = shows?.find(s => s.id === selId) ?? null
  const locked = !!show?.matchcard_locked
  const upcoming = (shows ?? []).filter(s => s.show_date >= today)
  const earlier  = (shows ?? []).filter(s => s.show_date < today)
  const [showEarlier, setShowEarlier] = useState(false)

  function toggle(id: string) {
    setExpanded(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function afterAdd() {
    if (!selId) return
    await Promise.all([loadShows(), loadCard(selId)])
    setMsg({ ok: true, text: 'Match added to the card.' })
  }

  async function removeMatch(matchId: string) {
    if (!show) return
    setBusy(true); setMsg(null)
    try {
      // Re-check the lock right before deleting
      const { data: cur, error: ce } = await supabase.from('shows').select('matchcard_locked').eq('id', show.id).single()
      if (ce) throw ce
      if (cur.matchcard_locked) throw new Error('This card was committed in the meantime, so it can no longer be changed.')
      const { error: pe } = await supabase.from('match_participants').delete().eq('match_id', matchId)
      if (pe) throw pe
      const { error } = await supabase.from('matches').delete().eq('id', matchId)
      if (error) throw error
      setConfirmRm(null)
      await Promise.all([loadShows(), loadCard(show.id)])
      setMsg({ ok: true, text: 'Match removed.' })
    } catch (e) {
      setMsg({ ok: false, text: (e as { message?: string })?.message ?? 'Could not remove the match' })
      await loadShows()
    } finally {
      setBusy(false)
    }
  }

  async function setLock(next: boolean) {
    if (!show) return
    setBusy(true); setMsg(null)
    try {
      const { error } = await supabase.from('shows').update({ matchcard_locked: next }).eq('id', show.id)
      if (error) throw error
      setConfirmLock(null)
      await loadShows()
      setMsg({ ok: true, text: next ? 'Card committed. It is now locked.' : 'Card reopened. You can edit it again.' })
    } catch (e) {
      setMsg({ ok: false, text: (e as { message?: string })?.message ?? 'Could not update the card' })
    } finally {
      setBusy(false)
    }
  }

  const count = matches?.length ?? show?.matches?.length ?? 0

  return (
    <div className="bk-root">
      <style>{CSS}</style>

      <div className="bk-head">
        <h1>Show Booker <span className="bk-beta" title="Beta: new and still being tested. It works on real data.">beta</span></h1>
        <p>Pick a show, then book its matches. Each match shows who is on the left and right.</p>
      </div>

      {listErr && <p className="bk-banner bad" role="alert">Could not load shows: {listErr} <button type="button" className="bk-link" onClick={loadShows}>Retry</button></p>}

      <div className="bk-wrap">
        <aside className="bk-list" aria-label="Shows">
          <div className="bk-list-h">
            <h2>Shows</h2>
            <button type="button" className="bk-btn ghost" onClick={onNewShow}>New show</button>
          </div>
          {shows === null ? <p className="bk-dim" role="status">Loading shows…</p>
            : shows.length === 0 ? <p className="bk-dim">No shows yet. Create one in the Show Planner.</p>
            : (
              <>
                <ul>{upcoming.map(s => <ShowItem key={s.id} s={s} selected={s.id === selId} onSelect={() => setSelId(s.id)} />)}</ul>
                {upcoming.length === 0 && <p className="bk-dim">No upcoming shows</p>}
                {earlier.length > 0 && (
                  <>
                    <button type="button" className="bk-link" aria-expanded={showEarlier} onClick={() => setShowEarlier(v => !v)}>
                      {showEarlier ? 'Hide' : 'Show'} earlier shows ({earlier.length})
                    </button>
                    {showEarlier && <ul>{[...earlier].reverse().map(s => <ShowItem key={s.id} s={s} selected={s.id === selId} onSelect={() => setSelId(s.id)} />)}</ul>}
                  </>
                )}
              </>
            )}
        </aside>

        <section className="bk-card" aria-live="polite">
          {!show ? (
            shows !== null && <p className="bk-dim">Select a show to see its card</p>
          ) : (
            <>
              <div className="bk-sh">
                <img src={show.icon_url || '/dawlogo.png'} alt="" className={`big${show.icon_url ? '' : ' dflt'}`} />
                <div className="info">
                  <h2>{chipName(show.name)}</h2>
                  <p>
                    {dayLabel(show.show_date)} · {typeLabel(show.show_type)} ·{' '}
                    {count} match{count === 1 ? '' : 'es'} booked{show.planned_matches != null ? ` of ${show.planned_matches} planned` : ''}
                  </p>
                </div>
                <div className="acts">
                  {locked ? (
                    <>
                      <span className="bk-lock">Card committed</span>
                      <button type="button" className="bk-btn ghost" onClick={() => setConfirmLock('reopen')} disabled={busy}>Reopen card</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="bk-btn gold" onClick={() => setAdding(v => !v)} aria-expanded={adding}>{adding ? 'Close match setup' : 'Add match'}</button>
                      <button type="button" className="bk-btn" onClick={() => setConfirmLock('commit')} disabled={busy || count === 0}
                        title={count === 0 ? 'Book at least one match first.' : undefined}>Commit card</button>
                    </>
                  )}
                </div>
              </div>

              {confirmLock && (
                <div className="bk-confirm" role="alertdialog" aria-label={confirmLock === 'commit' ? 'Confirm commit' : 'Confirm reopen'}>
                  <span>{confirmLock === 'commit'
                    ? `Commit this card with ${count} match${count === 1 ? '' : 'es'}? It locks the card so it can't be changed by accident.`
                    : 'Reopen this card? It will be editable again until you commit it.'}</span>
                  <button type="button" className="bk-btn gold" onClick={() => setLock(confirmLock === 'commit')} disabled={busy}>{busy ? 'Saving…' : confirmLock === 'commit' ? 'Commit' : 'Reopen'}</button>
                  <button type="button" className="bk-btn ghost" onClick={() => setConfirmLock(null)} disabled={busy}>Cancel</button>
                </div>
              )}

              {msg && <p className={`bk-banner ${msg.ok ? 'ok' : 'bad'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
              {cardErr && <p className="bk-banner bad" role="alert">Could not load this card: {cardErr} <button type="button" className="bk-link" onClick={() => selId && loadCard(selId)}>Retry</button></p>}

              {adding && !locked && (
                <div className="bk-add">
                  <MatchSetup embedded lockedShowId={show.id} onSaved={afterAdd} />
                </div>
              )}

              {matches === null ? <p className="bk-dim" role="status">Loading card…</p>
                : matches.length === 0 ? (
                  <div className="bk-none">
                    <p>No matches booked yet</p>
                    {!locked && <button type="button" className="bk-btn gold" onClick={() => setAdding(true)}>Add the first match</button>}
                  </div>
                ) : (
                  <div className="bk-matches">
                    {matches.map(m => (
                      <MatchRow key={m.id} m={m} locked={locked} busy={busy}
                        expanded={expanded.has(m.id)} onToggle={() => toggle(m.id)}
                        confirming={confirmRm === m.id} onAskRemove={() => setConfirmRm(m.id)}
                        onCancelRemove={() => setConfirmRm(null)} onRemove={() => removeMatch(m.id)} />
                    ))}
                  </div>
                )}
              {!full && <p className="bk-dim" style={{ marginTop: '1rem' }}>Show icons and planned match counts appear after the Show Planner database update is run.</p>}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

/* ── Styles: square, 1px edges, gold for the one main action (see DESIGN.md) ── */

const CSS = `
.bk-root{color:var(--text-strong,#fff);font-variant-numeric:tabular-nums}
.bk-root button{color:inherit;font-family:inherit}
.bk-head h1{font-family:var(--font-display);font-weight:400;font-size:2rem;text-transform:uppercase}
.bk-head p{font-family:var(--font-meta);font-size:.8rem;color:var(--text-dim);margin:0.25rem 0 1rem}
.bk-beta{font-family:var(--font-meta);font-size:.7rem;letter-spacing:.08em;padding:0 0.25rem;border:1px solid var(--gold);color:var(--gold);text-transform:uppercase;vertical-align:middle;cursor:help}
.bk-wrap{display:grid;grid-template-columns:300px minmax(0,1fr);gap:1.25rem;align-items:start}
.bk-list{background:var(--surface);border:1px solid var(--border);padding:0.75rem;display:flex;flex-direction:column;gap:0.5rem;position:sticky;top:.8rem;max-height:calc(100vh - 2rem);overflow-y:auto}
.bk-list-h{display:flex;align-items:center;justify-content:space-between}
.bk-list-h h2,.bk-sh h2{font-family:var(--font-display);font-weight:400;font-size:1.3rem;text-transform:uppercase}
.bk-list ul{list-style:none;display:flex;flex-direction:column;gap:4px}
.bk-item{width:100%;display:flex;align-items:center;gap:0.5rem;text-align:left;padding:0.5rem;background:var(--surface-2);border:1px solid transparent;cursor:var(--cursor-pointer)}
.bk-item:hover{border-color:var(--border-hot)}
.bk-item.on{border-color:var(--purple-hot);background:rgba(128,0,218,.18)}
.bk-item .ic{width:34px;height:34px;object-fit:cover;flex:none}
.bk-item .tx{flex:1;min-width:0;display:flex;flex-direction:column}
.bk-item .n{font-family:var(--font-meta);font-size:.8rem;font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.bk-item .d{font-family:var(--font-meta);font-size:.74rem;color:var(--text-dim)}
.bk-item .st{display:flex;flex-direction:column;align-items:flex-end;font-family:var(--font-meta);font-size:.72rem;color:var(--text-muted);flex:none}
.bk-item .lk{color:var(--gold);font-weight:700}
.bk-dim{font-family:var(--font-meta);font-size:.8rem;color:var(--text-dim);line-height:1.5}
.bk-btn{display:inline-flex;align-items:center;justify-content:center;padding:0.5rem 1rem;background:var(--purple);border:1px solid var(--purple-hot);font-family:var(--font-meta);font-size:.76rem;font-weight:700;letter-spacing:.05em;cursor:var(--cursor-pointer);color:#fff}
.bk-btn.ghost{background:transparent;border-color:var(--border);color:var(--text-muted)}
.bk-btn.ghost:hover{border-color:var(--purple);color:var(--text-strong)}
.bk-btn.gold{background:var(--gold);border-color:var(--gold);color:#000}
.bk-btn.red{background:var(--accent-red);border-color:var(--accent-red);color:#fff}
.bk-btn:disabled{opacity:.45;cursor:not-allowed}
.bk-link{background:none;border:0;color:var(--purple-hot);text-decoration:underline;font-size:.78rem;cursor:var(--cursor-pointer);align-self:flex-start;padding:0.25rem 0}
.bk-btn:focus-visible,.bk-item:focus-visible,.bk-link:focus-visible,.bk-rm:focus-visible,.bk-expand:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.bk-card{min-width:0;display:flex;flex-direction:column;gap:1rem}
.bk-sh{display:flex;align-items:center;gap:1rem;flex-wrap:wrap;background:var(--surface);border:1px solid var(--border);padding:1rem 1rem}
.bk-sh .big{width:56px;height:56px;object-fit:cover}
.bk-item .ic.dflt,.bk-sh .big.dflt{object-fit:contain;background:var(--surface-3)}
.bk-sh .info{flex:1;min-width:200px}
.bk-sh .info p{font-family:var(--font-meta);font-size:.8rem;color:var(--text-muted);margin-top:0.25rem}
.bk-sh .acts{display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap}
.bk-lock{font-family:var(--font-meta);font-size:.76rem;font-weight:700;color:var(--gold);border:1px solid var(--gold);padding:0.25rem 0.5rem}
.bk-banner{font-family:var(--font-meta);font-size:.8rem;padding:0.5rem 0.75rem;border:1px solid var(--gold);line-height:1.5}
.bk-banner.ok{border-color:var(--shell-ok)}.bk-banner.bad{border-color:var(--accent-red)}
.bk-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;border:1px solid var(--gold);padding:0.75rem;font-family:var(--font-meta);font-size:.8rem;background:var(--surface)}
.bk-confirm span{flex:1 1 260px}
.bk-add{border:1px solid var(--border-hot);padding:0.75rem;background:var(--bg-mid)}
.bk-none{border:1px dashed var(--border);padding:2rem 1rem;text-align:center;display:flex;flex-direction:column;gap:0.75rem;align-items:center;font-family:var(--font-meta);font-size:.85rem;color:var(--text-muted)}
.bk-matches{display:flex;flex-direction:column;gap:0.75rem}
.bk-match{background:var(--surface);border:1px solid var(--border);padding:0.75rem 1rem 1rem}
.bk-mh{display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.5rem}
.bk-mh .no{width:1.6rem;height:1.6rem;display:flex;align-items:center;justify-content:center;background:var(--surface-3);font-family:var(--font-meta);font-weight:700;font-size:.8rem}
.bk-mh .ty{font-family:var(--font-meta);font-size:.78rem;font-weight:700;color:var(--text-muted)}
.bk-mh .belt{font-family:var(--font-meta);font-size:.72rem;font-weight:700;color:#000;background:var(--gold);padding:0.125rem 0.5rem}
.bk-mh .sp{flex:1}
.bk-rm{background:none;border:1px solid var(--border);padding:0.25rem 0.5rem;font-size:.74rem;color:var(--text-dim);cursor:var(--cursor-pointer)}
.bk-rm:hover{border-color:var(--accent-red);color:var(--accent-red)}
.bk-vs{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:0.75rem;align-items:center}
.bk-vs .vs{font-family:var(--font-display);font-size:1.5rem;color:var(--text-dim);padding:0 0.25rem}
.bk-group{display:flex;flex-wrap:wrap;gap:0.5rem;align-items:flex-start}
.bk-group.full{gap:1rem}
.bk-group.right{justify-content:flex-end}.bk-group.left{justify-content:flex-start}.bk-group.center{justify-content:center}
.bk-group.stack{flex-direction:column;gap:0.5rem}.bk-group.stack.right{align-items:flex-end}.bk-group.stack.left{align-items:flex-start}.bk-group.stack.center{align-items:center}
.bk-person{display:flex;align-items:center;gap:0.5rem;min-width:0}
.bk-person.full{flex-direction:column;text-align:center;gap:0.25rem;max-width:130px}
.bk-person.compact,.bk-person.mini{flex-direction:column;text-align:center;gap:0.25rem;max-width:84px}
.bk-person .nm{font-family:var(--font-meta);font-weight:700;line-height:1.25;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bk-person.full .nm{font-size:.84rem}.bk-person.compact .nm{font-size:.76rem}.bk-person.mini .nm{font-size:.72rem;color:var(--text-muted)}
.bk-face{display:inline-flex;align-items:center;justify-content:center;background:var(--surface-3);border:1px solid var(--border-hot);overflow:hidden;flex:none}
.bk-face img{width:100%;height:100%;object-fit:cover;object-position:top}
.bk-face .ini{font-family:var(--font-meta);font-weight:700;color:var(--text-muted)}
.bk-face.win{border:2px solid var(--gold);box-shadow:0 0 12px rgba(255,201,51,.4)}
.bk-stack{display:flex;align-items:center}
.bk-stack .bk-face{margin-left:-8px}.bk-stack .bk-face:first-child{margin-left:0}
.bk-more-n{margin-left:0.5rem;font-family:var(--font-meta);font-weight:700;font-size:.85rem;color:var(--text-strong)}
.bk-expand{background:none;border:0;color:var(--purple-hot);font-size:.76rem;text-decoration:underline;cursor:var(--cursor-pointer);padding:0.125rem 0}
.bk-names{list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:0.25rem 0.75rem;font-family:var(--font-meta);font-size:.76rem;color:var(--text-muted);width:100%}
.bk-names li.win{color:var(--gold);font-weight:700}
.bk-field{display:flex;flex-direction:column;gap:0.5rem}
.bk-sides{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0.75rem 1rem}
.bk-sides .vs{font-family:var(--font-display);font-size:1.5rem;color:var(--text-dim)}
.bk-fnote,.bk-empty-m{font-family:var(--font-meta);font-size:.76rem;color:var(--text-dim);text-align:center}
.bk-root .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:900px){.bk-wrap{grid-template-columns:1fr}.bk-list{position:static;max-height:none}}
@media (max-width:620px){.bk-vs{grid-template-columns:1fr;gap:0.5rem}.bk-vs .vs{text-align:center}.bk-group.right{justify-content:flex-start}.bk-group.stack.right{align-items:flex-start}}
`
