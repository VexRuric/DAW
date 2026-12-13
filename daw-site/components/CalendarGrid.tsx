'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
const DAYS   = ['Su','Mo','Tu','We','Th','Fr','Sa']
const YEARS  = [2022, 2023, 2024, 2025, 2026]

function isFriday(date: Date) { return date.getDay() === 5 }

function toDateStr(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}

function getYouTubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url)
    let videoId = ''
    if (u.hostname.includes('youtu.be')) {
      videoId = u.pathname.slice(1).split('?')[0]
    } else if (u.hostname.includes('youtube.com')) {
      videoId = u.searchParams.get('v') ?? u.pathname.replace('/embed/', '')
    }
    return videoId ? `https://www.youtube.com/embed/${videoId}` : null
  } catch {
    return null
  }
}

interface DbPPV { name: string; abbr: string; color: string; date: string }

interface ShowStub {
  id: string
  name: string
  show_date: string
  show_type: string
  ppv_name: string | null
  ppv_color: string | null
  ppv_abbr: string | null
  stream_url: string | null
  status: string
}

interface MatchParticipant {
  name: string
  result: string | null
}

interface MatchCard {
  id: string
  match_number: number
  match_type: string
  stipulation: string | null
  is_title_match: boolean
  is_draw: boolean
  rating: number | null
  participants: MatchParticipant[]
  title_name: string | null
}

/* ── Modal ─────────────────────────────────────────── */

