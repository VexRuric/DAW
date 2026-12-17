'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { localToday } from '@/lib/today'
import { Icon } from '../Icon'
import { insertParticipant } from '@/lib/participants'
import { sideNumbers } from '@/lib/results'
import { MATCH_TYPES, getParticipantsPerSide } from '@/lib/match-format'

/* ── Match Setup (Beta): fighter-select style booking ───────────────
   Appends matches to a committed show's card. It never touches existing
   matches, so it can't clobber what the Show Booker saved. */

interface Fighter {
  id: string; name: string; render_url: string | null
  role: string | null; injured: boolean
  champTitle: string | null
}
interface Show { id: string; name: string; show_date: string; matchcard_locked: boolean; matchCount: number; maxNumber: number }
interface Title { id: string; name: string }

const SIDE_COLORS = ['#ff3b3b', '#2fd4e0', '#a84dff', '#ffc933', '#22cc88', '#ff8a3b']
const SIZED = new Set(['Tag Team', 'Battle Royal', 'Royal Rumble'])

function totalSlots(matchType: string, size: number): number {
  return getParticipantsPerSide(matchType, SIZED.has(matchType) ? size : undefined).reduce((a, b) => a + b, 0)
}
function defaultSize(matchType: string): number {
  return matchType === 'Tag Team' ? 4 : matchType === 'Battle Royal' ? 8 : matchType === 'Royal Rumble' ? 30 : 0
}
function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function nextFridayAfter(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + 1)
  while (d.getDay() !== 5) d.setDate(d.getDate() + 1)
  return toDateStr(d)
}
function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'
}

/* ── Match history popup ─────────────────────────────── */

interface HistTarget { kind: 'wrestler' | 'title'; id: string; name: string }
interface HistRow { key: string; date: string; show: string; kind: string; line: string; badge?: 'W' | 'L' | 'D'; title?: string | null }
interface RawPart { wrestler_id: string | null; write_in_name: string | null; result: string; side: number | null; wrestlers: { name: string } | null; teams: { name: string } | null }
interface RawMatch {
  id: string; match_type: string; stipulation: string | null; is_title_match: boolean; is_draw: boolean
  titles: { name: string } | null; shows: { name: string; show_date: string }
  match_participants: RawPart[]
}

const histCache = new Map<string, HistRow[]>()
const pName = (p: RawPart) => p.wrestlers?.name ?? p.teams?.name ?? p.write_in_name ?? '?'
const resolved = (m: RawMatch) => m.is_draw || m.match_participants.some(p => p.result !== 'loser')
const MATCH_COLS = 'id, match_type, stipulation, is_title_match, is_draw, titles(name), shows!inner(name, show_date), match_participants(wrestler_id, write_in_name, result, side, wrestlers(name), teams(name))'

function names(list: string[], max = 3): string {
  return list.length <= max ? list.join(', ') : `${list.slice(0, max).join(', ')} +${list.length - max}`
}

async function loadHistory(t: HistTarget): Promise<HistRow[]> {
  const today = new Date().toISOString().slice(0, 10)
  const base = t.kind === 'wrestler'
    ? supabase.from('matches').select(`${MATCH_COLS}, me:match_participants!inner(wrestler_id)`).eq('me.wrestler_id', t.id)
    : supabase.from('matches').select(MATCH_COLS).eq('title_id', t.id)
  const { data, error } = await base.lte('shows.show_date', today).order('shows(show_date)', { ascending: false }).limit(40)
  if (error) throw error
  const rows: HistRow[] = []
  for (const m of ((data ?? []) as unknown as RawMatch[]).filter(resolved)) {
    const parts = m.match_participants.filter(p => p.wrestler_id || p.write_in_name)
    const winners = parts.filter(p => p.result === 'winner').map(pName)
    const stip = m.stipulation ? ` · ${m.stipulation}` : ''
    let line: string, badge: HistRow['badge']
    if (t.kind === 'title') {
      const losers = parts.filter(p => p.result !== 'winner').map(pName)
      line = m.is_draw ? `Draw: ${names(parts.map(pName), 4)}` : `${names(winners)} def. ${names(losers)}`
    } else {
      const me = parts.find(p => p.wrestler_id === t.id)
      badge = m.is_draw || me?.result === 'draw' ? 'D' : me?.result === 'winner' ? 'W' : 'L'
      const others = parts.filter(p => p.wrestler_id !== t.id)
      if (parts.length <= 4) {
        const mine = me?.side
        const foes = mine ? others.filter(p => p.side !== mine) : others
        line = `vs ${names((foes.length ? foes : others).map(pName))}`
      } else {
        line = `vs ${others.length} others${winners.length && badge !== 'W' ? ` · won by ${names(winners, 2)}` : ''}`
      }
    }
    rows.push({ key: m.id, date: m.shows.show_date, show: m.shows.name, kind: `${m.match_type}${stip}`, line, badge, title: t.kind === 'wrestler' && m.is_title_match ? m.titles?.name ?? 'Title match' : null })
    if (rows.length === 10) break
  }
  return rows
}

