'use client'

import { localToday } from '@/lib/today'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

interface RosterRow { id: string; name: string; brand: string | null; gender: string | null; division: string | null; role: string | null; injured: boolean; status: string; saved: boolean; backstory: string | null; bio: string | null }

/* ── Roster Edits ────────────────────────────────────── */

// Finishing moves live in the wrestler's bio JSON (no schema change): one move per line, "Name | description"
function bioObject(bio: string | null): Record<string, unknown> {
  if (!bio) return {}
  try { const o = JSON.parse(bio); return o && typeof o === 'object' && !Array.isArray(o) ? o : { text: bio } } catch { return { text: bio } }
}

export function RosterEdits() {
  const [movesEdit, setMovesEdit] = useState<{ id: string; name: string; text: string } | null>(null)
  const [movesSaving, setMovesSaving] = useState(false)
  const [tab, setTab]               = useState<'active' | 'retired'>('active')
  const [search, setSearch]         = useState('')
  const [filterBrand, setFilterBrand]   = useState('')
  const [filterRole, setFilterRole]     = useState('')
  const [filterGender, setFilterGender] = useState('')
  const [filterInjured, setFilterInjured] = useState<'all' | 'yes' | 'no'>('all')
  const [rows, setRows]             = useState<RosterRow[]>([])
  const [retiredRows, setRetiredRows] = useState<RosterRow[]>([])
  const [loading, setLoading]       = useState(true)
  const [saving, setSaving]         = useState<string | null>(null)
  const [reinstating, setReinstating] = useState<string | null>(null)
  const [backstoryEdit, setBackstoryEdit] = useState<{ id: string; name: string; text: string } | null>(null)
  const [backstorySaving, setBackstorySaving] = useState(false)
  const [addPanel, setAddPanel]     = useState<{ name: string; gender: string; division: string; role: string; brand: string } | null>(null)
  const [addSaving, setAddSaving]   = useState(false)
  const [addError, setAddError]     = useState<string | null>(null)
  const [finesPanel, setFinesPanel] = useState<{ id: string; name: string } | null>(null)
  const [finesList, setFinesList]   = useState<any[]>([])
  const [finesLoading, setFinesLoading] = useState(false)
  const [addingBill, setAddingBill] = useState(false)
  const [newBill, setNewBill]       = useState({ amount: '', reason: '' })
  const [billSaving, setBillSaving] = useState(false)

  useEffect(() => {
    async function load() {
      const [activeRes, retiredRes] = await Promise.all([
        supabase.from('wrestlers').select('id, name, brand, gender, division, role, injured, status, backstory, bio').eq('active', true).not('status', 'in', '(draft,pending,rejected)').order('name'),
        supabase.from('wrestlers').select('id, name, brand, gender, division, role, injured, status, backstory, bio').eq('active', false).not('status', 'in', '(draft,pending,rejected)').order('name'),
      ])
      setRows((activeRes.data ?? []).map((r: any) => ({ ...r, injured: !!r.injured, saved: false, backstory: r.backstory ?? null, bio: r.bio ?? null })))
      setRetiredRows((retiredRes.data ?? []).map((r: any) => ({ ...r, injured: !!r.injured, saved: false, backstory: r.backstory ?? null, bio: r.bio ?? null })))
      setLoading(false)
    }
    load()
  }, [])

  function update(id: string, key: keyof RosterRow, value: any) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, [key]: value, saved: false } : r))
  }

  async function save(id: string) {
    setSaving(id)
    const row = rows.find((r) => r.id === id)
    if (!row) { setSaving(null); return }
    await supabase.from('wrestlers').update({
      name: row.name,
      brand: row.brand,
      gender: row.gender,
      division: row.division,
      role: row.role,
      injured: row.injured,
      status: row.status,
      active: row.status === 'hired',
    }).eq('id', id)
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, saved: true } : r))
    setSaving(null)
  }

  async function retire(id: string) {
    const row = rows.find((r) => r.id === id)
    if (!row) return
    setRows((prev) => prev.filter((r) => r.id !== id))
    setRetiredRows((prev) => [{ ...row, status: 'retired', saved: false }, ...prev])
    await supabase.from('wrestlers').update({ status: 'retired', active: false }).eq('id', id)
  }

  async function reinstate(id: string) {
    const row = retiredRows.find((r) => r.id === id)
    if (!row) return
    setReinstating(id)
    setRetiredRows((prev) => prev.filter((r) => r.id !== id))
    setRows((prev) => [...prev, { ...row, status: 'hired', saved: false }].sort((a, b) => a.name.localeCompare(b.name)))
    await supabase.from('wrestlers').update({ status: 'hired', active: true }).eq('id', id)
    setReinstating(null)
  }

  async function saveBackstory() {
    if (!backstoryEdit) return
    setBackstorySaving(true)
    await supabase.from('wrestlers').update({ backstory: backstoryEdit.text || null }).eq('id', backstoryEdit.id)
    setRows((prev) => prev.map((r) => r.id === backstoryEdit!.id ? { ...r, backstory: backstoryEdit!.text || null } : r))
    setBackstorySaving(false)
    setBackstoryEdit(null)
  }

  async function saveMoves() {
    if (!movesEdit) return
    setMovesSaving(true)
    const all = [...rows, ...retiredRows]
    const current = bioObject(all.find((r) => r.id === movesEdit.id)?.bio ?? null)
    const text = movesEdit.text.trim()
    const next: Record<string, unknown> = { ...current }
    if (text) next.finishers = text; else delete next.finishers
    const bio = Object.keys(next).length ? JSON.stringify(next) : null
    const { error } = await supabase.from('wrestlers').update({ bio }).eq('id', movesEdit.id)
    if (!error) {
      setRows((prev) => prev.map((r) => r.id === movesEdit.id ? { ...r, bio } : r))
      setRetiredRows((prev) => prev.map((r) => r.id === movesEdit.id ? { ...r, bio } : r))
      setMovesEdit(null)
    }
    setMovesSaving(false)
  }

  async function openFines(id: string, name: string) {
    setFinesPanel({ id, name })
    setAddingBill(false)
    setNewBill({ amount: '', reason: '' })
    setFinesLoading(true)
    const { data } = await supabase.from('fines')
      .select('id, amount, reason, issued_date, paid')
      .eq('wrestler_id', id)
      .order('issued_date', { ascending: false })
    setFinesList(data ?? [])
    setFinesLoading(false)
  }

  async function payFine(fineId: string) {
    await supabase.from('fines').update({ paid: true }).eq('id', fineId)
    setFinesList(prev => prev.map((f: any) => f.id === fineId ? { ...f, paid: true } : f))
  }

  async function deleteFineFromPanel(fineId: string) {
    await supabase.from('fines').delete().eq('id', fineId)
    setFinesList(prev => prev.filter((f: any) => f.id !== fineId))
  }

  async function saveBill() {
    if (!finesPanel || !newBill.amount.trim()) return
    setBillSaving(true)
    const { data, error } = await supabase.from('fines').insert({
      wrestler_id: finesPanel.id,
      amount: parseInt(newBill.amount) || 0,
      reason: newBill.reason.trim() || null,
      issued_date: localToday(),
    }).select('id, amount, reason, issued_date, paid').single()
    if (!error && data) setFinesList((prev: any[]) => [data, ...prev])
    setNewBill({ amount: '', reason: '' })
    setAddingBill(false)
    setBillSaving(false)
  }

  async function addWrestler() {
    if (!addPanel || !addPanel.name.trim()) { setAddError('Name is required.'); return }
    setAddSaving(true); setAddError(null)
    const { data, error } = await supabase.from('wrestlers').insert({
      name: addPanel.name.trim(),
      brand: addPanel.brand || 'DAW',
      gender: addPanel.gender || null,
      division: addPanel.division || null,
      role: addPanel.role || null,
      status: 'hired',
      active: true,
    }).select('id, name, brand, gender, division, role, injured, status, backstory').single()
    if (error) { setAddError(error.message); setAddSaving(false); return }
    if (data) setRows((prev) => [...prev, { ...(data as any), injured: false, saved: false, backstory: null }].sort((a, b) => a.name.localeCompare(b.name)))
    setAddPanel(null); setAddSaving(false)
  }

  const filtered = rows.filter((r) => {
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false
    if (filterBrand  && r.brand  !== filterBrand)  return false
    if (filterRole   && r.role   !== filterRole)   return false
    if (filterGender && r.gender !== filterGender) return false
    if (filterInjured === 'yes' && !r.injured) return false
    if (filterInjured === 'no'  &&  r.injured) return false
    return true
  })

  const filteredRetired = retiredRows.filter((r) => !search || r.name.toLowerCase().includes(search.toLowerCase()))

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
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Roster Edits</h2>
          <button
            onClick={() => { setAddPanel({ name:'', gender:'', division:'', role:'', brand:'DAW' }); setAddError(null) }}
            style={{ padding:'0.4rem 0.9rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}>
            + Add Wrestler
          </button>
        </div>
        <input className="form-input" placeholder="Search wrestlers..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth:240, fontSize:'0.72rem' }} />
      </div>

      {/* Tabs */}
      <div className="tab-group" style={{ marginBottom:'1.25rem' }}>
        <button className={`tab${tab === 'active' ? ' active' : ''}`} onClick={() => setTab('active')}>Active ({rows.length})</button>
        <button className={`tab${tab === 'retired' ? ' active' : ''}`} onClick={() => setTab('retired')}>Retired ({retiredRows.length})</button>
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
            <div style={{ display:'flex', alignItems:'center', gap:'0.35rem' }}>
              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>ROLE</span>
              {['Face','Heel'].map(r => <button key={r} style={chipStyle(filterRole === r)} onClick={() => setFilterRole(filterRole === r ? '' : r)}>{r}</button>)}
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:'0.35rem' }}>
              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>GENDER</span>
              {['Male','Female'].map(g => <button key={g} style={chipStyle(filterGender === g)} onClick={() => setFilterGender(filterGender === g ? '' : g)}>{g}</button>)}
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:'0.35rem' }}>
              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>INJURED</span>
              <button style={chipStyle(filterInjured === 'yes', 'var(--accent-red)', 'var(--accent-red)')} onClick={() => setFilterInjured(filterInjured === 'yes' ? 'all' : 'yes')}>Yes</button>
              <button style={chipStyle(filterInjured === 'no')} onClick={() => setFilterInjured(filterInjured === 'no' ? 'all' : 'no')}>No</button>
            </div>
            <span style={{ marginLeft:'auto', fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>{filtered.length} / {rows.length}</span>
          </div>
          <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 100px 120px 120px 90px 100px 60px 60px 80px 70px', gap:'0.5rem', padding:'0.65rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
              {['Name','Brand','Gender','Division','Role','Injured','Status','','','Backstory','Fines'].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
            </div>
            <div style={{ maxHeight:'60vh', overflowY:'auto' }}>
              {filtered.map((row) => (
                <div key={row.id} style={{ display:'grid', gridTemplateColumns:'1fr 110px 100px 120px 120px 90px 100px 60px 60px 80px 70px', gap:'0.5rem', padding:'0.6rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center' }}>
                  <input className="form-input" value={row.name} onChange={(e) => update(row.id, 'name', e.target.value)} style={{ padding:'0.35rem 0.6rem', fontSize:'0.72rem' }} />
                  <select className="form-input form-select" value={row.brand ?? ''} onChange={(e) => update(row.id, 'brand', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['DAW','Free Agent'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.gender ?? ''} onChange={(e) => update(row.id, 'gender', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['Male','Female'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.division ?? ''} onChange={(e) => update(row.id, 'division', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['Mens','Womens','Mixed'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <select className="form-input form-select" value={row.role ?? ''} onChange={(e) => update(row.id, 'role', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['Face','Heel'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <label style={{ display:'flex', alignItems:'center', gap:'0.4rem', cursor:'var(--cursor-pointer)' }}>
                    <input type="checkbox" checked={row.injured} onChange={(e) => update(row.id, 'injured', e.target.checked)} style={{ accentColor:'var(--accent-red)' }} />
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color: row.injured ? 'var(--accent-red)' : 'var(--text-dim)', letterSpacing:'0.08em' }}>{row.injured ? 'Yes' : 'No'}</span>
                  </label>
                  <select className="form-input form-select" value={row.status ?? ''} onChange={(e) => update(row.id, 'status', e.target.value)} style={{ padding:'0.35rem 1.5rem 0.35rem 0.6rem', fontSize:'0.68rem' }}>
                    <option value="">—</option>
                    {['hired','released','retired'].map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <button onClick={() => save(row.id)} disabled={saving === row.id} style={{ padding:'0.35rem 0.75rem', background: row.saved ? 'rgba(0,200,100,0.15)' : 'rgba(128,0,218,0.15)', border:`1px solid ${row.saved ? '#00c864' : 'var(--purple)'}`, color: row.saved ? '#00c864' : 'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{saving === row.id ? '…' : row.saved ? '✓' : 'Save'}</button>
                  <button onClick={() => retire(row.id)} style={{ padding:'0.35rem 0.75rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Retire</button>
                  <button onClick={() => setBackstoryEdit({ id: row.id, name: row.name, text: row.backstory ?? '' })} style={{ padding:'0.35rem 0.5rem', background:'rgba(128,0,218,0.08)', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>{row.backstory ? '✎ Story' : '+ Story'}</button>
                  <button onClick={() => setMovesEdit({ id: row.id, name: row.name, text: (bioObject(row.bio).finishers as string | undefined) ?? (bioObject(row.bio).finisher as string | undefined) ?? '' })} style={{ padding:'0.35rem 0.5rem', background:'rgba(128,0,218,0.08)', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>{(bioObject(row.bio).finishers || bioObject(row.bio).finisher) ? '✎ Moves' : '+ Moves'}</button>
                  <button onClick={() => openFines(row.id, row.name)} style={{ padding:'0.35rem 0.5rem', background:'rgba(255,51,85,0.08)', border:'1px solid rgba(255,51,85,0.35)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>Fines</button>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 110px 100px 80px', gap:'0.5rem', padding:'0.65rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
            {['Name','Brand','Gender','Division','Role',''].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
          </div>
          <div style={{ maxHeight:'60vh', overflowY:'auto' }}>
            {filteredRetired.length === 0 && (
              <p style={{ padding:'2rem 1.25rem', fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No retired wrestlers.</p>
            )}
            {filteredRetired.map((row) => (
              <div key={row.id} style={{ display:'grid', gridTemplateColumns:'1fr 110px 110px 110px 100px 80px', gap:'0.5rem', padding:'0.6rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center', opacity:0.8 }}>
                <span style={{ fontFamily:'var(--font-display)', fontSize:'0.88rem', color:'var(--text-muted)', textTransform:'uppercase' }}>{row.name}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.brand ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.gender ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.division ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-dim)' }}>{row.role ?? '—'}</span>
                <button onClick={() => reinstate(row.id)} disabled={reinstating === row.id} style={{ padding:'0.35rem 0.6rem', background:'rgba(0,200,100,0.1)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{reinstating === row.id ? '…' : 'Reinstate'}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {movesEdit && (
        <div onClick={() => setMovesEdit(null)} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid var(--border)', width:'100%', maxWidth:520, display:'flex', flexDirection:'column' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Finishing Moves — {movesEdit.name}</h3>
              <button onClick={() => setMovesEdit(null)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
            </div>
            <div style={{ padding:'1.25rem' }}>
              <textarea
                value={movesEdit.text}
                onChange={(e) => setMovesEdit((prev) => prev ? { ...prev, text: e.target.value } : null)}
                rows={6}
                placeholder={'One move per line. Optional description after a |\nThe Killswitch | Cradle piledriver\nSuper Kick'}
                style={{ width:'100%', background:'var(--surface-2)', border:'1px solid var(--border)', color:'var(--text-strong)', fontFamily:'var(--font-meta)', fontSize:'0.78rem', lineHeight:1.7, padding:'0.75rem', resize:'vertical', boxSizing:'border-box' }}
              />
              <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem', marginTop:'0.75rem' }}>
                <button onClick={() => setMovesEdit(null)} style={{ padding:'0.5rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                <button onClick={saveMoves} disabled={movesSaving} style={{ padding:'0.5rem 1.25rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{movesSaving ? 'Saving…' : 'Save Moves'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                placeholder="Enter wrestler backstory…"
                style={{ width:'100%', background:'var(--surface-2)', border:'1px solid var(--border)', color:'var(--text-strong)', fontFamily:'var(--font-meta)', fontSize:'0.78rem', lineHeight:1.7, padding:'0.75rem', resize:'vertical', boxSizing:'border-box' }}
              />
              <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem', marginTop:'0.75rem' }}>
                <button onClick={() => setBackstoryEdit(null)} style={{ padding:'0.5rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                <button onClick={saveBackstory} disabled={backstorySaving} style={{ padding:'0.5rem 1.25rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{backstorySaving ? 'Saving…' : 'Save Backstory'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {finesPanel && (
        <div onClick={() => { setFinesPanel(null); setAddingBill(false) }} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid rgba(255,51,85,0.45)', width:'100%', maxWidth:520, display:'flex', flexDirection:'column', maxHeight:'80vh' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--accent-red)', textTransform:'uppercase', margin:0 }}>Fines — {finesPanel.name}</h3>
              <div style={{ display:'flex', gap:'0.5rem', alignItems:'center' }}>
                {!addingBill && (
                  <button onClick={() => setAddingBill(true)} style={{ padding:'0.35rem 0.9rem', background:'rgba(255,51,85,0.12)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>+ Bill</button>
                )}
                <button onClick={() => { setFinesPanel(null); setAddingBill(false) }} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
              </div>
            </div>
            {addingBill && (
              <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', background:'rgba(255,51,85,0.05)', display:'flex', flexDirection:'column', gap:'0.65rem', flexShrink:0 }}>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--accent-red)' }}>NEW FINE</span>
                <div style={{ display:'grid', gridTemplateColumns:'100px 1fr', gap:'0.5rem' }}>
                  <div className="form-field" style={{ marginBottom:0 }}>
                    <label className="form-label">Amount ($)</label>
                    <input className="form-input" type="number" min="0" value={newBill.amount} onChange={(e) => setNewBill(p => ({ ...p, amount: e.target.value }))} placeholder="0" autoFocus style={{ fontSize:'0.72rem' }} />
                  </div>
                  <div className="form-field" style={{ marginBottom:0 }}>
                    <label className="form-label">Reason</label>
                    <input className="form-input" value={newBill.reason} onChange={(e) => setNewBill(p => ({ ...p, reason: e.target.value }))} placeholder="e.g. Attacking referee" style={{ fontSize:'0.72rem' }} onKeyDown={(e) => { if (e.key === 'Enter') saveBill() }} />
                  </div>
                </div>
                <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem' }}>
                  <button onClick={() => { setAddingBill(false); setNewBill({ amount:'', reason:'' }) }} style={{ padding:'0.4rem 0.9rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                  <button onClick={saveBill} disabled={billSaving || !newBill.amount.trim()} style={{ padding:'0.4rem 1rem', background:'rgba(255,51,85,0.15)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', opacity: billSaving ? 0.6 : 1 }}>{billSaving ? 'Saving…' : 'Issue Fine'}</button>
                </div>
              </div>
            )}
            <div style={{ overflowY:'auto', flex:1 }}>
              {finesLoading ? (
                <p style={{ padding:'1.5rem 1.25rem', fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>Loading…</p>
              ) : finesList.length === 0 ? (
                <p style={{ padding:'1.5rem 1.25rem', fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No fines on record.</p>
              ) : (
                <div>
                  {finesList.map((fine: any) => (
                    <div key={fine.id} style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'0.75rem 1.25rem', borderBottom:'1px solid rgba(42,42,51,0.5)', opacity: fine.paid ? 0.45 : 1 }}>
                      <span style={{ fontFamily:'var(--font-display)', fontSize:'1rem', color: fine.paid ? 'var(--text-dim)' : 'var(--accent-red)', fontWeight:700, minWidth:60 }}>${(fine.amount ?? 0).toLocaleString()}</span>
                      <div style={{ flex:1 }}>
                        <p style={{ margin:0, fontFamily:'var(--font-meta)', fontSize:'0.72rem', color: fine.paid ? 'var(--text-dim)' : 'var(--text-strong)', lineHeight:1.4 }}>{fine.reason || '—'}</p>
                        <p style={{ margin:0, fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.08em', marginTop:'0.15rem' }}>{fine.issued_date ?? ''}{fine.paid ? ' · PAID' : ''}</p>
                      </div>
                      {!fine.paid && (
                        <button onClick={() => payFine(fine.id)} style={{ padding:'0.3rem 0.7rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}>Pay Off</button>
                      )}
                      <button onClick={() => deleteFineFromPanel(fine.id)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'0.9rem', lineHeight:1, padding:'0.2rem', flexShrink:0 }}>✕</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {finesList.some((f: any) => !f.paid) && (
              <div style={{ padding:'0.75rem 1.25rem', borderTop:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center', background:'var(--surface-2)', flexShrink:0 }}>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>TOTAL UNPAID</span>
                <span style={{ fontFamily:'var(--font-display)', fontSize:'1.1rem', color:'var(--accent-red)', fontWeight:700 }}>${finesList.filter((f: any) => !f.paid).reduce((s: number, f: any) => s + (f.amount ?? 0), 0).toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {addPanel && (
        <div onClick={() => setAddPanel(null)} style={{ position:'fixed', inset:0, zIndex:9000, background:'rgba(0,0,0,0.88)', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid #00c864', width:'100%', maxWidth:480, display:'flex', flexDirection:'column' }}>
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Add Wrestler</h3>
              <button onClick={() => setAddPanel(null)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
            </div>
            <div style={{ padding:'1.25rem', display:'flex', flexDirection:'column', gap:'0.85rem' }}>
              {addError && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--accent-red)', letterSpacing:'0.08em' }}>{addError}</p>}
              <div className="form-field" style={{ marginBottom:0 }}>
                <label className="form-label">Ring Name *</label>
                <input className="form-input" value={addPanel.name} onChange={(e) => setAddPanel(p => p ? { ...p, name: e.target.value } : p)} placeholder="e.g. John Doe" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') addWrestler() }} />
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0.75rem' }}>
                <div className="form-field" style={{ marginBottom:0 }}>
                  <label className="form-label">Gender</label>
                  <select className="form-input form-select" value={addPanel.gender} onChange={(e) => setAddPanel(p => p ? { ...p, gender: e.target.value } : p)}>
                    <option value="">—</option>
                    {['Male','Female'].map(o => <option key={o}>{o}</option>)}
                  </select>
                </div>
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
                <button onClick={addWrestler} disabled={addSaving || !addPanel.name.trim()} style={{ padding:'0.5rem 1.25rem', background:'rgba(0,200,100,0.15)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', opacity: addSaving ? 0.6 : 1 }}>{addSaving ? 'Adding…' : 'Add to Roster'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