function ShowModal({ show, onClose }: { show: ShowStub; onClose: () => void }) {
  const [matches, setMatches] = useState<MatchCard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchMatches() {
      const { data } = await supabase
        .from('matches')
        .select(`
          id, match_number, match_type, stipulation, is_title_match, is_draw, rating,
          titles:title_id(name),
          match_participants(result, write_in_name, wrestlers(name), teams(name))
        `)
        .eq('show_id', show.id)
        .order('match_number')

      const cards: MatchCard[] = (data ?? []).map((m: any) => ({
        id:             m.id,
        match_number:   m.match_number,
        match_type:     m.match_type,
        stipulation:    m.stipulation,
        is_title_match: m.is_title_match,
        is_draw:        m.is_draw,
        rating:         m.rating,
        title_name:     m.titles?.name ?? null,
        participants:   (m.match_participants ?? []).map((mp: any) => ({
          name:   mp.write_in_name ?? mp.wrestlers?.name ?? mp.teams?.name ?? 'Unknown',
          result: mp.result,
        })),
      }))
      setMatches(cards)
      setLoading(false)
    }
    fetchMatches()
  }, [show.id])

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const embedUrl = show.stream_url ? getYouTubeEmbedUrl(show.stream_url) : null
  const isCompleted = show.status === 'completed'
  const isTwitch = show.show_type === 'twitch'
  const showDateFormatted = new Date(show.show_date + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  })

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        background: 'rgba(0,0,0,0.82)',
        backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          width: '100%',
          maxWidth: 680,
          maxHeight: '90vh',
          overflowY: 'auto',
          position: 'relative',
        }}
      >
        {/* Header */}
        <div style={{ padding: '1.5rem 1.5rem 1rem', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: show.show_type === 'ppv' ? 'var(--gold)' : isTwitch ? 'var(--accent-red)' : 'var(--purple-hot)', letterSpacing: '0.08em', fontWeight: 700, marginBottom: '0.3rem' }}>
                {show.show_type === 'ppv' ? '★ PPV EVENT' : isTwitch ? '📺 TWITCH SHOWCASE' : 'WEEKLY SHOW'}
              </p>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(1.5rem, 4vw, 2.25rem)', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 0.95, marginBottom: '0.4rem' }}>
                {show.ppv_name ?? show.name}
              </h2>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>
                {showDateFormatted}
              </p>
            </div>
            <button
              onClick={onClose}
              style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-dim)', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'var(--cursor-pointer)', flexShrink: 0, fontSize: '1rem', transition: 'border-color 0.15s, color 0.15s' }}
              onMouseEnter={(e) => { const el = e.currentTarget; el.style.borderColor = 'var(--accent-red)'; el.style.color = 'var(--accent-red)' }}
              onMouseLeave={(e) => { const el = e.currentTarget; el.style.borderColor = 'var(--border)'; el.style.color = 'var(--text-dim)' }}
            >
              ✕
            </button>
          </div>

          {/* Status badge */}
          <div style={{ marginTop: '0.75rem' }}>
            <span style={{
              fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em',
              padding: '0.2rem 0.6rem',
              background: isCompleted ? 'rgba(0,200,100,0.12)' : 'rgba(128,0,218,0.12)',
              color: isCompleted ? '#00c864' : 'var(--purple-hot)',
              border: `1px solid ${isCompleted ? '#00c864' : 'var(--purple)'}`,
            }}>
              {isCompleted ? '✓ COMPLETED' : 'UPCOMING'}
            </span>
          </div>
        </div>

        {/* YouTube embed */}
        {embedUrl && (
          <div style={{ padding: '1.25rem 1.5rem 0' }}>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', fontWeight: 700, marginBottom: '0.6rem' }}>
              ▶ WATCH
            </p>
            <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', background: '#000' }}>
              <iframe
                src={embedUrl}
                title={show.ppv_name ?? show.name}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          </div>
        )}

        {/* Matchcard */}
        <div style={{ padding: '1.25rem 1.5rem 1.5rem' }}>
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--purple-hot)', letterSpacing: '0.08em', fontWeight: 700, marginBottom: '1rem' }}>
            MATCH CARD
          </p>

          {loading ? (
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>Loading matchcard…</p>
          ) : matches.length === 0 ? (
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>No matches recorded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {matches.map((match, idx) => {
                const isMain = idx === matches.length - 1
                return (
                  <div
                    key={match.id}
                    style={{
                      padding: '0.85rem 1rem',
                      background: 'var(--surface-2)',
                      border: `1px solid ${isMain ? 'var(--gold)' : 'var(--border)'}`,
                      borderLeft: `3px solid ${isMain ? 'var(--gold)' : 'var(--border)'}`,
                    }}
                  >
                    {/* Match header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: isMain ? 'var(--gold)' : 'var(--text-dim)', letterSpacing: '0.08em', fontWeight: 700 }}>
                          {isMain ? '★ MAIN EVENT' : `MATCH ${match.match_number}`}
                        </span>
                        {match.is_title_match && match.title_name && (
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', border: '1px solid var(--gold)', padding: '1px 5px', letterSpacing: '0.1em', fontWeight: 700 }}>
                            🏆 {match.title_name}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--purple-hot)', letterSpacing: '0.1em' }}>
                          {match.match_type}{match.stipulation ? ` · ${match.stipulation}` : ''}
                        </span>
                        {match.rating != null && (
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', fontWeight: 700, letterSpacing: '0.08em' }}>
                            ★ {match.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Participants */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {match.participants.map((p, i) => {
                        const isWinner = p.result === 'winner'
                        const isDraw   = match.is_draw
                        return (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            {i > 0 && (
                              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)' }}>vs</span>
                            )}
                            <span style={{
                              fontFamily: 'var(--font-display)',
                              fontSize: '0.95rem',
                              textTransform: 'uppercase',
                              color: isDraw ? 'var(--text-muted)' : isWinner ? '#00c864' : isCompleted ? 'var(--text-dim)' : 'var(--text-muted)',
                              fontWeight: isWinner ? 700 : 400,
                            }}>
                              {isWinner && isCompleted && '✓ '}{p.name}
                            </span>
                          </div>
                        )
                      })}
                      {match.is_draw && isCompleted && (
                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#f59e0b', border: '1px solid #f59e0b', padding: '1px 6px', letterSpacing: '0.1em', fontWeight: 700 }}>
                          DRAW
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Calendar cell ─────────────────────────────────── */

function CalendarCell({
  date, ppvMap, today, showMap, altShowMap, onShowClick,
}: {
  date: Date | null
  ppvMap: Record<string, DbPPV>
  today: Date
  showMap: Record<string, ShowStub>
  altShowMap: Record<string, ShowStub>
  onShowClick: (show: ShowStub) => void
}) {
  if (!date) return <div style={{ aspectRatio: '1', minHeight: 36 }} />

  const dateStr     = toDateStr(date)
  const isPast      = date < today && dateStr !== toDateStr(today)
  const isToday     = dateStr === toDateStr(today)
  const ppv         = ppvMap[dateStr]
  const hasPPV      = !!ppv
  const dbShow      = showMap[dateStr]
  const isFri       = isFriday(date) || (!!dbShow && dbShow.show_type !== 'skip') // shows can be on any date
  const hasAlt      = !!altShowMap[dateStr]
  const isSkip      = dbShow?.show_type === 'skip'
  const isTwitch    = dbShow?.show_type === 'twitch'
  const isCompleted = !isSkip && dbShow?.status === 'completed'
  const isClickable = (isFri || hasPPV || isTwitch) && !!dbShow && !isSkip

  const bgColor = hasPPV && !isSkip ? ppv.color : (isPast && isCompleted ? 'rgba(0,200,100,0.05)' : undefined)

  return (
    <div
      onClick={() => { if (isClickable) onShowClick(dbShow!) }}
      style={{
        aspectRatio: '1',
        minHeight: 36,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        backgroundColor: bgColor,
        borderBottom: (isFri || isTwitch) && !hasPPV ? `2px solid ${isSkip ? 'rgba(255,255,255,0.08)' : isCompleted ? 'rgba(0,200,100,0.4)' : isTwitch ? 'rgba(255,51,85,0.6)' : 'var(--purple)'}` : undefined,
        outline: isToday ? '2px solid var(--purple-hot)' : undefined,
        outlineOffset: -2,
        opacity: isPast && !hasPPV && !dbShow ? 0.35 : 1,
        cursor: isClickable ? 'none' : 'default',
        transition: 'filter 0.15s',
      }}
      onMouseEnter={(e) => { if (isClickable) (e.currentTarget as HTMLElement).style.filter = 'brightness(1.35)' }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = '' }}
      title={dbShow ? (dbShow.ppv_name ?? dbShow.name) : undefined}
    >
      <span style={{
        fontFamily: 'var(--font-meta)',
        fontSize: '0.6875rem',
        fontWeight: isToday ? 700 : 400,
        color: hasPPV ? '#fff' : (isFri || isTwitch) ? (isCompleted ? '#00c864' : isTwitch ? 'var(--accent-red)' : 'var(--purple-hot)') : 'var(--text-dim)',
        letterSpacing: '0.05em',
        lineHeight: 1,
      }}>
        {date.getDate()}
      </span>

      {(isFri || isTwitch) && !hasPPV && (
        <span style={{
          fontFamily: 'var(--font-meta)',
          fontSize: '0.6875rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          color: isSkip ? 'rgba(255,255,255,0.2)' : isCompleted ? '#00c864' : dbShow ? (isTwitch ? 'var(--accent-red)' : 'var(--purple-hot)') : 'var(--text-dim)',
          marginTop: '1px',
        }}>
          {isSkip ? 'BRK' : isCompleted ? '✓' : dbShow ? (isTwitch ? 'TW' : 'DAW') : ''}
        </span>
      )}
      {hasPPV && (
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', color: '#fff', marginTop: '1px', textAlign: 'center' }}>
          {ppv.abbr}
        </span>
      )}
      {/* Indicator dot when this date also has a show in the other view */}
      {hasAlt && (
        <span style={{ position: 'absolute', bottom: 2, right: 3, width: 4, height: 4, borderRadius: '50%', background: isTwitch ? 'var(--purple-hot)' : 'var(--accent-red)', opacity: 0.85 }} />
      )}
    </div>
  )
}

/* ── Month grid ────────────────────────────────────── */

function MonthGrid({ year, month, ppvMap, today, showMap, altShowMap, onShowClick }: {
  year: number; month: number; ppvMap: Record<string, DbPPV>; today: Date
  showMap: Record<string, ShowStub>; altShowMap: Record<string, ShowStub>; onShowClick: (show: ShowStub) => void
}) {
  const firstDay    = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  // Find PPV for this month from DB ppvMap
  let monthPpv: DbPPV | null = null
  for (let d = 1; d <= daysInMonth; d++) {
    const candidate = ppvMap[toDateStr(new Date(year, month, d))]
    if (candidate) { monthPpv = candidate; break }
  }

  const cells: (Date | null)[] = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', overflow: 'hidden' }}>
      {/* Month header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderBottom: '1px solid var(--border)', background: 'var(--surface-2)' }}>
        <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: 'var(--text-strong)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
          {MONTHS[month]}
        </span>
        {monthPpv && (
          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', padding: '0.25rem 0.6rem', background: monthPpv.color, color: '#fff' }}>
            {monthPpv.name}
          </span>
        )}
      </div>

      {/* Day headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border)' }}>
        {DAYS.map((d) => (
          <div key={d} style={{ textAlign: 'center', padding: '0.3rem 0', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.1em', color: d === 'Fr' ? 'var(--purple-hot)' : 'var(--text-dim)' }}>
            {d}
          </div>
        ))}
      </div>

      {/* Date cells */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
        {cells.map((date, i) => (
          <CalendarCell key={i} date={date} ppvMap={ppvMap} today={today} showMap={showMap} altShowMap={altShowMap} onShowClick={onShowClick} />
        ))}
      </div>
    </div>
  )
}

/* ── Sidebar show row ──────────────────────────────── */

function SidebarShowRow({
  show, ppv, dateLabel, onShowClick, dimmed, isSkip,
}: {
  show: ShowStub | null
  ppv: DbPPV | null
  dateLabel: string
  onShowClick: (s: ShowStub) => void
  dimmed?: boolean
  isSkip?: boolean
}) {
  const isCompleted = show?.status === 'completed'
  const isTwitch    = show?.show_type === 'twitch'
  const clickable   = !!show && !isSkip
  return (
    <div
      onClick={() => { if (clickable) onShowClick(show!) }}
      className={`show-row${ppv ? ' ppv' : ''}`}
      style={{
        cursor: clickable ? 'none' : 'default',
        opacity: dimmed ? 0.55 : isSkip ? 0.45 : 1,
        ...(ppv && !isSkip ? { borderLeftColor: ppv.color } : {}),
        ...(isSkip ? { borderLeftColor: 'rgba(255,255,255,0.1)' } : {}),
        ...(isTwitch && !ppv ? { borderLeftColor: 'rgba(255,51,85,0.5)' } : {}),
      }}
      onMouseEnter={(e) => { if (clickable) (e.currentTarget as HTMLElement).style.borderLeftColor = isCompleted ? '#00c864' : isTwitch ? 'var(--accent-red)' : 'var(--purple-hot)' }}
      onMouseLeave={(e) => { if (clickable) (e.currentTarget as HTMLElement).style.borderLeftColor = ppv ? ppv.color : isTwitch ? 'rgba(255,51,85,0.5)' : 'var(--border)' }}
    >
      {isSkip && (
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', padding: '0.18rem 0.5rem', background: 'rgba(255,255,255,0.05)', color: 'var(--text-dim)', border: '1px solid rgba(255,255,255,0.1)', flexShrink: 0 }}>
          BREAK
        </span>
      )}
      {ppv && !isSkip && (
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', padding: '0.2rem 0.5rem', background: ppv.color, color: '#fff', flexShrink: 0 }}>
          PPV
        </span>
      )}
      {isTwitch && !ppv && !isSkip && (
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', padding: '0.18rem 0.5rem', background: 'rgba(255,51,85,0.12)', color: 'var(--accent-red)', border: '1px solid rgba(255,51,85,0.3)', flexShrink: 0 }}>
          TWITCH
        </span>
      )}
      <div style={{ flex: 1 }}>
        <p style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', color: isSkip ? 'var(--text-dim)' : 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1.1 }}>
          {isSkip ? 'DAW on Break' : (show?.ppv_name ?? show?.name ?? (ppv ? ppv.name : 'DAW Weekly'))}
        </p>
        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em', marginTop: '0.15rem' }}>
          {dateLabel}
        </p>
      </div>
      {show && !isSkip && (
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: isCompleted ? '#00c864' : 'var(--purple-hot)', letterSpacing: '0.1em', flexShrink: 0 }}>
          {isCompleted ? '✓ RESULTS' : 'VIEW ›'}
        </span>
      )}
    </div>
  )
}

/* ── Helpers ───────────────────────────────────────── */

function showToDbPpv(show: ShowStub): DbPPV {
  return {
    name:  show.ppv_name ?? show.name,
    abbr:  show.ppv_abbr ?? (show.ppv_name ?? show.name).slice(0, 4).toUpperCase(),
    color: show.ppv_color ?? '#a855f7',
    date:  show.show_date,
  }
}

/* ── Main calendar component ───────────────────────── */

export default function ScheduleClient({ initialYear }: { initialYear: number }) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const [year, setYear]               = useState(initialYear)
  const [viewMonth, setViewMonth]     = useState(today.getMonth())
  const [mainShowMap, setMainShowMap] = useState<Record<string, ShowStub>>({})
  const [twitchShowMap, setTwitchShowMap] = useState<Record<string, ShowStub>>({})
  const [showTwitch, setShowTwitch]   = useState(false)
  const [recentShows, setRecentShows] = useState<ShowStub[]>([])
  const [upcomingDbShows, setUpcomingDbShows] = useState<ShowStub[]>([])
  const [activeModal, setActiveModal] = useState<ShowStub | null>(null)
  const [sidebarTab, setSidebarTab]   = useState<'upcoming' | 'recent'>('upcoming')

  // Active map switches with toggle
  const showMap = showTwitch ? twitchShowMap : mainShowMap
  const altShowMap = showTwitch ? mainShowMap : twitchShowMap

  // PPV map always from main shows
  const ppvMap: Record<string, DbPPV> = {}
  Object.values(mainShowMap)
    .filter(s => s.show_type === 'ppv')
    .forEach(s => { ppvMap[s.show_date] = showToDbPpv(s) })

  const ppvList = Object.values(ppvMap).sort((a, b) => a.date.localeCompare(b.date))

  // Shows for selected year (calendar) — split into main and twitch maps
  useEffect(() => {
    async function load() {
      const start = `${year}-01-01`
      const end   = `${year}-12-31`
      const { data } = await supabase
        .from('shows')
        .select('id, name, show_date, show_type, ppv_name, ppv_color, ppv_abbr, stream_url, status')
        .gte('show_date', start)
        .lte('show_date', end)
        .in('status', ['committed', 'completed'])
      const main: Record<string, ShowStub> = {}
      const twitch: Record<string, ShowStub> = {}
      ;(data ?? []).forEach((s: any) => {
        if (s.show_type === 'twitch') {
          twitch[s.show_date] = s
        } else {
          main[s.show_date] = s
        }
      })
      setMainShowMap(main)
      setTwitchShowMap(twitch)
    }
    load()
  }, [year])

  // Recent completed shows (sidebar — independent of year)
  useEffect(() => {
    async function loadRecent() {
      const todayStr = toDateStr(today)
      const { data } = await supabase
        .from('shows')
        .select('id, name, show_date, show_type, ppv_name, ppv_color, ppv_abbr, stream_url, status')
        .eq('status', 'completed')
        .lt('show_date', todayStr)
        .order('show_date', { ascending: false })
        .limit(20)
      setRecentShows(data ?? [])
    }
    loadRecent()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Upcoming DB shows
  useEffect(() => {
    const todayStr = toDateStr(today)
    supabase
      .from('shows')
      .select('id, name, show_date, show_type, ppv_name, ppv_color, ppv_abbr, stream_url, status')
      .eq('status', 'committed')
      .gte('show_date', todayStr)
      .order('show_date', { ascending: true })
      .limit(20)
      .then(({ data }) => setUpcomingDbShows(data ?? []))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const closeModal = useCallback(() => setActiveModal(null), [])

  const ppvCount = ppvList.length

  // Sidebar show filtering based on toggle
  const filteredUpcoming = showTwitch
    ? upcomingDbShows.filter(s => s.show_type === 'twitch')
    : upcomingDbShows.filter(s => s.show_type !== 'twitch')

  const filteredRecent = showTwitch
    ? recentShows.filter(s => s.show_type === 'twitch')
    : recentShows.filter(s => s.show_type !== 'twitch')

  const tabBtn = (id: 'upcoming' | 'recent', label: string) => (
    <button
      onClick={() => setSidebarTab(id)}
      style={{
        fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em',
        textTransform: 'uppercase', background: 'transparent', border: 'none',
        borderBottom: sidebarTab === id ? '2px solid var(--purple-hot)' : '2px solid transparent',
        color: sidebarTab === id ? 'var(--purple-hot)' : 'var(--text-dim)',
        paddingBottom: '0.4rem', cursor: 'var(--cursor-pointer)', transition: 'color 0.15s, background-color 0.15s, border-color 0.15s, opacity 0.15s, transform 0.15s, box-shadow 0.15s',
      }}
    >
      {label}
    </button>
  )

  const selectStyle: React.CSSProperties = {
    background: 'var(--surface-2)',
    border: '1px solid var(--border)',
    color: 'var(--text-strong)',
    fontFamily: 'var(--font-meta)',
    fontSize: '0.75rem',
    letterSpacing: '0.08em',
    padding: '0.5rem 0.75rem',
    outline: 'none',
    cursor: 'var(--cursor-pointer)',
    flex: 1,
  }

  // Shared toggle pill
  const viewToggle = (
    <div style={{ display: 'flex', border: '1px solid var(--border)', background: 'var(--surface-2)', alignSelf: 'flex-start' }}>
      <button
        onClick={() => setShowTwitch(false)}
        style={{
          fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', padding: '0.4rem 0.85rem',
          background: !showTwitch ? 'var(--purple)' : 'transparent',
          color: !showTwitch ? 'var(--text-strong)' : 'var(--text-muted)',
          border: 'none', borderRight: '1px solid var(--border)',
          cursor: 'var(--cursor-pointer)', transition: 'color 0.15s, background-color 0.15s, border-color 0.15s, opacity 0.15s, transform 0.15s, box-shadow 0.15s',
        }}
      >
        Live Shows
      </button>
      <button
        onClick={() => setShowTwitch(true)}
        style={{
          fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em',
          textTransform: 'uppercase', padding: '0.4rem 0.85rem',
          background: showTwitch ? 'rgba(255,51,85,0.25)' : 'transparent',
          color: showTwitch ? 'var(--accent-red)' : 'var(--text-muted)',
          border: 'none',
          cursor: 'var(--cursor-pointer)', transition: 'color 0.15s, background-color 0.15s, border-color 0.15s, opacity 0.15s, transform 0.15s, box-shadow 0.15s',
        }}
      >
        📺 Twitch
      </button>
    </div>
  )

  const sharedSidebar = (
    <>
      <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1.25rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
        {tabBtn('upcoming', 'Upcoming')}
        {tabBtn('recent', 'Recent Results')}
      </div>
      {sidebarTab === 'upcoming' ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {filteredUpcoming.length === 0 ? (
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em' }}>
                {showTwitch ? 'No upcoming Twitch showcases.' : 'No upcoming shows scheduled.'}
              </p>
            ) : filteredUpcoming.map((show) => {
              const d = new Date(show.show_date + 'T00:00:00')
              const isSkip = show.show_type === 'skip'
              const ppv = (!isSkip && show.show_type === 'ppv') ? showToDbPpv(show) : null
              return (
                <SidebarShowRow
                  key={show.id}
                  show={isSkip ? null : show}
                  ppv={ppv}
                  dateLabel={d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                  onShowClick={setActiveModal}
                  isSkip={isSkip}
                />
              )
            })}
          </div>
          {!showTwitch && (
            <>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--text-strong)', textTransform: 'uppercase', margin: '2rem 0 1rem' }}>{year} PPVs</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {ppvList.map((ppv) => {
                  const ppvShow = mainShowMap[ppv.date]
                  return (
                    <div key={ppv.date} onClick={() => { if (ppvShow) setActiveModal(ppvShow) }} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0.75rem', borderLeft: `3px solid ${ppv.color}`, cursor: ppvShow ? 'none' : 'default', transition: 'filter 0.15s' }} onMouseEnter={(e) => { if (ppvShow) (e.currentTarget as HTMLElement).style.filter = 'brightness(1.25)' }} onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = '' }}>
                      <div style={{ flex: 1 }}>
                        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: 'var(--text-strong)', fontWeight: 700, letterSpacing: '0.08em' }}>{ppv.name}</p>
                        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginTop: '0.1rem' }}>{new Date(ppv.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</p>
                      </div>
                      {ppvShow?.status === 'completed' ? <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#00c864', letterSpacing: '0.1em', flexShrink: 0 }}>✓ RESULTS</span> : <span style={{ width: 10, height: 10, borderRadius: '50%', background: ppv.color, flexShrink: 0 }} />}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filteredRecent.length === 0 ? (
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em' }}>
              {showTwitch ? 'No completed Twitch showcases.' : 'No completed shows yet.'}
            </p>
          ) : (
            filteredRecent.map((show) => {
              const d = new Date(show.show_date + 'T00:00:00')
              const ppv = show.show_type === 'ppv' ? showToDbPpv(show) : null
              return <SidebarShowRow key={show.id} show={show} ppv={ppv} dateLabel={d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} onShowClick={setActiveModal} />
            })
          )}
        </div>
      )}
    </>
  )

  return (
    <div>
      {/* Page header */}
      <div className="section-sm" style={{ borderTop: 'none', paddingBottom: '1.5rem' }}>
        <p className="section-label">DAW Warehouse LIVE</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <h1 className="section-title">Show Schedule</h1>
          <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-end', textAlign: 'right' }}>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.5rem', color: 'var(--purple-hot)', lineHeight: 1 }}>52</div>
              <div style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>Weekly Shows</div>
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.5rem', color: 'var(--gold)', lineHeight: 1 }}>{ppvCount}</div>
              <div style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>PPV Events</div>
            </div>
          </div>
        </div>
      </div>

      {/* ── DESKTOP: year tabs + 12-month grid + sidebar ── */}
      <div className="schedule-desktop">
        <div style={{ padding: '0 3rem', marginBottom: '1.5rem', borderBottom: '1px solid var(--surface-3)', paddingBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '2.5rem', flexWrap: 'wrap' }}>
            {[...YEARS].reverse().map((y) => (
              <button key={y} onClick={() => setYear(y)} style={{ fontFamily: 'var(--font-display)', fontSize: '1.3rem', color: year === y ? 'white' : 'var(--text-dim)', background: 'transparent', border: 'none', borderBottom: year === y ? '2px solid var(--purple-hot)' : '2px solid transparent', paddingBottom: '0.4rem', cursor: 'var(--cursor-pointer)', transition: 'color 0.15s, background-color 0.15s, border-color 0.15s, opacity 0.15s, transform 0.15s, box-shadow 0.15s' }}>
                {y}
              </button>
            ))}
          </div>
          {viewToggle}
        </div>
        {!showTwitch && ppvList.length > 0 && (
          <div style={{ padding: '0 3rem', marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.2rem', textTransform: 'uppercase', marginRight: '1rem' }}>PPV EVENTS</span>
            {ppvList.map((ppv) => (
              <span key={ppv.date} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontFamily: 'var(--font-display)', fontSize: '0.6875rem', letterSpacing: '0.05em', padding: '0.25rem 0.6rem', border: `1px solid ${ppv.color}`, color: ppv.color, textTransform: 'uppercase' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: ppv.color, display: 'inline-block' }} />{ppv.name}
              </span>
            ))}
          </div>
        )}
        {showTwitch && (
          <div style={{ padding: '0 3rem', marginBottom: '2rem' }}>
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--accent-red)', letterSpacing: '0.08em', opacity: 0.8 }}>
              Showing Twitch Showcase matches · Small dot on a date means a Live Show also occurred that day
            </span>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 0, borderTop: '1px solid var(--border)' }}>
          <div style={{ padding: '2rem 3rem', borderRight: '1px solid var(--border)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem' }}>
              {MONTHS.map((_, monthIdx) => (
                <MonthGrid key={monthIdx} year={year} month={monthIdx} ppvMap={showTwitch ? {} : ppvMap} today={today} showMap={showMap} altShowMap={altShowMap} onShowClick={setActiveModal} />
              ))}
            </div>
          </div>
          <div style={{ padding: '2rem' }}>{sharedSidebar}</div>
        </div>
      </div>

      {/* ── MOBILE: month/year pickers + single month + shows ── */}
      <div className="schedule-mobile" style={{ padding: '1rem clamp(1.25rem,4vw,2rem) 2rem' }}>
        {/* Pickers + toggle */}
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.85rem' }}>
          <select value={viewMonth} onChange={e => setViewMonth(Number(e.target.value))} style={selectStyle}>
            {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={selectStyle}>
            {[...YEARS].reverse().map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div style={{ marginBottom: '1rem' }}>{viewToggle}</div>

        {/* Single month calendar */}
        <MonthGrid year={year} month={viewMonth} ppvMap={showTwitch ? {} : ppvMap} today={today} showMap={showMap} altShowMap={altShowMap} onShowClick={setActiveModal} />

        {/* Upcoming / recent below calendar */}
        <div style={{ marginTop: '1.5rem' }}>{sharedSidebar}</div>
      </div>

      {/* Show modal */}
      {activeModal && <ShowModal show={activeModal} onClose={closeModal} />}
    </div>
  )
}
