'use client'

import { localToday } from '@/lib/today'
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { syncTitleReign } from '../sync-title-reign'

interface TitleRow { id: string; name: string; category: string; display_order: number }
interface ChampRow { title_id: string; title_name: string; holder_name: string; holder_wrestler_id: string | null; holder_team_id: string | null; won_date: string; days_held: number }

/* ── Champions Management ───────────────────────────── */

// An update blocked by the database's access rules returns no error, only no rows, so both are checked.
async function saved(change: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, action: string) {
  const { data, error } = await change
  if (!error && data?.length) return true
  alert(`${action} did not save: ${error?.message ?? 'the database changed nothing. Your account may not have permission.'}`)
  return false
}

export function ChampionsSection() {
  const [titles, setTitles]       = useState<TitleRow[]>([])
  const [champs, setChamps]       = useState<ChampRow[]>([])
  const [wrestlers, setWrestlers] = useState<{ id: string; name: string }[]>([])
  const [teams, setTeams]         = useState<{ id: string; name: string }[]>([])
  const [loading, setLoading]     = useState(true)
  const [editId, setEditId]       = useState<string | null>(null)
  const [holderType, setHolderType] = useState<'wrestler' | 'team'>('wrestler')
  const [rebuilding, setRebuilding] = useState(false)
  const [rebuildResult, setRebuildResult] = useState<string | null>(null)
  const [rebuildError, setRebuildError]   = useState<string | null>(null)
  const [holderId, setHolderId]   = useState('')
  const [holderId2, setHolderId2] = useState('')
  const [wonDate, setWonDate]     = useState(localToday())
  const [saving, setSaving]       = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [renamingId, setRenamingId]   = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const [teamMembers, setTeamMembers]               = useState<{ id: string; name: string }[]>([])
  const [selectedMemberIds, setSelectedMemberIds]   = useState<string[]>([])
  const [loadingTeamMembers, setLoadingTeamMembers] = useState(false)
  const [addTitlePanel, setAddTitlePanel]   = useState<{ name: string; category: string } | null>(null)
  const [addTitleSaving, setAddTitleSaving] = useState(false)
  const [addTitleError, setAddTitleError]   = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [tRes, cRes, wRes, tmRes] = await Promise.all([
      supabase.from('titles').select('id, name, category, display_order').eq('active', true).order('display_order'),
      supabase.from('current_champions').select('*'),
      supabase.from('wrestlers').select('id, name').eq('active', true).order('name'),
      supabase.from('teams').select('id, name').eq('active', true).order('name'),
    ])
    setTitles(tRes.data ?? [])
    setChamps(cRes.data ?? [])
    setWrestlers(wRes.data ?? [])
    setTeams(tmRes.data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { loadAll() }, [loadAll])

  useEffect(() => {
    if (holderType !== 'team' || !holderId) { setTeamMembers([]); setSelectedMemberIds([]); return }
    setLoadingTeamMembers(true)
    supabase
      .from('team_memberships')
      .select('wrestlers(id, name)')
      .eq('team_id', holderId)
      .is('end_date', null)
      .then(({ data }) => {
        const members = ((data ?? []) as unknown as { wrestlers: { id: string; name: string } | null }[]).map((m) => m.wrestlers).filter(Boolean) as { id: string; name: string }[]
        setTeamMembers(members)
        setSelectedMemberIds([])
        setLoadingTeamMembers(false)
      })
  }, [holderId, holderType])

  function getChamp(titleId: string) { return champs.find((c) => c.title_id === titleId) ?? null }

  function openEdit(titleId: string) {
    const title = titles.find((t) => t.id === titleId)
    setEditId(titleId)
    setHolderType(title?.category === 'Tag' ? 'team' : 'wrestler')
    setHolderId('')
    setHolderId2('')
    setTeamMembers([])
    setSelectedMemberIds([])
    setWonDate(localToday())
    setSaveError(null)
  }

  async function save() {
    if (!editId || !holderId) return
    setSaving(true); setSaveError(null)
    const { data: current } = await supabase.from('title_reigns').select('id').eq('title_id', editId).is('lost_date', null)
    const { data: prev } = await supabase.from('title_reigns').select('reign_number').eq('title_id', editId).order('reign_number', { ascending: false }).limit(1)
    const nextNum = ((prev?.[0]?.reign_number ?? 0) as number) + 1

    let insertPayload: Record<string, unknown>
    if (holderType === 'wrestler') {
      insertPayload = {
        title_id: editId,
        holder_wrestler_id: holderId,
        holder_wrestler_id_2: holderId2 || null,
        won_date: wonDate,
        reign_number: nextNum,
      }
    } else {
      // Team-type: optionally record specific winning members
      const [m1, m2] = selectedMemberIds
      insertPayload = {
        title_id: editId,
        holder_team_id: holderId,
        holder_wrestler_id: m1 ?? null,
        holder_wrestler_id_2: m2 ?? null,
        won_date: wonDate,
        reign_number: nextNum,
      }
    }

    // Insert first, then close the previous reign — a failed insert leaves the old champion in place
    const { error } = await supabase.from('title_reigns').insert(insertPayload)
    if (error) {
      const message = error.code === '23514'
        ? 'Database does not yet allow a team + members reign — run sql/migration_team_title_members.sql, or save without selecting members.'
        : error.message
      setSaveError(message); alert(`Champion not set: ${message}`)
      setSaving(false); return
    }
    const oldIds = (current ?? []).map((r: { id: string }) => r.id)
    if (oldIds.length > 0) await saved(supabase.from('title_reigns').update({ lost_date: wonDate }).in('id', oldIds).select('id'), 'Ending the previous reign')
    await loadAll()
    setEditId(null); setHolderId2(''); setSelectedMemberIds([]); setSaving(false)
  }

  async function vacate(titleId: string) {
    await saved(supabase.from('title_reigns').update({ lost_date: localToday() }).eq('title_id', titleId).is('lost_date', null).select('id'), 'Vacating the title')
    await loadAll()
  }

  async function retire(titleId: string, titleName: string) {
    if (!confirm(`Retire "${titleName}"? This will close the current reign and mark the title inactive. It will no longer appear on the site but its history is preserved.`)) return
    const today = localToday()
    // a vacant title has no reign to close
    if (getChamp(titleId) && !await saved(supabase.from('title_reigns').update({ lost_date: today }).eq('title_id', titleId).is('lost_date', null).select('id'), 'Retiring the title')) return
    await saved(supabase.from('titles').update({ active: false }).eq('id', titleId).select('id'), 'Retiring the title')
    await loadAll()
  }

  async function startRename(titleId: string, currentName: string) {
    setRenamingId(titleId); setRenameValue(currentName)
  }

  async function saveRename(titleId: string) {
    const trimmed = renameValue.trim()
    if (!trimmed) return
    setRenameSaving(true)
    await saved(supabase.from('titles').update({ name: trimmed }).eq('id', titleId).select('id'), 'Renaming the title')
    setRenamingId(null)
    setRenameSaving(false)
    await loadAll()
  }

  async function rebuildFromMatches() {
    if (!confirm('This will DELETE all existing title reigns and regenerate them from match results. Continue?')) return
    setRebuilding(true); setRebuildResult(null); setRebuildError(null)
    const res = await fetch('/api/admin/rebuild-reigns', { method: 'POST' })
    const data = await res.json()
    if (data.error) { setRebuildError(data.error) }
    else { setRebuildResult(data.message); await loadAll() }
    setRebuilding(false)
  }

  // Non-destructive repair: apply title matches that happened after a title's latest reign
  // (e.g. the match was flagged as a title match after its result was saved). Oldest first.
  async function syncMissedChanges() {
    setRebuilding(true); setRebuildResult(null); setRebuildError(null)
    try {
      const [{ data: ms, error: mErr }, { data: rs, error: rErr }] = await Promise.all([
        supabase.from('matches').select('id, match_number, title_id, shows!inner(show_date, status)').eq('is_title_match', true).not('title_id', 'is', null).eq('shows.status', 'completed'),
        supabase.from('title_reigns').select('title_id, won_date'),
      ])
      if (mErr) throw mErr
      if (rErr) throw rErr
      const latest = new Map<string, string>()
      for (const r of rs ?? []) if (r.won_date > (latest.get(r.title_id) ?? '')) latest.set(r.title_id, r.won_date)
      const missed = ((ms ?? []) as any[])
        .map(m => ({ id: m.id as string, n: m.match_number as number, titleId: m.title_id as string, date: (Array.isArray(m.shows) ? m.shows[0] : m.shows).show_date as string }))
        .filter(m => m.date > (latest.get(m.titleId) ?? ''))
        .sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n)
      for (const m of missed) await syncTitleReign(m.id, m.date)
      setRebuildResult(missed.length ? `Checked ${missed.length} title match${missed.length !== 1 ? 'es' : ''} — champions updated.` : 'Nothing to sync — all title matches are already applied.')
      await loadAll()
    } catch (e: any) {
      setRebuildError(e?.message ?? 'Sync failed')
    }
    setRebuilding(false)
  }

  async function addTitle() {
    if (!addTitlePanel || !addTitlePanel.name.trim()) return
    setAddTitleSaving(true); setAddTitleError(null)
    const { data: existing } = await supabase.from('titles').select('display_order').order('display_order', { ascending: false }).limit(1)
    const nextOrder = ((existing?.[0]?.display_order ?? 0) as number) + 1
    const { error } = await supabase.from('titles').insert({
      name: addTitlePanel.name.trim(),
      category: addTitlePanel.category,
      display_order: nextOrder,
      active: true,
    })
    if (error) { setAddTitleError(error.message); setAddTitleSaving(false); return }
    setAddTitlePanel(null)
    setAddTitleSaving(false)
    await loadAll()
  }

  if (loading) return <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>

  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'0.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Champion Management</h2>
          <button
            onClick={() => { setAddTitlePanel({ name:'', category:'Singles' }); setAddTitleError(null) }}
            style={{ padding:'0.4rem 0.9rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}
          >
            + Add Title
          </button>
        </div>
        <div style={{ display:'flex', gap:'0.6rem', flexShrink:0, flexWrap:'wrap' }}>
        <button
          onClick={syncMissedChanges}
          disabled={rebuilding}
          style={{ padding:'0.55rem 1.1rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', opacity: rebuilding ? 0.5 : 1 }}
        >
          {rebuilding ? 'Working…' : '↻ Sync Missed Changes'}
        </button>
        <button
          onClick={rebuildFromMatches}
          disabled={rebuilding}
          style={{ padding:'0.55rem 1.1rem', background:'rgba(255,201,51,0.1)', border:'1px solid var(--gold)', color:'var(--gold)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', flexShrink:0, opacity: rebuilding ? 0.5 : 1 }}
        >
          {rebuilding ? 'Rebuilding…' : '⟳ Rebuild from Matches'}
        </button>
        </div>
      </div>

      {/* Add Title Modal */}
      {addTitlePanel && (
        <div style={{ marginBottom:'1.5rem', padding:'1.25rem', background:'var(--surface)', border:'1px solid #00c864', display:'flex', flexDirection:'column', gap:'0.85rem' }}>
          <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'#00c864', letterSpacing:'0.2em', fontWeight:700, textTransform:'uppercase', margin:0 }}>New Title</p>
          {addTitleError && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--accent-red)', letterSpacing:'0.08em', margin:0 }}>{addTitleError}</p>}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 160px auto', gap:'0.75rem', alignItems:'end' }}>
            <div className="form-field" style={{ marginBottom:0 }}>
              <label className="form-label">Title Name</label>
              <input className="form-input" placeholder="e.g. DAW World Championship" value={addTitlePanel.name} onChange={(e) => setAddTitlePanel(p => p ? { ...p, name: e.target.value } : p)} onKeyDown={(e) => { if (e.key === 'Enter') addTitle(); if (e.key === 'Escape') setAddTitlePanel(null) }} autoFocus />
            </div>
            <div className="form-field" style={{ marginBottom:0 }}>
              <label className="form-label">Category</label>
              <select className="form-input form-select" value={addTitlePanel.category} onChange={(e) => setAddTitlePanel(p => p ? { ...p, category: e.target.value } : p)}>
                <option value="Singles">Singles</option>
                <option value="Tag">Tag</option>
                <option value="MitB">MitB</option>
              </select>
            </div>
            <div style={{ display:'flex', gap:'0.5rem' }}>
              <button onClick={addTitle} disabled={addTitleSaving || !addTitlePanel.name.trim()} style={{ padding:'0.65rem 1.1rem', background: addTitlePanel.name.trim() ? '#00c864' : 'var(--surface-3)', border:'none', color: addTitlePanel.name.trim() ? 'var(--bg-top)' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', opacity: addTitleSaving ? 0.6 : 1 }}>{addTitleSaving ? 'Adding…' : 'Add Title'}</button>
              <button onClick={() => setAddTitlePanel(null)} style={{ padding:'0.65rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', cursor:'var(--cursor-pointer)' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {rebuildResult && <div style={{ padding:'0.65rem 1rem', background:'rgba(0,200,100,0.1)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>✓ {rebuildResult}</div>}
      {rebuildError  && <div style={{ padding:'0.65rem 1rem', background:'rgba(255,51,85,0.1)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>✕ {rebuildError}</div>}
      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginBottom:'2rem', lineHeight:1.8 }}>Assign or change the current holder for each active title. Use "Rebuild from Matches" to auto-generate all reigns from recorded match results.</p>
      <div style={{ display:'flex', flexDirection:'column', gap:'0.65rem' }}>
        {titles.map((title) => {
          const champ = getChamp(title.id)
          const isEditing = editId === title.id
          return (
            <div key={title.id} style={{ background:'var(--surface)', border:`1px solid ${champ ? 'rgba(255,201,51,0.3)' : 'var(--border)'}` }}>
              <div style={{ display:'grid', gridTemplateColumns:'1fr auto', alignItems:'center', gap:'1rem', padding:'1rem 1.25rem' }}>
                <div>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--gold)', letterSpacing:'0.2em', fontWeight:700, textTransform:'uppercase', marginBottom:'0.2rem' }}>{title.category}</p>
                  {renamingId === title.id ? (
                    <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginBottom:'0.3rem' }}>
                      <input
                        className="form-input"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') saveRename(title.id); if (e.key === 'Escape') setRenamingId(null) }}
                        autoFocus
                        style={{ fontFamily:'var(--font-display)', fontSize:'1rem', textTransform:'uppercase', padding:'0.3rem 0.6rem', width: 280 }}
                      />
                      <button onClick={() => saveRename(title.id)} disabled={renameSaving || !renameValue.trim()} style={{ padding:'0.3rem 0.75rem', background:'var(--gold)', border:'none', color:'var(--bg-top)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{renameSaving ? '…' : '✓'}</button>
                      <button onClick={() => setRenamingId(null)} style={{ padding:'0.3rem 0.6rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', cursor:'var(--cursor-pointer)' }}>✕</button>
                    </div>
                  ) : (
                    <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                      <p style={{ fontFamily:'var(--font-display)', fontSize:'1.15rem', color:'var(--text-strong)', textTransform:'uppercase', lineHeight:1.1 }}>{title.name}</p>
                      <button onClick={() => startRename(title.id, title.name)} style={{ background:'none', border:'none', color:'var(--text-dim)', fontSize:'0.75rem', cursor:'var(--cursor-pointer)', padding:'0 0.25rem', lineHeight:1, flexShrink:0 }} title="Rename title">✎</button>
                    </div>
                  )}
                  {champ ? (
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--gold)', letterSpacing:'0.1em', marginTop:'0.3rem' }}>★ {champ.holder_name} — {champ.days_held} days</p>
                  ) : (
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginTop:'0.3rem' }}>VACANT</p>
                  )}
                </div>
                <div style={{ display:'flex', gap:'0.5rem' }}>
                  <button onClick={() => isEditing ? setEditId(null) : openEdit(title.id)} style={{ padding:'0.5rem 1rem', background: isEditing ? 'var(--surface-3)' : 'rgba(255,201,51,0.12)', border:`1px solid ${isEditing ? 'var(--border)' : 'var(--gold)'}`, color: isEditing ? 'var(--text-dim)' : 'var(--gold)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{isEditing ? 'Cancel' : champ ? 'Change' : 'Assign'}</button>
                  {champ && !isEditing && <button onClick={() => vacate(title.id)} style={{ padding:'0.5rem 1rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Vacate</button>}
                  {!isEditing && <button onClick={() => retire(title.id, title.name)} style={{ padding:'0.5rem 1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }} title="Mark this title as retired and remove it from the active roster">Retire</button>}
                </div>
              </div>
              {isEditing && (() => {
                const editingTitle = titles.find((t) => t.id === editId)
                const isTagTitle = editingTitle?.category === 'Tag'
                return (
                <div style={{ borderTop:'1px solid var(--border)', padding:'1.25rem', background:'var(--surface-2)', display:'flex', flexDirection:'column', gap:'0.85rem' }}>
                  {saveError && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--accent-red)', letterSpacing:'0.08em' }}>{saveError}</p>}

                  {/* Holder type toggle — only show for Tag titles */}
                  {isTagTitle && (
                    <div style={{ display:'flex', gap:'0.5rem' }}>
                      {(['wrestler', 'team'] as const).map((t) => (
                        <button key={t} onClick={() => { setHolderType(t); setHolderId(''); setHolderId2(''); setTeamMembers([]); setSelectedMemberIds([]) }} style={{ padding:'0.35rem 0.85rem', background: holderType === t ? 'var(--purple)' : 'transparent', border:'1px solid var(--border)', color: holderType === t ? 'white' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.12em', textTransform:'uppercase', cursor:'var(--cursor-pointer)' }}>{t === 'wrestler' ? 'Wrestlers' : 'Tag Team'}</button>
                      ))}
                    </div>
                  )}

                  {/* Primary holder + date row */}
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 180px auto', gap:'0.75rem', alignItems:'end' }}>
                    <div className="form-field" style={{ marginBottom:0 }}>
                      <label className="form-label">{holderType === 'wrestler' ? (isTagTitle ? 'Wrestler 1' : 'Wrestler') : 'Tag Team'}</label>
                      <select className="form-input form-select" value={holderId} onChange={(e) => setHolderId(e.target.value)}>
                        <option value="">— Select —</option>
                        {(holderType === 'wrestler' ? wrestlers : teams).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                      </select>
                    </div>
                    <div className="form-field" style={{ marginBottom:0 }}>
                      <label className="form-label">Won Date</label>
                      <input type="date" className="form-input" value={wonDate} onChange={(e) => setWonDate(e.target.value)} />
                    </div>
                    <button onClick={save} disabled={!holderId || saving} style={{ padding:'0.65rem 1.25rem', background: holderId ? 'var(--gold)' : 'var(--surface-3)', border:'none', color: holderId ? 'var(--bg-top)' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.7rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', opacity: saving ? 0.6 : 1, height:'fit-content' }}>{saving ? 'Saving…' : 'Set Champion'}</button>
                  </div>

                  {/* Wrestler 2 — only for wrestler-type Tag titles */}
                  {isTagTitle && holderType === 'wrestler' && (
                    <div className="form-field" style={{ marginBottom:0, maxWidth:360 }}>
                      <label className="form-label">Wrestler 2</label>
                      <select className="form-input form-select" value={holderId2} onChange={(e) => setHolderId2(e.target.value)}>
                        <option value="">— Select (optional) —</option>
                        {wrestlers.filter(w => w.id !== holderId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                      </select>
                    </div>
                  )}

                  {/* Team member selection — only for team-type Tag titles */}
                  {isTagTitle && holderType === 'team' && holderId && (
                    <div>
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em', fontWeight:700, textTransform:'uppercase', marginBottom:'0.5rem' }}>
                        Specific Winning Members {loadingTeamMembers ? '…' : `(${selectedMemberIds.length} selected)`}
                      </p>
                      {!loadingTeamMembers && teamMembers.length === 0 && (
                        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.08em' }}>No current members found for this team.</p>
                      )}
                      <div style={{ display:'flex', flexWrap:'wrap', gap:'0.4rem' }}>
                        {teamMembers.map((m) => {
                          const checked = selectedMemberIds.includes(m.id)
                          return (
                            <label key={m.id} style={{ display:'flex', alignItems:'center', gap:'0.4rem', padding:'0.35rem 0.65rem', background: checked ? 'rgba(255,201,51,0.12)' : 'var(--surface)', border:`1px solid ${checked ? 'rgba(255,201,51,0.5)' : 'var(--border)'}`, cursor:'var(--cursor-pointer)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', color: checked ? 'var(--gold)' : 'var(--text-muted)', letterSpacing:'0.08em' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setSelectedMemberIds(prev =>
                                    prev.includes(m.id) ? prev.filter(id => id !== m.id) : [...prev, m.id]
                                  )
                                }}
                                style={{ accentColor:'var(--gold)', cursor:'var(--cursor-pointer)' }}
                              />
                              {m.name}
                            </label>
                          )
                        })}
                      </div>
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.52rem', color:'var(--text-dim)', letterSpacing:'0.08em', marginTop:'0.5rem', opacity:0.7 }}>
                        Leave unchecked to show all current members as champions on the roster.
                      </p>
                    </div>
                  )}
                </div>
                )
              })()}
            </div>
          )
        })}
      </div>
    </div>
  )
}
