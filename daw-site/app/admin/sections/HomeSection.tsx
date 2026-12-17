'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localToday } from '@/lib/today'
import { Icon } from '../Icon'

interface UpcomingShow {
  id: string; name: string; show_date: string; show_type: string
  matchcard_locked: boolean; matches: { id: string }[] | null
}
interface Attention { tone: 'r' | 'y' | 'g'; text: string; go?: { label: string; ws: string; tab?: string } }

function addDays(d: string, n: number): string {
  const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.toLocaleDateString('en-CA')
}
function fmt(d: string, opts: Intl.DateTimeFormatOptions): string {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', opts)
}
function typeLabel(t: string) { return t === 'ppv' ? 'PPV' : t === 'weekly' ? 'Weekly' : 'Special' }

export function HomeSection({ approvals, tickets, fanIdeas, countsErr, onGo, canBook }: {
  approvals: number; tickets: number; fanIdeas: number; countsErr: boolean
  onGo: (ws: string, tab?: string) => void; canBook: boolean
}) {
  const [shows, setShows] = useState<UpcomingShow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const today = localToday()

  const load = useCallback(() => {
    setFailed(false)
    supabase.from('shows')
      .select('id, name, show_date, show_type, matchcard_locked, matches(id)')
      .eq('status', 'committed').neq('show_type', 'skip').gte('show_date', today)
      .order('show_date', { ascending: true }).limit(10)
      .then(({ data, error }) => {
        if (error) { setFailed(true); setShows([]); return }
        setShows((data ?? []) as UpcomingShow[])
      })
  }, [today])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const next = shows?.[0] ?? null
  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i))

  const attention: Attention[] = []
  if (approvals > 0) attention.push({ tone: 'r', text: `${approvals} pending approval${approvals === 1 ? '' : 's'}`, go: { label: 'Review', ws: 'inbox', tab: 'approvals' } })
  if (fanIdeas > 0)  attention.push({ tone: 'r', text: `${fanIdeas} fan suggestion${fanIdeas === 1 ? '' : 's'} to review or answer`, go: { label: 'Open', ws: 'inbox', tab: 'suggestions' } })
  if (tickets > 0)   attention.push({ tone: 'r', text: `${tickets} open support ticket${tickets === 1 ? '' : 's'}`, go: { label: 'Open', ws: 'inbox', tab: 'support' } })
  if (canBook) {
    for (const s of (shows ?? []).filter(x => x.show_date <= addDays(today, 14) && (x.matches?.length ?? 0) === 0)) {
      attention.push({ tone: 'y', text: `${fmt(s.show_date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${s.name} has no matches booked`, go: { label: 'Book', ws: 'shows', tab: 'booker' } })
    }
    if (next && (next.matches?.length ?? 0) > 0 && !next.matchcard_locked) {
      attention.push({ tone: 'y', text: `${fmt(next.show_date, { month: 'short', day: 'numeric' })} card is booked but not committed`, go: { label: 'Commit', ws: 'shows', tab: 'booker' } })
    }
  }
  const checking = shows === null
  if (!checking && failed) attention.push({ tone: 'y', text: 'Could not load the show schedule, so show checks are missing', go: { label: 'Retry', ws: '', tab: 'retry' } })
  if (!checking && countsErr) attention.push({ tone: 'y', text: 'Inbox counts could not be loaded, so approvals, tickets and fan suggestions may be missing' })
  if (!checking && attention.length === 0) attention.push({ tone: 'g', text: 'Nothing needs attention' })

  return (
    <div>
      <h1 className="shell-h1">{fmt(today, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>

      <div className="home-grid">
        <div>
          <div className="home-hero">
            {shows === null ? <p className="shell-dim">Loading…</p> : !next ? (
              <div>
                <h2>No upcoming shows</h2>
                <p className="shell-dim" style={{ marginTop: '0.5rem' }}>Create one in the Show Planner to start booking</p>
                {canBook && <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
                  <button type="button" className="shell-btn gold" onClick={() => onGo('shows', 'booker')}>Open Show Booker <Icon name="forward" size={14} className="ico" /></button>
                </div>}
              </div>
            ) : (
              <div style={{ flex: 1 }}>
                <h2>{next.name}</h2>
                <p className="home-when">Next show · {fmt(next.show_date, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                <p className="shell-dim">
                  {(next.matches?.length ?? 0)} match{(next.matches?.length ?? 0) === 1 ? '' : 'es'} booked · {next.matchcard_locked ? 'card committed' : 'card not yet committed'} · {typeLabel(next.show_type)}
                </p>
                {canBook && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                    <button type="button" className="shell-btn gold" onClick={() => onGo('shows', 'booker')}>Open Show Booker <Icon name="forward" size={14} className="ico" /></button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="shell-panel" style={{ marginTop: '1.25rem' }}>
            <h2 className="shell-lbl">Next 7 days</h2>
            <div className="home-strip">
              {strip.map((d, i) => {
                const hits = (shows ?? []).filter(s => s.show_date === d)
                return (
                  <div key={d} className={`home-day${i === 0 ? ' t' : ''}`}>
                    <b>{new Date(d + 'T00:00:00').getDate()}</b>
                    <span className="dow">{i === 0 ? 'Today' : fmt(d, { weekday: 'short' })}</span>
                    {hits.map(h => <span key={h.id} className={`home-show ${h.show_type}`} title={h.name}>{h.name}</span>)}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="shell-panel">
          <h2 className="shell-lbl">Needs attention</h2>
          {checking && <div className="home-q"><span className="home-dot n" /><span className="shell-dim" role="status">Checking shows and inbox…</span></div>}
          {attention.map((a, i) => (
            <div key={i} className="home-q">
              <span className={`home-dot ${a.tone}`} />
              <span>{a.text}</span>
              {a.go && <button type="button" className="home-go" onClick={() => (a.go!.tab === 'retry' ? load() : onGo(a.go!.ws, a.go!.tab))}>{a.go.label} <Icon name="forward" size={14} className="ico" /></button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