function HistoryDialog({ target, onClose }: { target: HistTarget; onClose: () => void }) {
  const cacheKey = `${target.kind}:${target.id}`
  const [fetched, setFetched] = useState<{ key: string; rows: HistRow[] | null; err: string | null } | null>(null)
  const cached = histCache.get(cacheKey)
  const state = cached ? { rows: cached, err: null } : fetched?.key === cacheKey ? fetched : null

  useEffect(() => {
    if (histCache.has(cacheKey)) return
    let live = true
    loadHistory(target)
      .then(rows => { histCache.set(cacheKey, rows); if (live) setFetched({ key: cacheKey, rows, err: null }) })
      .catch(e => { if (live) setFetched({ key: cacheKey, rows: null, err: (e as { message?: string })?.message ?? 'Could not load history' }) })
    return () => { live = false }
  }, [cacheKey, target])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="ms-modal-bg" onClick={onClose}>
      <div className="ms-modal" role="dialog" aria-label={`${target.name} history`} onClick={e => e.stopPropagation()}>
        <div className="ms-modal-head">
          <div>
            <p className="ms-dim">{target.kind === 'title' ? 'Title history' : 'Match history'}</p>
            <h2>{target.name}</h2>
          </div>
          <button type="button" className="ms-x" onClick={onClose} aria-label="Close"><Icon name="close" size={18} className="ico" /></button>
        </div>
        <div className="ms-modal-body">
          {!state && <p className="ms-dim">Loading…</p>}
          {state?.err && <p className="ms-red">{state.err}</p>}
          {state?.rows && state.rows.length === 0 && <p className="ms-dim">No completed matches yet.</p>}
          {state?.rows?.map(r => (
            <div key={r.key} className="ms-hrow">
              {r.badge ? <span className={`ms-badge ${r.badge}`}>{r.badge}</span> : <span className="ms-badge T">★</span>}
              <div className="ms-hmain">
                <p className="ms-hline">{r.line}</p>
                <p className="ms-hmeta">{r.date} · {r.show} · {r.kind}{r.title && <span className="ms-gold"> · {r.title}</span>}</p>
              </div>
            </div>
          ))}
          {state?.rows && state.rows.length > 0 && <p className="ms-dim" style={{ marginTop: '.5rem', fontSize: '.6rem' }}>Latest {state.rows.length} completed matches</p>}
        </div>
      </div>
    </div>
  )
}

function Dots({ onOpen, label }: { onOpen: () => void; label: string }) {
  return (
    <span role="button" tabIndex={0} className="ms-dots" aria-label={label} title={label}
      onClick={e => { e.stopPropagation(); onOpen() }}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onOpen() } }}>
      ···
    </span>
  )
}

