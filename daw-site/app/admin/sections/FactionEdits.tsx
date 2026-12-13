'use client'

import { localToday } from '@/lib/today'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

interface FactionRow { id: string; name: string; brand: string | null; division: string | null; role: string | null; status: string; saved: boolean; backstory: string | null }

/* ── Faction Edits ────────────────────────────────────── */

export function FactionEdits() {
  const [tab, setTab]                 = useState<'active' | 'dissolved'>('active')
  const [search, setSearch]           = useState('')
  const [filterBrand, setFilterBrand] = useState('')
  const [rows, setRows]               = useState<FactionRow[]>([])
  const [dissolvedRows, setDissolvedRows] = useState<FactionRow[]>([])
  const [loading, setLoading]         = useState(true)
  const [saving, setSaving]           = useState<string | null>(null)
  const [reinstating, setReinstating] = useState<string | null>(null)
  const [backstoryEdit, setBackstoryEdit] = useState<{ id: string; name: string; text: string } | null>(null)
  const [backstorySaving, setBackstorySaving] = useState(false)
  const [membersPopup, setMembersPopup] = useState<{ teamId: string; teamName: string } | null>(null)
  const [membersList, setMembersList] = useState<{ wrestlerId: string; membershipId: string; name: string }[]>([])
  const [availWrestlers, setAvailWrestlers] = useState<{ id: string; name: string }[]>([])
  const [memberSearch, setMemberSearch] = useState('')
  const [memberOp, setMemberOp] = useState(false)
  const [addPanel, setAddPanel]       = useState<{ name: string; division: string; role: string; brand: string } | null>(null)
  const [addSaving, setAddSaving]     = useState(false)
  const [addError, setAddError]       = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const [activeRes, dissolvedRes] = await Promise.all([
        supabase.from('teams').select('id, name, brand, division, role, status, backstory').eq('active', true).not('status', 'in', '(draft,pending,rejected)').order('name'),
        supabase.from('teams').select('id, name, brand, division, role, status, backstory').eq('active', false).not('status', 'in', '(draft,pending,rejected)').order('name'),
      ])
      setRows((activeRes.data ?? []).map((r: any) => ({ ...r, saved: false, role: r.role ?? null, backstory: r.backstory ?? null })))
      setDissolvedRows((dissolvedRes.data ?? []).map((r: any) => ({ ...r, saved: false, role: r.role ?? null, backstory: r.backstory ?? null })))
      setLoading(false)
    }
    load()
  }, [])

  function update(id: string, key: keyof FactionRow, value: any) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, [key]: value, saved: false } : r))
  }

  async function save(id: string) {
    setSaving(id)
    const row = rows.find((r) => r.id === id)
    if (!row) { setSaving(null); return }
    await supabase.from('teams').update({
      name: row.name,
      brand: row.brand,
      division: row.division,
      role: row.role,
      status: row.status,
      active: row.status === 'hired',
    }).eq('id', id)
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, saved: true } : r))
    setSaving(null)
  }

  async function dissolve(id: string) {
    const row = rows.find((r) => r.id === id)
    if (!row) return
    setRows((prev) => prev.filter((r) => r.id !== id))
    setDissolvedRows((prev) => [{ ...row, status: 'disbanded', saved: false }, ...prev])
    await supabase.from('teams').update({ status: 'disbanded', active: false }).eq('id', id)
  }

  async function reinstateFaction(id: string) {
    const row = dissolvedRows.find((r) => r.id === id)
    if (!row) return
    setReinstating(id)
    setDissolvedRows((prev) => prev.filter((r) => r.id !== id))
    setRows((prev) => [...prev, { ...row, status: 'hired', saved: false }].sort((a, b) => a.name.localeCompare(b.name)))
    await supabase.from('teams').update({ status: 'hired', active: true }).eq('id', id)
    setReinstating(null)
  }

  async function saveFactionBackstory() {
    if (!backstoryEdit) return
    setBackstorySaving(true)
    await supabase.from('teams').update({ backstory: backstoryEdit.text || null }).eq('id', backstoryEdit.id)
    setRows((prev) => prev.map((r) => r.id === backstoryEdit!.id ? { ...r, backstory: backstoryEdit!.text || null } : r))
    setBackstorySaving(false)
    setBackstoryEdit(null)
  }

  async function addFaction() {
    if (!addPanel || !addPanel.name.trim()) { setAddError('Faction name is required.'); return }
    setAddSaving(true); setAddError(null)
    const { data, error } = await supabase.from('teams').insert({
      name: addPanel.name.trim(),
      brand: addPanel.brand || 'DAW',
      division: addPanel.division || null,
      role: addPanel.role || null,
      status: 'hired',
      active: true,
    }).select('id, name, brand, division, role, status, backstory').single()
    if (error) { setAddError(error.message); setAddSaving(false); return }
    if (data) setRows((prev) => [...prev, { ...(data as any), saved: false, backstory: null }].sort((a, b) => a.name.localeCompare(b.name)))
    setAddPanel(null); setAddSaving(false)
  }

  async function openMembers(row: FactionRow) {
    setMembersPopup({ teamId: row.id, teamName: row.name })
    setMemberSearch('')
    const [membRes, wRes] = await Promise.all([
      supabase.from('team_memberships').select('id, wrestler_id, wrestlers(id, name)').eq('team_id', row.id).is('end_date', null),
      supabase.from('wrestlers').select('id, name').eq('active', true).order('name'),
    ])
    setMembersList((membRes.data ?? []).map((m: any) => ({ wrestlerId: m.wrestlers?.id ?? m.wrestler_id, membershipId: m.id, name: m.wrestlers?.name ?? '?' })))
    setAvailWrestlers((wRes.data ?? []) as { id: string; name: string }[])
  }

  async function addMember(wrestlerId: string, wrestlerName: string) {
    if (!membersPopup || memberOp) return
    setMemberOp(true)
    const today = localToday()
    const { data } = await supabase.from('team_memberships').insert({ team_id: membersPopup.teamId, wrestler_id: wrestlerId, start_date: today }).select('id').single()
    if (data) setMembersList((prev) => [...prev, { wrestlerId, membershipId: data.id, name: wrestlerName }])
    setMemberOp(false)
  }

  async function removeMember(membershipId: string) {
    if (!membersPopup || memberOp) return
    setMemberOp(true)
    const today = localToday()
    await supabase.from('team_memberships').update({ end_date: today }).eq('id', membershipId)
    setMembersList((prev) => prev.filter((m) => m.membershipId !== membershipId))
    setMemberOp(false)
  }

  const filtered = rows.filter((r) => {
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    if (filterBrand && r.brand !== filterBrand) return false
    return true
  })

  const filteredDissolved = dissolvedRows.filter((r) => !search || r.name.toLowerCase().includes(search.toLowerCase()))

  const chipStyle = (active: boolean, color = 'var(--purple-hot)', borderC = 'var(--purple)'): React.CSSProperties => ({
    padding: '0.2rem 0.55rem', fontFamily: 'var(--font-meta)', fontSize: '0.58rem', fontWeight: 700,
    letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', border: `1px solid ${active ? borderC : 'var(--border)'}`,
    background: active ? `rgba(128,0,218,0.15)` : 'transparent',
    color: active ? color : 'var(--text-dim)',
  })

  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap', gap:'1rem' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Faction Edits</h2>
          <button
            onClick={() => { setAddPanel({ name:'', division:'', role:'', brand:'DAW' }); setAddError(null) }}
            style={{ padding:'0.4rem 0.9rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}>
            + Add Faction
          </button>
        </div>
        <input className="form-input" placeholder="Search factions..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth:240, fontSize:'0.72rem' }} />
      </div>

      {/* Tabs */}
      <div className="tab-group" style={{ marginBottom:'1.25rem' }}>
        <button className={`tab${tab === 'active' ? ' active' : ''}`} onClick={() => setTab('active')}>Active ({rows.length})</button>
        <button className={`tab${tab === 'dissolved' ? ' active' : ''}`} onClick={() => setTab('dissolved')}>Dissolved ({dissolvedRows.length})</button>
      </div>

      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
      ) : tab === 'active' ? (
        <>
          {/* Filter bar */}
          <div style={{ display:'flex', gap:'1.5rem', alignItems:'center', flexWrap:'wrap', marginBottom:'1.25rem', padding:'0.75rem 1rem', background:'var(--surface)', border:'1px solid var(--border)' }}>
            <div style={{ display:'flex', alignItems:'center', gap:'0.35rem' }}>
              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>BRAND</span>
              {['DAW','Free Agent'].map(b => <button key={b} style={chipStyle(filterBrand === b)} onClick={() => setFilterBrand(filterBrand === b ? '' : b)}>{b}</button>)}
            </div>
            <span style={{ marginLeft:'auto', fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>{filtered.length} / {rows.length}</span>
          </div>
          <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 95px 110px 60px 80px 80px 80px', gap:'0.5rem', padding:'0.65rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
              {['Faction','Brand','Division','Role','Status','','','',''].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
            </div>
            <div style={{ maxHeight:'60vh', overflowY:'auto' }}>
              {filtered.map((row) => (
                <div key={row.id} style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 95px 110px 60px 80px 80px 80px', gap:'0.5rem', padding:'0.6rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center' }}>
                  <input className="form-input" value={row.name} onChange={(e) => update(row.id, 'name', e.target.value)} style={{ padding:'0.35rem 0.6rem', fontSize:'0.72rem' }} />
                  <select className="form-input form-select" value={row.brand ?? ''} onChange={(e) => update(row.id, 'brand', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['DAW','Free Agent'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.division ?? ''} onChange={(e) => update(row.id, 'division', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['Mens','Womens','Mixed'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.role ?? ''} onChange={(e) => update(row.id, 'role', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['Face','Heel'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.status ?? ''} onChange={(e) => update(row.id, 'status', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['hired','released','disbanded'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <button onClick={() => save(row.id)} disabled={saving === row.id} style={{ padding:'0.35rem 0.5rem', background: row.saved ? 'rgba(0,200,100,0.15)' : 'rgba(128,0,218,0.15)', border:`1px solid ${row.saved ? '#00c864' : 'var(--purple)'}`, color: row.saved ? '#00c864' : 'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{saving === row.id ? '…' : row.saved ? '✓' : 'Save'}</button>
                  <button onClick={() => dissolve(row.id)} style={{ padding:'0.35rem 0.5rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Dissolve</button>
                  <button onClick={() => openMembers(row)} style={{ padding:'0.35rem 0.5rem', background:'rgba(0,200,100,0.08)', border:'1px solid rgba(0,200,100,0.4)', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>Members</button>
                  <button onClick={() => setBackstoryEdit({ id: row.id, name: row.name, text: row.backstory ?? '' })} style={{ padding:'0.35rem 0.5rem', background:'rgba(128,0,218,0.08)', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>{row.backstory ? '✎ Story' : '+ Story'}</button>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 95px 80px', gap:'0.5rem', padding:'0.65rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
            {['Faction','Brand','Division','Role',''].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
          </div>
          <div style={{ maxHeight:'60vh', overflowY:'auto' }}>
            {filteredDissolved.length === 0 && (
              <p style={{ padding:'2rem 1.25rem', fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No dissolved factions.</p>
            )}
            {filteredDissolved.map((row) => (
              <div key={row.id} style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 95px 80px', gap:'0.5rem', padding:'0.6rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center', opacity:0.8 }}>
                <span style={{ fontFamily:'var(--font-display)', fontSize:'0.88rem', color:'var(--text-muted)', textTransform:'uppercase' }}>{row.name}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.brand ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.division ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.role ?? '—'}</span>
                <button onClick={() => reinstateFaction(row.id)} disabled={reinstating === row.id} style={{ padding:'0.35rem 0.6rem', background:'rgba(0,200,100,0.1)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{reinstating === row.id ? '…' : 'Reinstate'}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Members popup */}
      {membersPopup && (
        <div onClick={() => setMembersPopup(null)} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid var(--border)', width:'100%', maxWidth:480, maxHeight:'80vh', display:'flex', flexDirection:'column', overflow:'hidden' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Members — {membersPopup.teamName}</h3>
              <button onClick={() => setMembersPopup(null)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
            </div>
            <div style={{ overflowY:'auto', flex:1, padding:'1rem 1.25rem' }}>
              <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'#00c864', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.5rem' }}>CURRENT MEMBERS</p>
              {membersList.length === 0 ? (
                <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.7rem', color:'var(--text-dim)', marginBottom:'1rem' }}>No members.</p>
              ) : (
                <div style={{ marginBottom:'1.25rem', border:'1px solid var(--border)' }}>
                  {membersList.map((m) => (
                    <div key={m.membershipId} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0.45rem 0.75rem', borderBottom:'1px solid rgba(42,42,51,0.5)' }}>
                      <span style={{ fontFamily:'var(--font-display)', fontSize:'0.85rem', color:'var(--text-strong)', textTransform:'uppercase' }}>{m.name}</span>
                      <button onClick={() => removeMember(m.membershipId)} disabled={memberOp} style={{ padding:'0.25rem 0.6rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, cursor:'var(--cursor-pointer)' }}>Remove</button>
                    </div>
                  ))}
                </div>
              )}

              <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--purple-hot)', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.5rem' }}>ADD MEMBER</p>
              <input className="form-input" placeholder="Search roster…" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} style={{ fontSize:'0.72rem', marginBottom:'0.5rem', width:'100%', boxSizing:'border-box' }} />
              <div style={{ maxHeight:220, overflowY:'auto', border:'1px solid var(--border)' }}>
                {availWrestlers
                  .filter((w) => !membersList.some((m) => m.wrestlerId === w.id) && w.name.toLowerCase().includes(memberSearch.toLowerCase()))
                  .map((w) => (
                    <div key={w.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0.4rem 0.75rem', borderBottom:'1px solid rgba(42,42,51,0.3)' }}>
                      <span style={{ fontFamily:'var(--font-display)', fontSize:'0.8rem', color:'var(--text-muted)', textTransform:'uppercase' }}>{w.name}</span>
                      <button onClick={() => addMember(w.id, w.name)} disabled={memberOp} style={{ padding:'0.25rem 0.6rem', background:'rgba(128,0,218,0.1)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, cursor:'var(--cursor-pointer)' }}>Add</button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Backstory popup */}
      {backstoryEdit && (
        <div onClick={() => setBackstoryEdit(null)} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid var(--border)', width:'100%', maxWidth:520, display:'flex', flexDirection:'column' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Backstory — {backstoryEdit.name}</h3>
              <button onClick={() => setBackstoryEdit(null)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
            </div>
            <div style={{ padding:'1.25rem' }}>
              <textarea
                value={backstoryEdit.text}
                onChange={(e) => setBackstoryEdit((prev) => prev ? { ...prev, text: e.target.value } : null)}
                rows={8}
                placeholder="Enter faction backstory…"
                style={{ width:'100%', background:'var(--surface-2)', border:'1px solid var(--border)', color:'var(--text-strong)', fontFamily:'var(--font-meta)', fontSize:'0.78rem', lineHeight:1.7, padding:'0.75rem', resize:'vertical', boxSizing:'border-box' }}
              />
              <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem', marginTop:'0.75rem' }}>
                <button onClick={() => setBackstoryEdit(null)} style={{ padding:'0.5rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                <button onClick={saveFactionBackstory} disabled={backstorySaving} style={{ padding:'0.5rem 1.25rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{backstorySaving ? 'Saving…' : 'Save Backstory'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {addPanel && (
        <div onClick={() => setAddPanel(null)} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid #00c864', width:'100%', maxWidth:420, display:'flex', flexDirection:'column' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Add Faction</h3>
              <button onClick={() => setAddPanel(null)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
            </div>
            <div style={{ padding:'1.25rem', display:'flex', flexDirection:'column', gap:'0.85rem' }}>
              {addError && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--accent-red)', letterSpacing:'0.08em' }}>{addError}</p>}
              <div className="form-field" style={{ marginBottom:0 }}>
                <label className="form-label">Faction Name *</label>
                <input className="form-input" value={addPanel.name} onChange={(e) => setAddPanel(p => p ? { ...p, name: e.target.value } : p)} placeholder="e.g. The Elite" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') addFaction() }} />
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0.75rem' }}>
                <div className="form-field" style={{ marginBottom:0 }}>
                  <label className="form-label">Brand</label>
                  <select className="form-input form-select" value={addPanel.brand} onChange={(e) => setAddPanel(p => p ? { ...p, brand: e.target.value } : p)}>
                    <option value="">—</option>
                    {['DAW','Free Agent'].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div className="form-field" style={{ marginBottom:0 }}>
                  <label className="form-label">Division</label>
                  <select className="form-input form-select" value={addPanel.division} onChange={(e) => setAddPanel(p => p ? { ...p, division: e.target.value } : p)}>
                    <option value="">—</option>
                    {['Mens','Womens','Mixed'].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div className="form-field" style={{ marginBottom:0 }}>
                  <label className="form-label">Role</label>
                  <select className="form-input form-select" value={addPanel.role} onChange={(e) => setAddPanel(p => p ? { ...p, role: e.target.value } : p)}>
                    <option value="">—</option>
                    {['Face','Heel'].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem', marginTop:'0.25rem' }}>
                <button onClick={() => setAddPanel(null)} style={{ padding:'0.5rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                <button onClick={addFaction} disabled={addSaving || !addPanel.name.trim()} style={{ padding:'0.5rem 1.25rem', background:'rgba(0,200,100,0.15)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', opacity: addSaving ? 0.6 : 1 }}>{addSaving ? 'Adding…' : 'Add Faction'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
