import { createClient } from '@/lib/supabase-server'
import { notFound } from 'next/navigation'
import { Metadata } from 'next'
import Link from 'next/link'
import TitleHistoryTab from '@/components/TitleHistoryTab'
import { toSlug } from '@/lib/slug'

interface PageProps {
  params: Promise<{ slug: string }>
}

interface BioParsed {
  height?: string
  weightClass?: string
  style?: string
  finisher?: string
  finishers?: string
}

interface StatLine { w: number; l: number; d: number; total: number }

// Match type buckets based on actual DB values
const SINGLE_TYPES  = ['Single', 'Singles', 'Title Match']
const TAG_TYPES     = ['Tag Team', 'Tag Team 4-Way', 'Mixed Tag Team', 'Tornado Tag Team',
                       'Tornado Tag Team 3-Way', 'Triple Threat Tag Team', '3-Man Tag',
                       '6-Man Tag Team', 'Handicap Tag Team', '2v2v2', '2v2v2v2']
const MULTI_TYPES   = ['Triple Threat', 'Fatal 4-Way', '5-Man', '6-Man', 'MitB',
                       'Underground', 'Handicap (1v2)', 'Handicap (1v3)']
const RUMBLE_TYPES  = ['Battle Royale', 'Royal Rumble']

function calcStat(rows: { result: string; match_type: string }[], types: string[]): StatLine {
  const filtered = rows.filter(r => types.includes(r.match_type))
  return {
    w:     filtered.filter(r => r.result === 'winner').length,
    l:     filtered.filter(r => r.result === 'loser').length,
    d:     filtered.filter(r => r.result === 'draw').length,
    total: filtered.length,
  }
}

