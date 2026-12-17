'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import type { DBStoryNote } from '../types'

const NOTE_TYPES   = ['Feud Idea','Storyline Arc','PPV Idea','Character Note','Faction Note','Other']

const ERR: React.CSSProperties = { fontSize: '0.75rem', color: 'var(--accent-red)', border: '1px solid rgba(200,0,0,0.4)', background: 'rgba(200,0,0,0.08)', padding: '0.5rem 0.75rem', marginBottom: '1rem' }

/* ── Story Development ───────────────────────────────── */

export function StoryDevelopment() {
  const { user } = useAuth()
  const [notes, setNotes]           = useState<DBStoryNote[]>([])
  const [loadingNotes, setLoadingNotes] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [wrestlers, setWrestlers]   = useState<{ id: string; name: string }[]>([])
  const [teams, setTeams]           = useState<{ id: string; name: string }[]>([])
  const [filterWrestler, setFilterWrestler] = useState('')
  const [filterTeam, setFilterTeam]         = useState('')

  const [noteType, setNoteType]     = useState(NOTE_TYPES[0])
  const [title, setTitle]           = useState('')
  const [body, setBody]             = useState('')
  const [tagWrestlers, setTagWrestlers] = useState<string[]>([])
  const [tagTeams, setTagTeams]         = useState<string[]>([])
  const [priority, setPriority]     = useState<'low' | 'normal' | 'high'>('normal')
  const [submitting, setSubmitting] = useState(false)

  const fetchNotes = useCallback(async () => {
    setLoadingNotes(true)
    const { data, error } = await supabase
      .from('story_notes')
      .select('*')
      .order('created_at', { ascending: false })
    if (error || !data) { setErr(`Could not load story notes. ${error?.message ?? ''}`); setLoadingNotes(false); return }
    setErr(null)

    const authorIds = [...new Set(data.map((n) => n.created_by).filter(Boolean))] as string[]
    let profileMap: Record<string, string> = {}
    if (authorIds.length) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, display_name')
        .in('id', authorIds)
      for (const p of profiles ?? []) { if (p.display_name) profileMap[p.id] = p.display_name }
    }

    setNotes(data.map((n) => ({ ...n, author_name: n.created_by ? (profileMap[n.created_by] ?? null) : null })))
    setLoadingNotes(false)
  }, [])

  useEffect(() => {
    fetchNotes()
    Promise.all([
      supabase.from('wrestlers').select('id, name').eq('status', 'hired').order('name'),
      supabase.from('teams').select('id, name').eq('active', true).order('name'),
    ]).then(([w, t]) => { setWrestlers(w.data ?? []); setTeams(t.data ?? []) })
  }, [fetchNotes])

  async function toggleResolved(note: DBStoryNote) {
    const { error } = await supabase.from('story_notes').update({ resolved: !note.resolved }).eq('id', note.id)
    if (error) { setErr(`Could not update the note. ${error.message}`); return }
    setNotes((prev) => prev.map((n) => n.id === note.id ? { ...n, resolved: !n.resolved } : n))
  }

  async function submitNote() {
    if (!body.trim()) return
    setSubmitting(true)
    const { data, error } = await supabase.from('story_notes').insert({
      note_type: noteType,
      title: title.trim() || noteType,
      body: body.trim(),
      wrestler_ids: tagWrestlers,
      team_ids: tagTeams,
      priority,
      created_by: user?.id ?? null,
    }).select('*').single()
    setSubmitting(false)
    if (error || !data) { setErr(`Could not save the note, so it is still in the form. ${error?.message ?? ''}`); return }
    setErr(null)
    const { data: profile } = await supabase.from('profiles').select('display_name').eq('id', data.created_by ?? '').maybeSingle()
    setNotes((prev) => [{ ...data, author_name: profile?.display_name ?? null }, ...prev])
    setTitle(''); setBody(''); setTagWrestlers([]); setTagTeams([])
  }

  const filteredNotes = notes.filter((n) => {
    if (filterWrestler && !n.wrestler_ids?.includes(filterWrestler)) return false
    if (filterTeam && !n.team_ids?.includes(filterTeam)) return false
    return true
  })

  const metaStyle: React.CSSProperties = { fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.12em' }
  const dimStyle: React.CSSProperties = { ...metaStyle, color: 'var(--text-dim)' }

  return (
    <div>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--text-strong)', textTransform: 'uppercase', marginBottom: '1.5rem' }}>Story Development</h2>
      {err && <p role="alert" style={ERR}>{err} <button type="button" onClick={fetchNotes} style={{ background: 'none', border: 0, color: 'inherit', textDecoration: 'underline', cursor: 'var(--cursor-pointer)', font: 'inherit' }}>Retry</button></p>}

      {/* Add Note Form */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', padding: '1.5rem', marginBottom: '2rem' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: 'var(--text-strong)', textTransform: 'uppercase', marginBottom: '1rem' }}>New Story Note</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label className="form-label">Note Type</label>
            <select className="form-input form-select" value={noteType} onChange={(e) => setNoteType(e.target.value)}>
              {NOTE_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label className="form-label">Priority</label>
            <select className="form-input form-select" value={priority} onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label className="form-label">Title (optional)</label>
            <input className="form-input" placeholder="Short title…" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label className="form-label">Tag Wrestlers</label>
            <select className="form-input form-select" value="" onChange={(e) => { if (e.target.value && !tagWrestlers.includes(e.target.value)) setTagWrestlers((p) => [...p, e.target.value]) }}>
              <option value="">+ Add wrestler…</option>
              {wrestlers.filter((w) => !tagWrestlers.includes(w.id)).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            {tagWrestlers.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.4rem' }}>
                {tagWrestlers.map((id) => {
                  const w = wrestlers.find((x) => x.id === id)
                  return w ? <span key={id} onClick={() => setTagWrestlers((p) => p.filter((x) => x !== id))} style={{ ...dimStyle, padding: '0.2rem 0.5rem', background: 'rgba(128,0,218,0.12)', border: '1px solid var(--purple)', cursor: 'var(--cursor-pointer)' }}>{w.name} ×</span> : null
                })}
              </div>
            )}
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label className="form-label">Tag Factions</label>
            <select className="form-input form-select" value="" onChange={(e) => { if (e.target.value && !tagTeams.includes(e.target.value)) setTagTeams((p) => [...p, e.target.value]) }}>
              <option value="">+ Add faction…</option>
              {teams.filter((t) => !tagTeams.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {tagTeams.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.4rem' }}>
                {tagTeams.map((id) => {
                  const t = teams.find((x) => x.id === id)
                  return t ? <span key={id} onClick={() => setTagTeams((p) => p.filter((x) => x !== id))} style={{ ...dimStyle, padding: '0.2rem 0.5rem', background: 'rgba(128,0,218,0.12)', border: '1px solid var(--purple)', cursor: 'var(--cursor-pointer)' }}>{t.name} ×</span> : null
                })}
              </div>
            )}
          </div>
        </div>
        <div className="form-field" style={{ marginBottom: '0.75rem' }}>
          <label className="form-label">Note</label>
          <textarea className="form-input form-textarea" rows={3} placeholder="Describe the feud, arc, or idea…" value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={submitNote} disabled={submitting || !body.trim()}>{submitting ? 'Saving…' : 'Add to Story Board'}</button>
      </div>

      {/* Filter Row */}
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <p style={{ ...metaStyle, color: 'var(--purple-hot)', fontWeight: 700, letterSpacing: '0.25em' }}>STORY BOARD</p>
        <select className="form-input form-select" style={{ width: 'auto', fontSize: '0.7rem', padding: '0.3rem 0.5rem' }} value={filterWrestler} onChange={(e) => setFilterWrestler(e.target.value)}>
          <option value="">All Wrestlers</option>
          {wrestlers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select className="form-input form-select" style={{ width: 'auto', fontSize: '0.7rem', padding: '0.3rem 0.5rem' }} value={filterTeam} onChange={(e) => setFilterTeam(e.target.value)}>
          <option value="">All Factions</option>
          {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {(filterWrestler || filterTeam) && (
          <button onClick={() => { setFilterWrestler(''); setFilterTeam('') }} style={{ ...dimStyle, background: 'none', border: 'none', cursor: 'var(--cursor-pointer)', padding: 0 }}>✕ Clear</button>
        )}
        <span style={{ ...dimStyle, marginLeft: 'auto' }}>{filteredNotes.length} note{filteredNotes.length !== 1 ? 's' : ''}</span>
      </div>

      {loadingNotes ? (
        <p style={dimStyle}>Loading…</p>
      ) : filteredNotes.length === 0 ? (
        <p style={dimStyle}>No story notes{filterWrestler || filterTeam ? ' matching this filter' : ' yet'}.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filteredNotes.map((n) => {
            const taggedWrestlerNames = (n.wrestler_ids ?? []).map((id) => wrestlers.find((w) => w.id === id)?.name).filter(Boolean)
            const taggedTeamNames = (n.team_ids ?? []).map((id) => teams.find((t) => t.id === id)?.name).filter(Boolean)
            const priorityColor = n.priority === 'high' ? 'var(--accent-red)' : n.priority === 'low' ? 'var(--text-dim)' : 'var(--purple)'
            return (
              <div key={n.id} style={{ padding: '0.85rem 1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${priorityColor}`, opacity: n.resolved ? 0.55 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.3rem', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ ...metaStyle, color: 'var(--purple-hot)', fontWeight: 700 }}>{n.note_type.toUpperCase()}</span>
                    {n.title && n.title !== n.note_type && <span style={{ ...metaStyle, color: 'var(--text-strong)' }}>— {n.title}</span>}
                    {[...taggedWrestlerNames, ...taggedTeamNames].map((name) => (
                      <span key={name} style={{ ...dimStyle, padding: '0.1rem 0.4rem', background: 'rgba(128,0,218,0.1)', border: '1px solid var(--border)' }}>{name}</span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexShrink: 0 }}>
                    {n.author_name && <span style={dimStyle}>{n.author_name}</span>}
                    <span style={dimStyle}>{new Date(n.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                    <button onClick={() => toggleResolved(n)} title={n.resolved ? 'Mark active' : 'Mark done / scrapped'} style={{ background: 'none', border: '1px solid var(--border)', color: n.resolved ? 'var(--text-dim)' : 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.58rem', padding: '0.2rem 0.5rem', cursor: 'var(--cursor-pointer)', letterSpacing: '0.08em' }}>
                      {n.resolved ? 'REOPEN' : 'DONE'}
                    </button>
                  </div>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.6, textDecoration: n.resolved ? 'line-through' : 'none' }}>{n.body}</p>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
