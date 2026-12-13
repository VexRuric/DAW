'use client'

import { localToday } from '@/lib/today'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

/* ── Fines Management ────────────────────────────────────────── */

interface FineRow { id: string; wrestler_id: string | null; team_id: string | null; match_id: string | null; show_id: string | null; amount: number; reason: string; issued_date: string; paid: boolean; wrestlers: { name: string } | null; teams: { name: string } | null; shows: { name: string; ppv_name: string | null } | null; matches: { match_number: number } | null }

export function FinesSection() {
  const [fines, setFines]           = useState<FineRow[]>([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [showPaid, setShowPaid]     = useState(false)
  const [saving, setSaving]         = useState(false)
  const [wrestlers, setWrestlers]   = useState<{ id: string; name: string }[]>([])
  const [teams, setTeams]           = useState<{ id: string; name: string }[]>([])
  const [form, setForm]             = useState({ entity_key: '', amount: '', reason: '', issued_date: localToday() })
  const [addOpen, setAddOpen]       = useState(false)

  useEffect(() => {
    load()
    supabase.from('wrestlers').select('id, name').eq('brand', 'DAW').order('name').then(r => setWrestlers(r.data ?? []))
    supabase.from('teams').select('id, name').neq('status', 'draft').order('name').then(r => setTeams(r.data ?? []))
  }, [])

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('fines').select('*, wrestlers(name), teams(name), shows(name, ppv_name), matches(match_number)').order('issued_date', { ascending: false }).order('created_at', { ascending: false })
    setFines((data ?? []) as FineRow[]); setLoading(false)
  }

  async function addFine() {
    if (!form.entity_key || !form.amount) return
    setSaving(true)
    const [kind, id] = form.entity_key.split(':')
    await supabase.from('fines').insert({ wrestler_id: kind === 'w' ? id : null, team_id: kind === 't' ? id : null, amount: parseInt(form.amount) || 0, reason: form.reason, issued_date: form.issued_date })
    setForm({ entity_key: '', amount: '', reason: '', issued_date: localToday() })
    setAddOpen(false); setSaving(false); load()
  }

  async function togglePaid(fine: FineRow) {
    await supabase.from('fines').update({ paid: !fine.paid }).eq('id', fine.id)
    setFines(prev => prev.map(f => f.id === fine.id ? { ...f, paid: !f.paid } : f))
  }

  async function deleteFine(id: string) {
    await supabase.from('fines').delete().eq('id', id)
    setFines(prev => prev.filter(f => f.id !== id))
  }

  const displayed = fines.filter(f => {
    const name = f.wrestlers?.name ?? f.teams?.name ?? ''
    if (search && !name.toLowerCase().includes(search.toLowerCase())) return false
    if (!showPaid && f.paid) return false
    return true
  })
  const totalUnpaid = fines.filter(f => !f.paid).reduce((s, f) => s + f.amount, 0)

  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.25rem', flexWrap:'wrap', gap:'0.75rem' }}>
        <div>
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', lineHeight:1 }}>Fines</h2>
          {totalUnpaid > 0 && (
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--accent-red)', letterSpacing:'0.15em', marginTop:'0.25rem' }}>
              ${totalUnpaid.toLocaleString()} OUTSTANDING
            </p>
          )}
        </div>
        <button onClick={() => setAddOpen(o => !o)} style={{ padding:'0.5rem 1rem', background: addOpen ? 'rgba(255,51,85,0.15)' : 'rgba(255,51,85,0.1)', border:'1px solid rgba(255,51,85,0.4)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>
          {addOpen ? '✕ Cancel' : '+ Add Fine'}
        </button>
      </div>

      {addOpen && (
        <div style={{ padding:'1rem', background:'rgba(255,51,85,0.06)', border:'1px solid rgba(255,51,85,0.25)', marginBottom:'1.25rem', display:'flex', gap:'0.75rem', flexWrap:'wrap', alignItems:'flex-end' }}>
          <div style={{ display:'flex', flexDirection:'column', gap:'0.25rem', flex:'1 1 160px' }}>
            <label style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>PERSON</label>
            <select className="form-input form-select" value={form.entity_key} onChange={e => setForm(p => ({ ...p, entity_key: e.target.value }))} style={{ fontSize:'0.68rem', padding:'0.35rem 2rem 0.35rem 0.6rem' }}>
              <option value="">— Select —</option>
              <optgroup label="Wrestlers">
                {wrestlers.map(w => <option key={w.id} value={`w:${w.id}`}>{w.name}</option>)}
              </optgroup>
              <optgroup label="Factions">
                {teams.map(t => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}
              </optgroup>
            </select>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'0.25rem', flex:'0 0 90px' }}>
            <label style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>AMOUNT ($)</label>
            <input className="form-input" type="number" min="0" placeholder="500" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} style={{ fontSize:'0.68rem' }} />
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'0.25rem', flex:'2 1 200px' }}>
            <label style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>REASON</label>
            <input className="form-input" placeholder="Conduct unbecoming…" value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} style={{ fontSize:'0.68rem' }} />
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'0.25rem', flex:'0 0 130px' }}>
            <label style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>DATE</label>
            <input className="form-input" type="date" value={form.issued_date} onChange={e => setForm(p => ({ ...p, issued_date: e.target.value }))} style={{ fontSize:'0.68rem' }} />
          </div>
          <button onClick={addFine} disabled={saving || !form.entity_key || !form.amount} style={{ padding:'0.45rem 1rem', background:'rgba(255,51,85,0.15)', border:'1px solid rgba(255,51,85,0.5)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, cursor:'var(--cursor-pointer)', flexShrink:0 }}>
            {saving ? 'Saving…' : 'Issue Fine'}
          </button>
        </div>
      )}

      <div style={{ display:'flex', gap:'0.75rem', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap' }}>
        <input className="form-input" placeholder="Search by name…" value={search} onChange={e => setSearch(e.target.value)} style={{ fontSize:'0.7rem', flex:1, minWidth:160, maxWidth:280 }} />
        <label style={{ display:'flex', alignItems:'center', gap:'0.35rem', cursor:'var(--cursor-pointer)' }}>
          <input type="checkbox" checked={showPaid} onChange={e => setShowPaid(e.target.checked)} style={{ accentColor:'var(--purple-hot)' }} />
          <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.1em' }}>Show Paid</span>
        </label>
      </div>

      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
      ) : displayed.length === 0 ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No fines found.</p>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:'0.4rem' }}>
          {displayed.map(f => {
            const holderName = f.wrestlers?.name ?? f.teams?.name ?? '?'
            const showName   = f.shows?.ppv_name ?? f.shows?.name ?? null
            return (
              <div key={f.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:'0.75rem', alignItems:'center', padding:'0.7rem 1rem', background:'var(--surface)', border:`1px solid ${f.paid ? 'var(--border)' : 'rgba(255,51,85,0.2)'}`, opacity: f.paid ? 0.55 : 1 }}>
                <div style={{ minWidth:0 }}>
                  <div style={{ display:'flex', alignItems:'baseline', gap:'0.6rem', flexWrap:'wrap' }}>
                    <span style={{ fontFamily:'var(--font-display)', fontSize:'1rem', color: f.paid ? 'var(--text-dim)' : 'var(--accent-red)', textTransform:'uppercase', lineHeight:1 }}>${f.amount.toLocaleString()}</span>
                    <span style={{ fontFamily:'var(--font-display)', fontSize:'0.85rem', color:'var(--text-strong)', textTransform:'uppercase' }}>{holderName}</span>
                    {f.paid && <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.5rem', color:'#00c864', letterSpacing:'0.12em', fontWeight:700, border:'1px solid #00c864', padding:'1px 5px' }}>PAID</span>}
                  </div>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.08em', marginTop:'0.15rem' }}>
                    {f.reason || '—'} · {new Date(f.issued_date + 'T00:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' })}
                    {showName ? ` · ${showName}` : ''}
                    {f.matches?.match_number ? ` · Match #${f.matches.match_number}` : ''}
                  </p>
                </div>
                <div style={{ display:'flex', gap:'0.4rem', flexShrink:0 }}>
                  <button onClick={() => togglePaid(f)} style={{ padding:'0.25rem 0.6rem', background: f.paid ? 'rgba(0,200,100,0.1)' : 'transparent', border:`1px solid ${f.paid ? '#00c864' : 'var(--border)'}`, color: f.paid ? '#00c864' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.55rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>
                    {f.paid ? 'Paid ✓' : 'Mark Paid'}
                  </button>
                  <button onClick={() => deleteFine(f.id)} style={{ padding:'0.25rem 0.5rem', background:'transparent', border:'1px solid var(--border)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', cursor:'var(--cursor-pointer)' }}>✕</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