async function getWrestler(slug: string) {
  const supabase = await createClient()

  // Slugs come from names, so match on a light id+name list, then load the one full row
  const { data: names } = await supabase.from('wrestlers').select('id, name').eq('brand', 'DAW')
  const match = names?.find((w) => toSlug(w.name) === slug)
  if (!match) return null

  const { data: wrestler } = await supabase.from('wrestlers').select('*').eq('id', match.id).single()
  if (!wrestler) return null

  // Get all team IDs this wrestler has ever been part of (for tag match credit)
  const { data: memberships } = await supabase
    .from('team_memberships')
    .select('team_id')
    .eq('wrestler_id', wrestler.id)
  const teamIds = (memberships ?? []).map((m: { team_id: string }) => m.team_id).filter(Boolean)

  const MATCH_SELECT = `
    result,
    matches!inner(
      id, match_type, scheme, stipulation, is_title_match, is_draw, rating,
      shows!inner(name, show_date, ppv_name, status),
      titles(name),
      match_participants(result, wrestlers(id, name), teams(id, name))
    )
  `

  const [recordRes, reignsRes, directRes, teamRes, currentTeamsRes, finesRes] = await Promise.all([
    supabase.from('wrestler_records').select('*').eq('id', wrestler.id).single(),
    supabase
      .from('title_reigns')
      .select('*, titles(name, category, image_url)')
      .eq('holder_wrestler_id', wrestler.id)
      .order('won_date', { ascending: false }),
    supabase.from('match_participants').select(MATCH_SELECT).eq('wrestler_id', wrestler.id),
    teamIds.length > 0
      ? supabase.from('match_participants').select(MATCH_SELECT).in('team_id', teamIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    supabase
      .from('team_memberships')
      .select('teams(id, name, active)')
      .eq('wrestler_id', wrestler.id)
      .is('end_date', null),

    supabase
      .from('fines')
      .select('id, amount, reason, issued_date, paid, shows(name, ppv_name), matches(match_number)')
      .eq('wrestler_id', wrestler.id)
      .order('issued_date', { ascending: false }),
  ])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const directData = (directRes.data ?? []) as any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const teamData   = (teamRes.data   ?? []) as any[]

  // Deduplicate: if wrestler was entered both directly and via team in same match, keep direct
  const directMatchIds = new Set(directData.map((mp: any) => mp.matches?.id))
  const uniqueTeamData = teamData.filter((mp: any) => !directMatchIds.has(mp.matches?.id))

  // Only show matches from completed shows
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allParticipations = ([...directData, ...uniqueTeamData] as any[])
    .filter((mp: any) => mp.matches?.shows?.status === 'completed')

  const allMatchRows = allParticipations.map((mp: any) => ({
    result:     mp.result as string,
    match_type: mp.matches?.match_type as string,
  }))

  const breakdown = {
    singles:  calcStat(allMatchRows, SINGLE_TYPES),
    tag:      calcStat(allMatchRows, TAG_TYPES),
    multiMan: calcStat(allMatchRows, MULTI_TYPES),
    rumble:   calcStat(allMatchRows, RUMBLE_TYPES),
    total: {
      w:     allMatchRows.filter(r => r.result === 'winner').length,
      l:     allMatchRows.filter(r => r.result === 'loser').length,
      d:     allMatchRows.filter(r => r.result === 'draw').length,
      total: allMatchRows.length,
    },
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const currentTeams = (currentTeamsRes.data ?? []).map((m: any) => m.teams).filter((t: any) => t?.active)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fines = (finesRes.data ?? []) as any[]

  const matchHistory = [...allParticipations].sort((a: any, b: any) =>
    (b.matches?.shows?.show_date ?? '').localeCompare(a.matches?.shows?.show_date ?? '')
  )

  return {
    wrestler,
    record: recordRes.data,
    reigns: reignsRes.data ?? [],
    matchHistory,
    breakdown,
    currentTeams,
    fines,
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const data = await getWrestler(slug)
  if (!data) return { title: 'Wrestler Not Found' }
  return {
    title: data.wrestler.name,
    description: `Stats, title history, and match log for ${data.wrestler.name} in DAW Warehouse LIVE.`,
  }
}

export default async function WrestlerStatPage({ params }: PageProps) {
  const { slug } = await params
  const data = await getWrestler(slug)
  if (!data) notFound()

  const { wrestler, record, reigns, matchHistory, breakdown, currentTeams, fines } = data

  const winPct    = record?.win_pct ?? 0
  const avgRating = record?.avg_rating ?? null

  const currentReign = reigns.find((r: { lost_date: string | null }) => !r.lost_date)
  const isHeel   = wrestler.role === 'Heel'
  const isFace   = wrestler.role === 'Face'
  const isLegend = !!wrestler.legend

  let bio: BioParsed = {}
  if (wrestler.bio) {
    try { bio = JSON.parse(wrestler.bio) } catch { /* plain text */ }
  }

  // One move per line, "Name | optional description"
  const finisherMoves = (bio.finishers ?? '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [name, ...rest] = l.split('|')
    return { name: name.trim(), description: rest.join('|').trim() }
  })

  const accentColor = currentReign
    ? 'var(--gold)'
    : isLegend
    ? 'rgba(255,201,51,0.75)'
    : isFace
    ? 'rgba(60,130,255,0.9)'
    : isHeel
    ? 'var(--accent-red)'
    : 'var(--purple-hot)'

  return (
    <div>
      {/* ── Fixed side tab — always visible ─────────────── */}
      <TitleHistoryTab reigns={reigns} />

      {/* ── Hero: alignment bg, portrait as natural-sized centered img ─ */}
      <section
        style={{
          position: 'relative',
          height: 'clamp(380px, 60vh, 550px)',
          overflow: 'hidden',
          background: 'rgb(10,10,14)',
        }}
      >
        {/* Alignment color hint — subtle tint over dark bg */}
        {(isFace || isHeel || currentReign) && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none',
            background: currentReign
              ? 'linear-gradient(to bottom, rgba(30,20,0,0.45) 0%, transparent 70%)'
              : isFace
              ? 'linear-gradient(to bottom, rgba(0,53,142,0.35) 0%, transparent 70%)'
              : 'linear-gradient(to bottom, rgba(67,4,4,0.35) 0%, transparent 70%)',
          }} />
        )}

        {/* Portrait — no inner box, just the img centred in section */}
        {wrestler.render_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={wrestler.render_url}
            alt={wrestler.name}
            style={{
              position: 'absolute',
              top: 0,
              left: '50%',
              transform: 'translateX(-50%)',
              height: '115%',
              width: 'auto',
              display: 'block',
              zIndex: 1,
            }}
          />
        ) : (
          <div style={{ position: 'absolute', inset: 0 }}><SilhouettePlaceholder /></div>
        )}

        {/* Bottom fade */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '40%', background: 'linear-gradient(to bottom, transparent 0%, rgba(10,10,14,0.98) 100%)', pointerEvents: 'none', zIndex: 2 }} />

        {/* Name / info pinned bottom-left */}
        <div style={{ position: 'absolute', bottom: '1.5rem', left: 0, right: 0, padding: '0 clamp(1.5rem,4vw,3rem)', zIndex: 3 }}>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
            {wrestler.injured && (
              <span className="pill pill-red" style={{ fontSize: '0.6875rem' }}>Injured</span>
            )}
            {isLegend && (
              <div style={{ background: 'rgba(20,14,0,0.85)', border: '1px solid rgba(255,201,51,0.5)', color: 'rgba(255,201,51,0.9)', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.08em', padding: '3px 8px', textTransform: 'uppercase' }}>
                ★ LEGEND
              </div>
            )}
            {wrestler.division && (
              <span className="pill" style={{ background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.7)', backdropFilter: 'blur(4px)' }}>{wrestler.division}</span>
            )}
            {wrestler.role && (
              <span className="pill" style={{
                background: 'rgba(0,0,0,0.55)',
                border: `1px solid ${isHeel ? 'var(--accent-red)' : isFace ? 'rgba(60,130,255,0.7)' : '#00c864'}`,
                color: isHeel ? 'var(--accent-red)' : isFace ? 'rgba(80,150,255,1)' : '#00c864',
                backdropFilter: 'blur(4px)',
              }}>{wrestler.role}</span>
            )}
          </div>

          <h1 style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(2.5rem, 6vw, 5rem)',
            lineHeight: 0.88,
            color: 'white',
            textTransform: 'uppercase',
            textShadow: '0 2px 24px rgba(0,0,0,0.8)',
            borderLeft: `5px solid ${accentColor}`,
            paddingLeft: '1rem',
            margin: 0,
          }}>
            {wrestler.name}
          </h1>

          {currentReign && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingLeft: '1.25rem', marginTop: '0.6rem' }}>
              {currentReign.titles?.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentReign.titles.image_url}
                  alt=""
                  style={{ height: 38, maxWidth: 90, objectFit: 'contain', filter: 'drop-shadow(0 2px 8px rgba(255,201,51,0.5))', flexShrink: 0 }}
                />
              )}
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', letterSpacing: '0.08em', fontWeight: 700, margin: 0 }}>
                ★ {currentReign.titles?.name}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ── Backstory / Stats section ─────────────────────── */}
      <section style={{ padding: '3rem 3rem 2.5rem', background: 'rgb(10,10,14)', borderBottom: '1px solid var(--border)' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3rem', alignItems: 'start' }}>

          {/* Left: career stat breakdown */}
          <div>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: accentColor, letterSpacing: '0.08em', fontWeight: 700, marginBottom: '1rem', textTransform: 'uppercase' }}>
              Career Record
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
              <StatRow label="Singles"    stat={breakdown.singles}  accent={accentColor} />
              <StatRow label="Tag Team"   stat={breakdown.tag}      accent={accentColor} />
              <StatRow label="Multi-Man"  stat={breakdown.multiMan} accent={accentColor} />
              <StatRow label="Royal Rumble / Battle Royal" stat={breakdown.rumble} accent={accentColor} />
              <div style={{ height: 1, background: 'var(--border)', margin: '0.25rem 0' }} />
              <StatRow label="Total" stat={breakdown.total} accent={accentColor} bold />
            </div>

            {/* Win % and rating */}
            <div style={{ display: 'flex', gap: '2rem', marginTop: '1.5rem', padding: '1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${accentColor}`, flexWrap: 'wrap' }}>
              <div>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.2rem' }}>Win %</p>
                <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', color: 'var(--purple-hot)', lineHeight: 1 }}>{winPct}%</p>
              </div>
              {avgRating && (
                <div>
                  <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.2rem' }}>Avg Match ★</p>
                  <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', color: 'var(--gold)', lineHeight: 1 }}>{avgRating}/5</p>
                </div>
              )}
              {fines.length > 0 && (() => {
                const unpaid = fines.filter((f: any) => !f.paid).reduce((s: number, f: any) => s + f.amount, 0)
                return (
                  <div style={{ marginLeft: 'auto' }}>
                    <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.2rem' }}>Fines</p>
                    <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', color: 'var(--accent-red)', lineHeight: 1 }}>${unpaid.toLocaleString()}</p>
                  </div>
                )
              })()}
            </div>

            {/* Fines list — only shown if wrestler has fines */}
            {fines.length > 0 && (
              <div style={{ marginTop: '1.25rem' }}>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Fine History</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  {fines.map((f: any) => (
                    <div key={f.id} style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', padding: '0.5rem 0.75rem', background: 'var(--surface)', border: `1px solid ${f.paid ? 'var(--border)' : 'rgba(255,51,85,0.25)'}`, flexWrap: 'wrap', opacity: f.paid ? 0.55 : 1 }}>
                      <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: f.paid ? 'var(--text-dim)' : 'var(--accent-red)', flexShrink: 0 }}>${f.amount.toLocaleString()}</span>
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-muted)', flex: 1, minWidth: 0 }}>{f.reason || '—'}</span>
                      {f.paid
                        ? <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#00c864', letterSpacing: '0.08em', fontWeight: 700, flexShrink: 0 }}>PAID</span>
                        : <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--accent-red)', letterSpacing: '0.08em', fontWeight: 700, flexShrink: 0 }}>UNPAID</span>
                      }
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', flexShrink: 0 }}>
                        {new Date(f.issued_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        {(f.shows?.ppv_name ?? f.shows?.name) ? ` · ${f.shows.ppv_name ?? f.shows.name}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Faction / Team links */}
            {currentTeams.length > 0 && (
              <div style={{ marginTop: '1.25rem' }}>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Current Faction / Team</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {currentTeams.map((team: { id: string; name: string }) => (
                    <Link
                      key={team.id}
                      href={`/roster/factions/${toSlug(team.name)}`}
                      className="hover-glow"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.6rem',
                        padding: '0.5rem 0.85rem',
                        background: 'rgba(128,0,218,0.08)',
                        border: '1px solid var(--purple)',
                        color: 'var(--purple-hot)',
                        fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700,
                        letterSpacing: '0.1em', textDecoration: 'none', textTransform: 'uppercase',
                      }}
                    >
                      <span>↗</span> {team.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: bio details + backstory */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: accentColor, letterSpacing: '0.08em', fontWeight: 700, marginBottom: '1rem', textTransform: 'uppercase' }}>
                Superstar Info
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                {bio.height      && <BioStat label="Height"        value={bio.height} />}
                {bio.weightClass && <BioStat label="Weight Class"  value={bio.weightClass} />}
                {wrestler.country && <BioStat label="Hometown"     value={wrestler.country} />}
                {wrestler.division && <BioStat label="Division"    value={wrestler.division} />}
                {bio.style       && <BioStat label="Fighting Style" value={bio.style} />}
                {bio.finisher && !bio.finishers && <BioStat label="Finisher"      value={bio.finisher} />}
              </div>
              {finisherMoves.length > 0 && (
                <div style={{ marginTop: '1rem', padding: '0.85rem 1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${accentColor}` }}>
                  <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                    Finishing Move{finisherMoves.length > 1 ? 's' : ''}
                  </p>
                  {finisherMoves.map((m, i) => (
                    <div key={i} style={{ marginTop: i ? '0.6rem' : 0 }}>
                      <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1.1, margin: 0 }}>{m.name}</p>
                      {m.description && <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: 'var(--text-dim)', lineHeight: 1.5, margin: '0.15rem 0 0' }}>{m.description}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {wrestler.gimmick && (
              <div style={{ padding: '0.85rem 1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${accentColor}` }}>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.4rem' }}>Gimmick / Style</p>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5, fontStyle: 'italic' }}>
                  &ldquo;{wrestler.gimmick}&rdquo;
                </p>
              </div>
            )}

            {/* Backstory */}
            {wrestler.backstory && (
              <details style={{ border: '1px solid var(--border)' }}>
                <summary style={{
                  fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700,
                  color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase',
                  cursor: 'var(--cursor-pointer)', listStyle: 'none',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.65rem 1rem', userSelect: 'none',
                }}>
                  <span>Backstory</span>
                  <span style={{ opacity: 0.5 }}>▾</span>
                </summary>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.75, padding: '0.75rem 1rem 1rem' }}>{wrestler.backstory}</p>
              </details>
            )}
          </div>
        </div>
      </section>

      {/* ── Match History — wider contained box ───────────── */}
      <section style={{ padding: '2.5rem 2.5rem 4rem', background: 'var(--bg-top)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', background: 'var(--surface)', border: '1px solid var(--border)', overflow: 'hidden' }}>
          <div style={{
            padding: '0.85rem 1.25rem',
            background: 'var(--surface-2)',
            borderBottom: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', color: 'var(--text-strong)', textTransform: 'uppercase', margin: 0 }}>
              Match History
            </h2>
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>
              {matchHistory.length} MATCHES
            </span>
          </div>

          {matchHistory.length === 0 ? (
            <p style={{ padding: '2rem 1.25rem', color: 'var(--text-muted)', fontFamily: 'var(--font-meta)', fontSize: '0.72rem', letterSpacing: '0.08em' }}>
              No match history found.
            </p>
          ) : (
            <div style={{ maxHeight: 580, overflowY: 'auto' }}>
              {matchHistory.map((mp: {
                result: string
                matches: {
                  match_type: string
                  scheme?: string | null
                  stipulation: string | null
                  is_title_match: boolean
                  is_draw: boolean
                  rating: number | null
                  shows: { name: string; show_date: string; ppv_name: string | null }
                  titles: { name: string } | null
                  match_participants: { result: string; wrestlers: { id: string; name: string } | null; teams: { id: string; name: string } | null }[]
                }
              }, i: number) => {
                const m      = mp.matches
                const isWin  = mp.result === 'winner'
                const isDraw = mp.result === 'draw'
                const opponents = m.match_participants
                  .filter((p) => p.wrestlers?.id !== wrestler.id && p.teams === null)
                  .map((p) => p.wrestlers?.name ?? p.teams?.name)
                  .filter(Boolean)
                  .slice(0, 3)
                  .join(', ')

                return (
                  <div key={i} style={{
                    display: 'grid',
                    gridTemplateColumns: '48px 1fr auto',
                    gap: '1rem',
                    alignItems: 'center',
                    padding: '0.7rem 1.25rem',
                    borderBottom: '1px solid rgba(42,42,51,0.5)',
                    borderLeft: `3px solid ${isWin ? '#00c864' : isDraw ? 'rgba(255,255,255,0.15)' : 'var(--accent-red)'}`,
                  }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', color: isWin ? '#00c864' : isDraw ? 'var(--text-dim)' : 'var(--accent-red)', textTransform: 'uppercase', lineHeight: 1 }}>
                      {isWin ? 'W' : isDraw ? 'D' : 'L'}
                    </span>
                    <div>
                      <p style={{ fontFamily: 'var(--font-display)', fontSize: '0.88rem', color: 'var(--text-strong)', lineHeight: 1.1, textTransform: 'uppercase' }}>
                        {m.scheme === 'Promo'
                          ? (m.stipulation ?? 'Promo')
                          : opponents ? `vs. ${opponents}` : m.match_type}
                      </p>
                      <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginTop: '0.15rem' }}>
                        {new Date(m.shows.show_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        {' · '}{m.shows.ppv_name ?? m.shows.name}
                        {' · '}<span style={{ color: 'var(--text-muted)' }}>{m.scheme === 'Promo' ? 'Promo' : m.match_type}</span>
                        {m.is_title_match && m.titles ? ` · ${m.titles.name}` : ''}
                        {m.stipulation ? ` · ${m.stipulation}` : ''}
                      </p>
                    </div>
                    {m.rating && (
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', letterSpacing: '0.1em', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ★ {m.rating}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────

function StatRow({ label, stat, accent, bold }: { label: string; stat: StatLine; accent: string; bold?: boolean }) {
  if (stat.total === 0) return null
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '160px 1fr',
      gap: '1rem',
      alignItems: 'center',
      padding: '0.55rem 0.85rem',
      background: bold ? 'rgba(255,255,255,0.04)' : 'transparent',
      borderBottom: bold ? 'none' : '1px solid rgba(42,42,51,0.4)',
    }}>
      <span style={{ fontFamily: 'var(--font-meta)', fontSize: bold ? '0.65rem' : '0.6rem', color: bold ? 'var(--text-strong)' : 'var(--text-dim)', letterSpacing: '0.08em', fontWeight: bold ? 700 : 400, textTransform: 'uppercase' }}>
        {label}
      </span>
      <span style={{ fontFamily: 'var(--font-meta)', fontSize: bold ? '0.72rem' : '0.65rem', letterSpacing: '0.06em', fontWeight: bold ? 700 : 400 }}>
        <span style={{ color: '#00c864' }}>{stat.w}W</span>
        <span style={{ color: 'rgba(255,255,255,0.2)', margin: '0 6px' }}>·</span>
        <span style={{ color: 'var(--accent-red)' }}>{stat.l}L</span>
        <span style={{ color: 'rgba(255,255,255,0.2)', margin: '0 6px' }}>·</span>
        <span style={{ color: 'rgba(255,255,255,0.4)' }}>{stat.d}D</span>
        <span style={{ color: 'var(--text-dim)', marginLeft: 10, fontSize: '0.6875rem' }}>({stat.total})</span>
      </span>
    </div>
  )
}

function BioStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: '0.65rem 0.85rem', background: 'var(--surface)', border: '1px solid var(--border)' }}>
      <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>{label}</p>
      <p style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1.1 }}>{value}</p>
    </div>
  )
}

function SilhouettePlaceholder() {
  return (
    <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, var(--surface-2) 0%, var(--surface-3) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox="0 0 100 140" style={{ width: '30%', height: '30%', opacity: 0.1 }} fill="white">
        <ellipse cx="50" cy="22" rx="16" ry="18" />
        <path d="M20 140 Q25 90 50 80 Q75 90 80 140Z" />
        <path d="M50 80 Q30 85 18 110 L30 115 Q38 95 50 90Z" />
        <path d="M50 80 Q70 85 82 110 L70 115 Q62 95 50 90Z" />
      </svg>
    </div>
  )
}
