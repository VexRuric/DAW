'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'

interface OwnerRow { id: string; name: string; status: string; submitted_by: string | null; owner: { display_name: string | null; twitch_handle: string | null } | null }
interface ProfileResult { id: string; display_name: string | null; twitch_handle: string | null }

/* ── Ownership Assignment ────────────────────────────── */

export function OwnershipSection() {
  const [tab, setTab]               = useState<'wrestlers' | 'factions'>('wrestlers')
  const [items, setItems]           = useState<OwnerRow[]>([])
  const [loading, setLoading]       = useState(true)
  const [listSearch, setListSearch] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [profileQuery, setProfileQuery] = useState('')
  const [profileResults, setProfileResults] = useState<ProfileResult[]>([])
  const [allUsers, setAllUsers]     = useState<{ id: string; name: string; email: string }[]>([])
  const [acting, setActing]         = useState(false)
  const [feedback, setFeedback]     = useState<{ id: string; msg: string } | null>(null)

  const loadItems = useCallback(async () => {
    setLoading(true); setExpandedId(null); setProfileQuery(''); setProfileResults([])
    const table = tab === 'wrestlers' ? 'wrestlers' : 'teams'
    const { data } = await supabase.from(table).select('id, name, status, submitted_by').order('name')
    setItems((data ?? []).map((row: any) => ({ id: row.id, name: row.name, status: row.status, submitted_by: row.submitted_by, owner: null })))
    setLoading(false)
  }, [tab])

  useEffect(() => { loadItems() }, [loadItems])
  useEffect(() => { fetch('/api/admin/users').then(r => r.json()).then(d => { if (d.users) setAllUsers(d.users) }).catch(() => {}) }, [])

  function searchProfiles(query: string) {
    setProfileQuery(query)
    if (!query.trim()) { setProfileResults([]); return }
    const q = query.toLowerCase()
    setProfileResults(allUsers.filter(u => u.name.toLowerCase().includes(q) || (u.email ?? '').toLowerCase().includes(q)).slice(0, 8).map(u => ({ id: u.id, display_name: u.name, twitch_handle: null })))
  }

  async function assign(itemId: string, userId: string | null) {
    setActing(true)
    const res = await fetch('/api/admin/assign-owner', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId: itemId, targetType: tab === 'factions' ? 'teams' : 'wrestlers', userId }),
    })
    const data = await res.json()
    const item = items.find((i) => i.id === itemId)
    if (data.error) { setFeedback({ id: itemId, msg: `Error: ${data.error}` }) }
    else { setFeedback({ id: itemId, msg: userId === null ? `Owner removed from ${item?.name}.` : `Owner assigned to ${item?.name}.` }); await loadItems() }
    setActing(false); setExpandedId(null)
    setTimeout(() => setFeedback(null), 3500)
  }

  const filtered = items.filter((i) => i.name.toLowerCase().includes(listSearch.toLowerCase()))
  const STATUS_COLOR: Record<string, string> = { hired: '#00c864', pending: '#f59e0b', retired: 'var(--text-dim)', released: 'var(--accent-red)', rejected: 'var(--accent-red)' }

  return (
    <div>
      <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', marginBottom:'0.35rem' }}>Ownership Assignment</h2>
      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginBottom:'1.5rem', lineHeight:1.8 }}>Assign or transfer a wrestler / faction to any registered user.</p>
      {feedback && <div style={{ padding:'0.65rem 1rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>✓ {feedback.msg}</div>}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', gap:'1rem', flexWrap:'wrap' }}>
        <div className="tab-group">
          <button className={`tab${tab === 'wrestlers' ? ' active' : ''}`} onClick={() => setTab('wrestlers')}>Wrestlers</button>
          <button className={`tab${tab === 'factions' ? ' active' : ''}`} onClick={() => setTab('factions')}>Factions</button>
        </div>
        <input className="form-input" placeholder={`Search ${tab}…`} value={listSearch} onChange={(e) => setListSearch(e.target.value)} style={{ maxWidth:260, fontSize:'0.72rem' }} />
      </div>
      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
      ) : (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 90px 200px 120px', gap:'0.75rem', padding:'0.6rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
            {['Name', 'Status', 'Current Owner', ''].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
          </div>
          {filtered.length === 0 && <p style={{ padding:'1rem', fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No results.</p>}
          {filtered.map((item) => (
            <div key={item.id}>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 90px 200px 120px', gap:'0.75rem', padding:'0.65rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center' }}>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-strong)', letterSpacing:'0.05em' }}>{item.name}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', color: STATUS_COLOR[item.status] ?? 'var(--text-dim)' }}>{item.status.toUpperCase()}</span>
                {(() => { const u = item.submitted_by ? allUsers.find(a => a.id === item.submitted_by) : null; return <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color: u ? 'var(--text-muted)' : 'var(--text-dim)', letterSpacing:'0.05em' }}>{u ? u.name : <span style={{ color:'var(--text-dim)', fontStyle:'italic' }}>Unassigned</span>}</span> })()}
                <button onClick={() => { setExpandedId(expandedId === item.id ? null : item.id); setProfileQuery(''); setProfileResults([]) }} style={{ padding:'0.35rem 0.75rem', background: expandedId === item.id ? 'rgba(128,0,218,0.2)' : 'rgba(128,0,218,0.1)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{expandedId === item.id ? '✕ Cancel' : 'Assign Owner'}</button>
              </div>
              {expandedId === item.id && (
                <div style={{ padding:'1rem 1rem 1rem 2rem', background:'rgba(128,0,218,0.05)', borderBottom:'1px solid var(--border)', borderLeft:'3px solid var(--purple)' }}>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--purple-hot)', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.75rem' }}>ASSIGN OWNER — {item.name.toUpperCase()}</p>
                  <div style={{ display:'flex', gap:'0.75rem', alignItems:'center', marginBottom:'0.65rem' }}>
                    <input className="form-input" placeholder="Search by display name or Twitch handle…" value={profileQuery} onChange={(e) => searchProfiles(e.target.value)} style={{ fontSize:'0.72rem', maxWidth:360 }} autoFocus />
                  </div>
                  {profileResults.length > 0 && (
                    <div style={{ display:'flex', flexDirection:'column', gap:'0.35rem', marginBottom:'0.75rem', maxWidth:400 }}>
                      {profileResults.map((p) => (
                        <button key={p.id} onClick={() => assign(item.id, p.id)} disabled={acting} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0.55rem 0.9rem', background:'var(--surface)', border:'1px solid var(--border)', textAlign:'left', cursor:'var(--cursor-pointer)' }}
                          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--purple)' }}
                          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)' }}
                        >
                          <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-strong)', letterSpacing:'0.05em' }}>{p.display_name ?? 'No display name'}</span>
                          {p.twitch_handle && <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--purple-hot)', letterSpacing:'0.08em' }}>@{p.twitch_handle}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {item.submitted_by && <button onClick={() => assign(item.id, null)} disabled={acting} style={{ padding:'0.4rem 0.85rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Remove Current Owner</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
