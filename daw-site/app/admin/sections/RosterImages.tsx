'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { AdminDropZone } from './AdminDropZone'

interface ImageRow { id: string; name: string; render_url: string | null; status: string }

/* ── Roster Images ───────────────────────────────────── */

export function RosterImages() {
  const [tab, setTab]           = useState<'wrestlers' | 'factions'>('wrestlers')
  const [items, setItems]       = useState<ImageRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [uploading, setUploading]   = useState(false)
  const [feedback, setFeedback]     = useState<{ id: string; ok: boolean; msg: string } | null>(null)

  const loadItems = useCallback(async () => {
    setLoading(true); setExpandedId(null)
    const table = tab === 'wrestlers' ? 'wrestlers' : 'teams'
    const { data } = await supabase.from(table).select('id, name, render_url, status').neq('status', 'draft').order('name')
    setItems(data ?? []); setLoading(false)
  }, [tab])

  useEffect(() => { loadItems() }, [loadItems])

  async function handleUpload(itemId: string, file: File) {
    setUploading(true); setFeedback(null)
    const table = tab === 'wrestlers' ? 'wrestlers' : 'teams'
    const folder = tab === 'wrestlers' ? 'wrestlers' : 'factions'
    const ext = file.name.split('.').pop()
    const path = `${folder}/${itemId}.${ext}`
    const { error: uploadErr } = await supabase.storage.from('renders').upload(path, file, { upsert: true, contentType: file.type })
    if (uploadErr) { setFeedback({ id: itemId, ok: false, msg: uploadErr.message }); setUploading(false); return }
    const { data: { publicUrl } } = supabase.storage.from('renders').getPublicUrl(path)
    const { error: updateErr } = await supabase.from(table).update({ render_url: publicUrl }).eq('id', itemId)
    if (updateErr) { setFeedback({ id: itemId, ok: false, msg: updateErr.message }) }
    else { setFeedback({ id: itemId, ok: true, msg: 'Image uploaded successfully.' }); await loadItems(); setExpandedId(null) }
    setUploading(false)
    setTimeout(() => setFeedback(null), 4000)
  }

  async function removeImage(itemId: string) {
    const table = tab === 'wrestlers' ? 'wrestlers' : 'teams'
    const { error } = await supabase.from(table).update({ render_url: null }).eq('id', itemId)
    if (!error) { setFeedback({ id: itemId, ok: true, msg: 'Image removed.' }); await loadItems() }
    setTimeout(() => setFeedback(null), 4000)
  }

  const filtered = items.filter((i) => i.name.toLowerCase().includes(search.toLowerCase()))

  return (
    <div>
      <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', marginBottom:'0.35rem' }}>Roster Images</h2>
      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginBottom:'1.5rem', lineHeight:1.8 }}>Upload or replace portrait images for wrestlers and factions.</p>
      {feedback && <div style={{ padding:'0.65rem 1rem', background: feedback.ok ? 'rgba(0,200,100,0.12)' : 'rgba(255,51,85,0.1)', border:`1px solid ${feedback.ok ? '#00c864' : 'var(--accent-red)'}`, color: feedback.ok ? '#00c864' : 'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>{feedback.ok ? '✓' : '✕'} {feedback.msg}</div>}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', gap:'1rem', flexWrap:'wrap' }}>
        <div className="tab-group">
          <button className={`tab${tab === 'wrestlers' ? ' active' : ''}`} onClick={() => setTab('wrestlers')}>Wrestlers</button>
          <button className={`tab${tab === 'factions' ? ' active' : ''}`} onClick={() => setTab('factions')}>Factions</button>
        </div>
        <input className="form-input" placeholder={`Search ${tab}…`} value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth:260, fontSize:'0.72rem' }} />
      </div>
      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
      ) : (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
          <div style={{ display:'grid', gridTemplateColumns:'80px 1fr 90px 120px', gap:'0.75rem', padding:'0.6rem 1rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
            {['Image', 'Name', 'Status', ''].map((h, i) => <span key={i} style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>)}
          </div>
          {filtered.map((item) => (
            <div key={item.id}>
              <div style={{ display:'grid', gridTemplateColumns:'80px 1fr 90px 120px', gap:'0.75rem', padding:'0.65rem 1rem', borderBottom:'1px solid rgba(42,42,51,0.5)', alignItems:'center' }}>
                <div style={{ width:56, height:56, background:'var(--surface-2)', border:'1px solid var(--border)', overflow:'hidden', flexShrink:0 }}>
                  {item.render_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.render_url} alt={item.name} style={{ width:'100%', height:'100%', objectFit:'cover', objectPosition:'top' }} />
                  ) : (
                    <div style={{ width:'100%', height:'100%', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.1em' }}>NONE</span>
                    </div>
                  )}
                </div>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-strong)', letterSpacing:'0.05em' }}>{item.name}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', color: item.status === 'hired' ? '#00c864' : item.status === 'pending' ? '#f59e0b' : 'var(--text-dim)', textTransform:'uppercase' }}>{item.status}</span>
                <button onClick={() => setExpandedId(expandedId === item.id ? null : item.id)} style={{ padding:'0.35rem 0.75rem', background: expandedId === item.id ? 'rgba(128,0,218,0.2)' : 'rgba(128,0,218,0.1)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>{expandedId === item.id ? '✕ Cancel' : item.render_url ? 'Replace' : 'Upload'}</button>
              </div>
              {expandedId === item.id && (
                <div style={{ padding:'1rem 1rem 1rem 2rem', background:'rgba(128,0,218,0.05)', borderBottom:'1px solid var(--border)', borderLeft:'3px solid var(--purple)' }}>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--purple-hot)', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.75rem' }}>UPLOAD IMAGE — {item.name.toUpperCase()}</p>
                  <div style={{ display:'flex', alignItems:'center', gap:'1rem', flexWrap:'wrap' }}>
                    <AdminDropZone onFile={(file) => handleUpload(item.id, file)} uploading={uploading} />
                  </div>
                  {item.render_url && <button onClick={() => removeImage(item.id)} style={{ marginTop:'0.75rem', padding:'0.4rem 0.85rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Remove Current Image</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