function Portrait({ f, fill }: { f: Pick<Fighter, 'name' | 'render_url'>; fill?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (f.render_url && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={f.render_url} alt={f.name} onError={() => setBroken(true)} className="ms-img" style={fill ? { height: '100%' } : undefined} />
  }
  return <div className="ms-initials">{initials(f.name)}</div>
}

export default function MatchSetup({ embedded = false, initialShowId, lockedShowId, onSaved }: {
  embedded?: boolean; initialShowId?: string
  /** Fix the show (the Show Booker uses this): hides the show picker and "+ New show". */
  lockedShowId?: string
  /** Called after a match is saved. */
  onSaved?: () => void
}) {
  const { isAdmin, isCreative, loading } = useAuth()
  const [fighters, setFighters] = useState<Fighter[]>([])
  const [shows, setShows]       = useState<Show[]>([])
  const [titles, setTitles]     = useState<Title[]>([])
  const [ready, setReady]       = useState(false)

  const [showId, setShowId]       = useState('')
  const [matchType, setMatchType] = useState('Singles')
  const [size, setSize]           = useState(0)
  const [slots, setSlots]         = useState<(string | null)[]>([null, null])
  const [active, setActive]       = useState(0)
  const [hover, setHover]         = useState<string | null>(null)
  const [search, setSearch]       = useState('')
  const [titleId, setTitleId]     = useState('')
  const [stip, setStip]           = useState('')
  const [step, setStep]           = useState<'select' | 'confirm'>('select')
  const [saving, setSaving]       = useState(false)
  const [msg, setMsg]             = useState<{ ok: boolean; text: string } | null>(null)
  const [hist, setHist]           = useState<HistTarget | null>(null)
  const [lastDate, setLastDate]   = useState('')
  const [creating, setCreating]   = useState(false)
  const [newType, setNewType]     = useState<'weekly' | 'ppv'>('weekly')
  const [newDate, setNewDate]     = useState('')
  const [ppvName, setPpvName]     = useState('')
  const [createBusy, setCreateBusy] = useState(false)

  async function loadAll() {
    const [w, s, c, t] = await Promise.all([
      supabase.from('wrestlers').select('id, name, render_url, role, injured').eq('active', true).order('name'),
      supabase.from('shows').select('id, name, show_date, show_type, matchcard_locked, matches(match_number)').eq('status', 'committed').order('show_date', { ascending: true }),
      supabase.from('current_champions').select('holder_wrestler_id, title_name'),
      supabase.from('titles').select('id, name').eq('active', true).order('display_order'),
    ])
    const champ = new Map<string, string>()
    for (const r of (c.data ?? []) as { holder_wrestler_id: string | null; title_name: string }[]) {
      if (r.holder_wrestler_id && !champ.has(r.holder_wrestler_id)) champ.set(r.holder_wrestler_id, r.title_name)
    }
    setFighters(((w.data ?? []) as Omit<Fighter, 'champTitle'>[]).map(f => ({ ...f, champTitle: champ.get(f.id) ?? null })))
    const today = localToday()
    type Row = { id: string; name: string; show_date: string; show_type: string; matchcard_locked: boolean; matches: { match_number: number }[] | null }
    const all = (s.data ?? []) as Row[]
    setLastDate(all.length ? all[all.length - 1].show_date : '')
    const list = (all)
      .filter(x => x.show_type !== 'skip')
      .map(x => {
        const nums = (x.matches ?? []).map(m => m.match_number)
        return { id: x.id, name: x.name, show_date: x.show_date, matchcard_locked: x.matchcard_locked, matchCount: nums.length, maxNumber: nums.length ? Math.max(...nums) : 0 } as Show
      })
    setShows(list)
    setTitles((t.data ?? []) as Title[])
    const wanted = initialShowId && list.find(x => x.id === initialShowId && !x.matchcard_locked)
    setShowId(prev => lockedShowId ?? (prev || (wanted ? wanted.id : (list.find(x => x.show_date >= today && !x.matchcard_locked)?.id ?? ''))))
    setReady(true)
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (isAdmin || isCreative) loadAll() }, [isAdmin, isCreative])

  function openCreate() {
    setNewDate(nextFridayAfter(lastDate || toDateStr(new Date())))
    setCreating(true); setMsg(null)
  }
  async function createShow() {
    if (!newDate || (newType === 'ppv' && !ppvName.trim())) return
    setCreateBusy(true); setMsg(null)
    try {
      // Same names and fields the Show Booker uses
      const label = new Date(newDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
      const row = newType === 'ppv'
        ? { name: `DAW ${ppvName.trim()}`, show_date: newDate, show_type: 'ppv', ppv_name: ppvName.trim(), status: 'committed' }
        : { name: `DAW Warehouse LIVE \u2014 ${label}`, show_date: newDate, show_type: 'weekly', ppv_name: null, status: 'committed' }
      const { data, error } = await supabase.from('shows').insert(row).select('id').single()
      if (error) throw error
      await loadAll()
      setShowId(data.id)
      setCreating(false); setPpvName('')
      setMsg({ ok: true, text: `Created ${row.name}.` })
    } catch (e) {
      setMsg({ ok: false, text: (e as { message?: string })?.message ?? 'Could not create show' })
    } finally {
      setCreateBusy(false)
    }
  }

  function changeType(t: string) {
    const sz = defaultSize(t)
    setMatchType(t); setSize(sz); setSlots(Array(totalSlots(t, sz)).fill(null)); setActive(0)
  }
  function changeSize(sz: number) {
    setSize(sz); setSlots(Array(totalSlots(matchType, sz)).fill(null)); setActive(0)
  }

  const show = shows.find(s => s.id === showId)
  const byId = useMemo(() => new Map(fighters.map(f => [f.id, f])), [fighters])
  const picked = new Set(slots.filter(Boolean) as string[])
  const visible = fighters.filter(f =>
    !search || f.name.toLowerCase().includes(search.toLowerCase()))
  const hoverF = hover ? byId.get(hover) ?? null : null
  const info = hoverF ?? (slots[active] ? byId.get(slots[active]!) ?? null : null)
  const perSide = getParticipantsPerSide(matchType, SIZED.has(matchType) ? size : undefined)
  const filledCount = slots.filter(Boolean).length
  const groups = perSide

  function pick(f: Fighter) {
    if (picked.has(f.id)) {
      setSlots(s => s.map(x => (x === f.id ? null : x)))
      return
    }
    setSlots(s => {
      const next = [...s]
      const target = next[active] === null ? active : next.findIndex(x => x === null)
      if (target === -1) return s
      next[target] = f.id
      const after = next.findIndex((x, i) => i > target && x === null)
      setActive(after !== -1 ? after : next.findIndex(x => x === null) !== -1 ? next.findIndex(x => x === null) : target)
      return next
    })
  }

  async function save() {
    if (!show) return
    setSaving(true); setMsg(null)
    let matchId: string | null = null
    try {
      // Re-check the lock and the next number right before writing
      const { data: cur, error: curErr } = await supabase.from('shows').select('matchcard_locked, matches(match_number)').eq('id', show.id).single()
      if (curErr) throw curErr
      if (cur.matchcard_locked) throw new Error('This show’s matchcard is locked.')
      const nums = ((cur.matches ?? []) as { match_number: number }[]).map(m => m.match_number)
      const nextNumber = (nums.length ? Math.max(...nums) : 0) + 1

      const { data: m, error } = await supabase.from('matches').insert({
        show_id: show.id, match_number: nextNumber, match_type: matchType, scheme: 'Match',
        stipulation: stip.trim() || null,
        is_title_match: !!titleId, title_id: titleId || null,
        is_mitb: false, mitb_cashin: false, is_draw: false,
      }).select('id').single()
      if (error) throw error
      matchId = m.id

      const sides = sideNumbers(matchType, slots.length)
      for (const [i, id] of slots.entries()) {
        if (!id) continue
        const { error: pe } = await insertParticipant(supabase, {
          match_id: matchId, wrestler_id: id, team_id: null, write_in_name: null, result: 'loser', side: sides[i],
        })
        if (pe) throw pe
      }
      setMsg({ ok: true, text: `Match ${nextNumber} added to ${show.name}.` })
      setSlots(Array(totalSlots(matchType, size)).fill(null)); setActive(0)
      setTitleId(''); setStip(''); setStep('select')
      await loadAll()
      onSaved?.()
    } catch (e) {
      if (matchId) await supabase.from('matches').delete().eq('id', matchId) // participants cascade
      setMsg({ ok: false, text: (e as { message?: string })?.message ?? 'Save failed' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="ms-center"><p className="ms-dim">LOADING…</p></div>
  if (!isAdmin && !isCreative) {
    return (
      <div className="ms-center">
        <p style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--accent-red)', textTransform: 'uppercase' }}>Access Denied</p>
        <Link href="/" className="ms-dim"><Icon name="back" size={14} className="ico" /> Back to Site</Link>
      </div>
    )
  }

  let slotIdx = 0
  return (
    <div className={`ms-root${embedded ? ' embedded' : ''}`}>
      <style>{CSS}</style>

      <header className="ms-head">
        {!embedded && <Link href="/admin" className="ms-back"><Icon name="back" size={14} className="ico" /> Admin</Link>}
        {!lockedShowId && <h1>Match Setup <span className="ms-beta">BETA</span></h1>}
        <div className="ms-ctl">
          {!lockedShowId && <select value={showId} onChange={e => setShowId(e.target.value)} aria-label="Show">
            <option value="">Select show…</option>
            {shows.map(s => (
              <option key={s.id} value={s.id} disabled={s.matchcard_locked}>
                {s.show_date} · {s.name}{s.matchcard_locked ? ' (locked)' : ` · ${s.matchCount} matches`}
              </option>
            ))}
          </select>}
          {!lockedShowId && <button type="button" className="ms-btn ghost" style={{ padding: '.45rem .7rem' }} onClick={() => (creating ? setCreating(false) : openCreate())}>{creating ? 'Cancel' : '+ New show'}</button>}
          <select value={matchType} onChange={e => changeType(e.target.value)} aria-label="Match type">
            {MATCH_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
          {matchType === 'Tag Team' && (
            <select value={size} onChange={e => changeSize(Number(e.target.value))} aria-label="Tag size">
              <option value={4}>2 vs 2</option><option value={6}>3 vs 3</option><option value={8}>4 vs 4</option>
            </select>
          )}
          {matchType === 'Battle Royal' && (
            <select value={size} onChange={e => changeSize(Number(e.target.value))} aria-label="Entrants">
              {[6, 8, 10, 12, 15, 20].map(n => <option key={n} value={n}>{n} entrants</option>)}
            </select>
          )}
          {matchType === 'Royal Rumble' && (
            <select value={size} onChange={e => changeSize(Number(e.target.value))} aria-label="Entrants">
              {[20, 30, 40].map(n => <option key={n} value={n}>{n} entrants</option>)}
            </select>
          )}
        </div>
      </header>

      {creating && !lockedShowId && (
        <div className="ms-create">
          <div className="ms-seg">
            {(['weekly', 'ppv'] as const).map(t => (
              <button key={t} type="button" className={newType === t ? 'on' : ''} onClick={() => setNewType(t)}>{t === 'weekly' ? 'Weekly show' : 'PPV'}</button>
            ))}
          </div>
          <label>Date<input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} /></label>
          {newType === 'ppv' && <label>PPV name<input value={ppvName} onChange={e => setPpvName(e.target.value)} placeholder="e.g. Banned Portal" maxLength={60} /></label>}
          {shows.some(x => x.show_date === newDate) && <span className="ms-red" style={{ fontFamily: 'var(--font-meta)', fontSize: '.65rem' }}>A show already exists on this date</span>}
          <button type="button" className="ms-btn" style={{ flex: '0 0 auto', padding: '.55rem 1.2rem' }} onClick={createShow}
            disabled={createBusy || !newDate || (newType === 'ppv' && !ppvName.trim())}>{createBusy ? 'Creating…' : 'Create & select'}</button>
        </div>
      )}

      {msg && <div className={`ms-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.text}</div>}

      {step === 'select' && (
        <>
          {slots.length > 8 ? (
            <div className="ms-list" role="list">
              {slots.map((id, i) => {
                const previewing = active === i && !!hoverF
                const f = previewing ? hoverF : id ? byId.get(id) ?? null : null
                return (
                  <button key={i} type="button" role="listitem"
                    className={`ms-row${f ? ' filled' : ''}${active === i ? ' active' : ''}${previewing ? ' preview' : ''}`}
                    onClick={() => setActive(i)}>
                    <span className="ms-rown">{i + 1}</span>
                    <span className="ms-rowimg">{f ? <Portrait f={f} fill /> : null}</span>
                    <span className="ms-rowname">{f ? f.name : 'Empty'}</span>
                    {f && <Dots label={`${f.name} history`} onOpen={() => setHist({ kind: 'wrestler', id: f.id, name: f.name })} />}
                  </button>
                )
              })}
            </div>
          ) : (
          <div className={`ms-stage ${slots.length <= 4 ? 'l' : 'm'}`}>
            {groups.map((n, si) => {
              const color = SIDE_COLORS[si % SIDE_COLORS.length]
              return (
                <div key={si} className="ms-team" style={{ '--c': color } as React.CSSProperties}>
                  {si > 0 && <span className="ms-vs">VS</span>}
                  <div className="ms-slots">
                    {Array.from({ length: n }, () => {
                      const i = slotIdx++
                      const previewing = active === i && !!hoverF
                      const f = previewing ? hoverF : slots[i] ? byId.get(slots[i]!) ?? null : null
                      return (
                        <button key={i} type="button"
                          className={`ms-slot${f ? ' filled' : ''}${active === i ? ' active' : ''}${previewing ? ' preview' : ''}`}
                          onClick={() => setActive(i)} aria-label={f ? f.name : `Empty slot ${i + 1}`}>
                          {f ? (
                            <>
                              <div className="ms-slot-img"><Portrait f={f} fill /></div>
                              <span className="ms-plate">{f.name}</span>
                            </>
                          ) : <span className="ms-q">?</span>}
                          {f && <Dots label={`${f.name} history`} onOpen={() => setHist({ kind: 'wrestler', id: f.id, name: f.name })} />}
                          {active === i && <span className="ms-tag">{previewing ? 'Preview' : 'Selecting'}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          )}

          <p className="ms-info">
            {info ? (
              <>
                <b>{info.name}</b>
                {info.role && <> · {info.role}</>}
                {info.champTitle && <span className="ms-gold"> · {info.champTitle}</span>}
                {info.injured && <span className="ms-red"> · INJURED</span>}
              </>
            ) : 'Hover a fighter to preview, click to lock in'}
          </p>

          <section className="ms-roster">
            <div className="ms-banner"><span>Choose your fighter</span></div>
            <div className="ms-filters">
              <input placeholder="Search fighters…" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {!ready ? <p className="ms-dim">Loading roster…</p> : (
              <div className="ms-grid">
                {visible.map(f => {
                  const on = picked.has(f.id)
                  return (
                    <button key={f.id} type="button"
                      className={`ms-tile${on ? ' on' : ''}${f.champTitle ? ' champ' : ''}${f.injured ? ' hurt' : ''}`}
                      disabled={f.injured && !on}
                      onMouseEnter={() => setHover(f.id)} onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(f.id)} onBlur={() => setHover(null)}
                      onClick={() => pick(f)} title={f.injured ? `${f.name} (injured)` : f.name}>
                      <Portrait f={f} />
                      <span className="ms-tname">{f.name}</span>
                      {on && <span className="ms-tick">{slots.indexOf(f.id) + 1}</span>}
                      <Dots label={`${f.name} history`} onOpen={() => setHist({ kind: 'wrestler', id: f.id, name: f.name })} />
                    </button>
                  )
                })}
                {visible.length === 0 && <p className="ms-dim">No fighters match.</p>}
              </div>
            )}
          </section>

          <div className="ms-bar">
            <button type="button" className="ms-btn ghost" onClick={() => { setSlots(Array(slots.length).fill(null)); setActive(0) }} disabled={!filledCount}>Clear</button>
            {!show && <span className="ms-dim">Pick an unlocked show first.</span>}
            <button type="button" className="ms-btn" disabled={filledCount < 2 || !show} onClick={() => setStep('confirm')}>Confirm <Icon name="forward" size={14} className="ico" /></button>
          </div>
        </>
      )}

      {step === 'confirm' && show && (
        <div className="ms-confirm">
          <div className="ms-card">
            {(() => {
              let k = 0
              return perSide.map((n, si) => (
                <div key={si} className="ms-confirm-row">
                  {si > 0 && <span className="ms-vs big">VS</span>}
                  <div className="ms-confirm-side">
                    {Array.from({ length: n }, () => {
                      const id = slots[k++]; const f = id ? byId.get(id) : null
                      return <div key={k} className="ms-confirm-f">{f ? <><div className="ms-confirm-img"><Portrait f={f} fill /></div><span>{f.name}</span></> : <span className="ms-dim">TBD</span>}</div>
                    })}
                  </div>
                </div>
              ))
            })()}
          </div>

          <div className="ms-form">
            <p className="ms-dim">{matchType} · {show.name} (match {show.maxNumber + 1})</p>
            <label>Title match
              <span style={{ display: 'flex', gap: '.5rem' }}>
                <select value={titleId} onChange={e => setTitleId(e.target.value)} style={{ flex: 1 }}>
                  <option value="">None</option>
                  {titles.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {titleId && (
                  <button type="button" className="ms-btn ghost" style={{ padding: '0 .8rem' }}
                    onClick={() => setHist({ kind: 'title', id: titleId, name: titles.find(t => t.id === titleId)?.name ?? 'Title' })}>History ···</button>
                )}
              </span>
            </label>
            <label>Stipulation
              <input value={stip} onChange={e => setStip(e.target.value)} placeholder="e.g. Ladder, No DQ" maxLength={120} />
            </label>
            <div className="ms-actions">
              <button type="button" className="ms-btn ghost" onClick={() => setStep('select')} disabled={saving}><Icon name="back" size={14} className="ico" /> Back</button>
              <button type="button" className="ms-btn" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Add to Card'}</button>
            </div>
          </div>
        </div>
      )}

      {hist && <HistoryDialog target={hist} onClose={() => setHist(null)} />}
    </div>
  )
}

const CSS = `
.ms-root{font-variant-numeric:tabular-nums;min-height:100vh;background:var(--bg,#070509);color:var(--text-strong,#fff);padding:1rem 1.25rem 2rem}
:where(.ms-root,.ms-modal) button{color:inherit;font-family:inherit}
.ms-root input::placeholder{color:var(--text-dim)}
.ms-root select option{background:#120c1a;color:#fff}
.ms-root.embedded{min-height:0;padding:0}
.ms-center{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:1rem;min-height:60vh}
.ms-dim{font-family:var(--font-meta);font-size:.72rem;color:var(--text-dim);letter-spacing:.15em}
.ms-head{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;margin-bottom:1rem;border-bottom:1px solid var(--border);padding-bottom:0.75rem}
.ms-head h1{font-family:var(--font-display);font-size:2rem;text-transform:uppercase;line-height:1}
.ms-back{font-family:var(--font-meta);font-size:.7rem;color:var(--text-dim);letter-spacing:.15em}
.ms-beta{font-family:var(--font-meta);font-size:.6rem;letter-spacing:.2em;vertical-align:middle;margin-left:0.5rem;padding:0.125rem 0.5rem;border:1px solid var(--gold);color:var(--gold)}
.ms-ctl{display:flex;flex-wrap:wrap;gap:0.5rem;margin-left:auto}
.ms-root select,.ms-root input{background:#120c1a;color:inherit;border:1px solid var(--border);padding:0.5rem 0.5rem;font-family:var(--font-meta);font-size:.75rem}
.ms-create{display:flex;flex-wrap:wrap;align-items:flex-end;gap:0.75rem;margin-bottom:1rem;padding:0.75rem;border:1px solid var(--border);background:#0d0815}
.ms-create label{display:flex;flex-direction:column;gap:0.25rem;font-family:var(--font-meta);font-size:.6rem;letter-spacing:.15em;text-transform:uppercase;color:var(--text-dim)}
.ms-seg{display:flex}.ms-seg button{padding:0.5rem 1rem;background:transparent;border:1px solid var(--border);font-family:var(--font-meta);font-size:.68rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--text-dim);cursor:pointer}
.ms-seg button.on{background:var(--purple);border-color:var(--purple-hot);color:#fff}
.ms-msg{padding:0.5rem 0.75rem;margin-bottom:1rem;font-family:var(--font-meta);font-size:.75rem;border:1px solid}
.ms-msg.ok{border-color:#22cc88;color:#22cc88}.ms-msg.bad{border-color:var(--accent-red,#f33);color:var(--accent-red,#f33)}
.ms-body{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:1.25rem;align-items:start}
@media(max-width:900px){.ms-body{grid-template-columns:1fr}}
.ms-stage{display:flex;justify-content:center;gap:0;margin-bottom:0.5rem;border:1px solid var(--border);overflow-x:auto}
.ms-team{--c:#a84dff;position:relative;flex:1 1 0;display:flex;justify-content:center;padding:1rem 0.75rem 1rem;background:radial-gradient(ellipse at 50% 0,color-mix(in srgb,var(--c) 38%,transparent),transparent 70%),linear-gradient(180deg,color-mix(in srgb,var(--c) 14%,#070509),#070509)}
.ms-vs{position:absolute;left:0;top:42%;transform:translate(-50%,-50%);z-index:3;font-family:var(--font-display);font-size:2.2rem;line-height:1;letter-spacing:.08em;color:var(--gold);background:#070509;border:2px solid var(--gold);padding:0.25rem 0.5rem}
.ms-slots{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;align-content:center}
.ms-slot{--w:190px;--h:250px;position:relative;width:var(--w);height:var(--h);background:#0b0712;border:2px solid color-mix(in srgb,var(--c) 45%,#000);padding:0;cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;transition:transform .12s}
.ms-stage.m .ms-slot{--w:120px;--h:160px}
.ms-slot.filled{border-color:var(--c)}
.ms-slot.active{border-color:var(--gold);box-shadow:0 0 0 2px var(--gold),0 0 18px color-mix(in srgb,var(--gold) 55%,transparent)}
.ms-slot.preview .ms-slot-img{opacity:.72}
.ms-slot-img{position:absolute;inset:0}
.ms-slot-img .ms-img{height:100%}
.ms-slot .ms-initials{font-size:3.2rem;color:#fff}
.ms-stage.m .ms-slot .ms-initials{font-size:2rem}
.ms-plate{position:absolute;top:0;left:0;right:0;padding:0.25rem 0.25rem;background:linear-gradient(180deg,rgba(0,0,0,.85),transparent);font-family:var(--font-display);font-size:1.1rem;text-transform:uppercase;text-align:center;letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ms-stage.m .ms-plate{font-size:.8rem}
.ms-q{font-family:var(--font-display);font-size:4rem;color:color-mix(in srgb,var(--c) 55%,#000)}
.ms-stage.m .ms-q{font-size:2.6rem}
.ms-tag{position:absolute;left:0;bottom:0;background:var(--gold);color:#000;font-family:var(--font-meta);font-weight:700;font-size:.55rem;letter-spacing:.12em;text-transform:uppercase;padding:0.125rem 0.5rem}
.ms-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:4px;max-height:300px;overflow-y:auto;padding:0.5rem;margin-bottom:0.5rem;border:1px solid var(--border);background:linear-gradient(180deg,#140b22,#070509)}
.ms-row{display:flex;align-items:center;gap:0.5rem;padding:0.25rem 0.5rem 0.25rem 0.25rem;background:#0f0818;border:1px solid var(--border);cursor:pointer;text-align:left}
.ms-row.filled{border-color:var(--purple-hot)}
.ms-row.active{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold)}
.ms-row.preview .ms-rowname{font-style:italic;opacity:.75}
.ms-rown{width:1.4rem;font-family:var(--font-meta);font-size:.65rem;color:var(--text-dim);text-align:right}
.ms-rowimg{position:relative;width:26px;height:34px;flex:none;overflow:hidden;background:#120c1a;border:1px solid var(--border)}
.ms-rowimg .ms-initials{font-size:.7rem}
.ms-rowname{font-family:var(--font-display);font-size:.95rem;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ms-row:not(.filled) .ms-rowname{color:var(--text-dim);font-family:var(--font-meta);font-size:.65rem}
.ms-dots{position:absolute;z-index:2;display:flex;align-items:center;justify-content:center;min-width:1.5rem;height:1.1rem;padding:0 0.25rem;background:rgba(0,0,0,.8);border:1px solid var(--border);color:var(--text-strong);font-family:var(--font-meta);font-weight:700;font-size:.7rem;letter-spacing:.05em;line-height:1;cursor:pointer}
.ms-dots:hover,.ms-dots:focus-visible{background:var(--gold);color:#000;border-color:var(--gold);outline:none}
.ms-slot .ms-dots{bottom:4px;right:4px}
.ms-tile .ms-dots{top:3px;left:3px;opacity:0}
.ms-tile:hover .ms-dots,.ms-tile:focus-within .ms-dots,.ms-tile .ms-dots:focus-visible{opacity:1}
.ms-row .ms-dots{position:static;margin-left:auto;flex:none}
@media(hover:none){.ms-tile .ms-dots{opacity:1}}
.ms-modal-bg{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:1rem}
.ms-modal{color:var(--text-strong,#fff);width:min(520px,100%);max-height:80vh;display:flex;flex-direction:column;background:#0d0815;border:1px solid var(--purple-hot)}
.ms-modal-head{display:flex;justify-content:space-between;align-items:flex-start;padding:0.75rem 1rem;border-bottom:1px solid var(--border)}
.ms-modal-head h2{font-family:var(--font-display);font-size:1.6rem;text-transform:uppercase;line-height:1.1;margin:0.125rem 0 0}
.ms-x{background:none;border:0;color:var(--text-dim);font-size:1.6rem;line-height:1;cursor:pointer}
.ms-modal-body{padding:0.5rem 1rem 1rem;overflow-y:auto}
.ms-hrow{display:flex;gap:0.75rem;align-items:flex-start;padding:0.5rem 0;border-bottom:1px solid #1a1228}
.ms-badge{flex:none;width:1.4rem;height:1.4rem;display:flex;align-items:center;justify-content:center;font-family:var(--font-meta);font-weight:700;font-size:.7rem;color:#000}
.ms-badge.W{background:#22cc88}.ms-badge.L{background:#ff4455}.ms-badge.D{background:#8899aa}.ms-badge.T{background:var(--gold)}
.ms-hline{margin:0;font-family:var(--font-display);font-size:1rem;letter-spacing:.03em;text-transform:uppercase}
.ms-hmeta{margin:0.125rem 0 0;font-family:var(--font-meta);font-size:.62rem;color:var(--text-dim);letter-spacing:.04em}
.ms-info{min-height:1.4rem;margin:0 0 0.75rem;text-align:center;font-family:var(--font-meta);font-size:.72rem;letter-spacing:.08em;color:var(--text-dim)}
.ms-info b{color:#fff;font-family:var(--font-display);font-size:1.1rem;letter-spacing:.05em;text-transform:uppercase;font-weight:400}
.ms-gold{color:var(--gold)}.ms-red{color:var(--accent-red,#f33)}
.ms-roster{border:1px solid var(--border);background:#0a0610;padding:0.5rem 0.75rem 1rem}
.ms-banner{display:flex;justify-content:center;margin-bottom:0.5rem}
.ms-banner span{font-family:var(--font-display);font-style:italic;letter-spacing:.2em;text-transform:uppercase;font-size:1rem;color:var(--gold);padding:0.125rem 2.5rem;border-top:1px solid var(--gold);border-bottom:1px solid var(--gold)}
.ms-filters{display:flex;gap:0.5rem;margin-bottom:0.5rem;max-width:520px;margin-inline:auto}.ms-filters input{flex:1}
.ms-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:4px}
.ms-tile{position:relative;aspect-ratio:3/4;overflow:hidden;background:#120c1a;border:2px solid var(--border);padding:0;cursor:pointer;transition:transform .12s,border-color .12s}
.ms-tile:hover,.ms-tile:focus-visible{border-color:var(--gold);z-index:1;outline:none}
.ms-tile.champ{border-color:var(--gold)}.ms-tile.on{border-color:#22cc88;box-shadow:0 0 0 2px #22cc88 inset}
.ms-tile.hurt{opacity:.35;filter:grayscale(1);cursor:not-allowed}
.ms-img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.ms-initials{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-family:var(--font-display);font-size:1.6rem;color:var(--purple-hot);background:linear-gradient(160deg,#1c1030,#0b0712)}
.ms-tname{position:absolute;left:0;right:0;bottom:0;padding:0.25rem 0.25rem;background:rgba(0,0,0,.78);font-family:var(--font-meta);font-size:.52rem;letter-spacing:.04em;text-transform:uppercase;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ms-tick{position:absolute;top:3px;right:3px;background:#22cc88;color:#000;font-family:var(--font-meta);font-weight:700;font-size:.65rem;min-width:1.1rem;height:1.1rem;display:flex;align-items:center;justify-content:center}
.ms-bar{display:flex;gap:0.75rem;align-items:center;justify-content:space-between;margin-top:1rem}
.ms-bar .ms-btn{flex:0 0 auto;min-width:160px}
@media(prefers-reduced-motion:reduce){.ms-tile{transition:none}}
.ms-vs.big{position:static;transform:none;font-size:2.4rem;padding:0 1rem;border:0;background:none}
.ms-actions{display:flex;gap:0.5rem}
.ms-btn{flex:1;padding:0.75rem;background:var(--purple);border:1px solid var(--purple-hot);color:#fff;font-family:var(--font-meta);font-weight:700;font-size:.72rem;letter-spacing:.15em;text-transform:uppercase;cursor:pointer}
.ms-btn.ghost{background:transparent;color:var(--text-dim);border-color:var(--border);flex:0 0 auto}
.ms-btn:disabled{opacity:.4;cursor:not-allowed}
.ms-confirm{max-width:900px;margin:1rem auto;display:flex;flex-direction:column;gap:1.5rem}
.ms-card{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0.5rem;padding:1.25rem;border:1px solid var(--border);background:#0d0815}
.ms-confirm-row{display:flex;align-items:center}
.ms-confirm-side{display:flex;gap:0.75rem;flex-wrap:wrap;justify-content:center}
.ms-confirm-f{width:130px;text-align:center;font-family:var(--font-display);text-transform:uppercase;font-size:1.05rem}
.ms-confirm-img{height:170px;overflow:hidden;background:#120c1a;margin-bottom:0.25rem}
.ms-form{display:flex;flex-direction:column;gap:0.75rem;max-width:480px;margin:0 auto;width:100%}
.ms-form label{display:flex;flex-direction:column;gap:0.25rem;font-family:var(--font-meta);font-size:.65rem;letter-spacing:.15em;text-transform:uppercase;color:var(--text-dim)}
`
