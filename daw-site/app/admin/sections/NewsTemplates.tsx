'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

/* ── News Templates ──────────────────────────────────── */

const NEWS_CATEGORIES = [
  { id: 'andnew_headline',  label: 'ANDNEW — Headlines' },
  { id: 'andstill_headline', label: 'ANDSTILL — Headlines' },
  { id: 'winner_headline',  label: 'Non-Title Win — Headlines' },
  { id: 'andnew_excerpt',   label: 'ANDNEW — Excerpts' },
  { id: 'andstill_excerpt', label: 'ANDSTILL — Excerpts' },
  { id: 'winner_excerpt',   label: 'Non-Title Win — Excerpts' },
]

const TEMPLATE_TOKENS = ['{winner}', '{loser}', '{title}', '{match_type}']
interface NewsTemplate { id: string; category: string; template: string; active: boolean }

export function NewsTemplates() {
  const [templates, setTemplates] = useState<NewsTemplate[]>([])
  const [loading, setLoading]     = useState(true)
  const [addCat, setAddCat]       = useState(NEWS_CATEGORIES[0].id)
  const [addText, setAddText]     = useState('')
  const [saving, setSaving]       = useState(false)
  const [error, setError]         = useState<string | null>(null)

  useEffect(() => {
    supabase.from('news_templates').select('*').order('category').order('created_at').then(({ data }) => {
      setTemplates(data ?? [])
      setLoading(false)
    })
  }, [])

  async function addTemplate() {
    if (!addText.trim()) return
    setSaving(true); setError(null)
    const { data, error: e } = await supabase.from('news_templates').insert({ category: addCat, template: addText.trim() }).select().single()
    if (e) { setError(e.message); setSaving(false); return }
    setTemplates(prev => [...prev, data])
    setAddText('')
    setSaving(false)
  }

  async function toggleActive(t: NewsTemplate) {
    const { error: e } = await supabase.from('news_templates').update({ active: !t.active }).eq('id', t.id)
    if (!e) setTemplates(prev => prev.map(x => x.id === t.id ? { ...x, active: !x.active } : x))
  }

  async function deleteTemplate(id: string) {
    const { error: e } = await supabase.from('news_templates').delete().eq('id', id)
    if (!e) setTemplates(prev => prev.filter(x => x.id !== id))
  }

  if (loading) return <div style={{ padding: '2rem', fontFamily: 'var(--font-meta)', color: 'var(--text-dim)' }}>Loading…</div>

  const byCategory = Object.fromEntries(NEWS_CATEGORIES.map(c => [c.id, templates.filter(t => t.category === c.id)]))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', textTransform: 'uppercase', color: 'var(--text-strong)', marginBottom: '0.35rem' }}>News Templates</h2>
        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>
          Control the headline and excerpt text that appears in the homepage news grid. Use tokens: {TEMPLATE_TOKENS.join(', ')}. The system picks randomly per match (same match always shows same variant).
        </p>
      </div>

      {/* Add new template */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.15em', color: 'var(--purple-hot)', fontWeight: 700 }}>ADD TEMPLATE</span>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <select value={addCat} onChange={e => setAddCat(e.target.value)}
            style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text-muted)', padding: '0.5rem 0.75rem', minWidth: 200 }}>
            {NEWS_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <input value={addText} onChange={e => setAddText(e.target.value)}
            placeholder="{winner} dethrones {loser} for the {title}"
            onKeyDown={e => e.key === 'Enter' && addTemplate()}
            style={{ flex: 1, minWidth: 260, fontFamily: 'var(--font-meta)', fontSize: '0.65rem', background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text-strong)', padding: '0.5rem 0.75rem' }} />
          <button onClick={addTemplate} disabled={saving || !addText.trim()}
            style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.1em', background: 'rgba(168,77,255,0.15)', border: '1px solid var(--purple)', color: 'var(--purple-hot)', padding: '0.5rem 1.25rem', cursor: 'var(--cursor-pointer)', opacity: (!addText.trim() || saving) ? 0.5 : 1 }}>
            {saving ? 'Saving…' : '+ Add'}
          </button>
        </div>
        {error && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--accent-red)' }}>{error}</span>}
      </div>

      {/* Templates by category */}
      {NEWS_CATEGORIES.map(cat => (
        <div key={cat.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
          <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.15em', color: 'var(--text-muted)', fontWeight: 700 }}>{cat.label}</span>
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>
              {byCategory[cat.id].filter(t => t.active).length} active / {byCategory[cat.id].length} total
            </span>
          </div>
          {byCategory[cat.id].length === 0 ? (
            <p style={{ padding: '0.85rem 1.25rem', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>No templates yet — add one above.</p>
          ) : (
            byCategory[cat.id].map(t => (
              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 1.25rem', borderTop: '1px solid rgba(255,255,255,0.04)', opacity: t.active ? 1 : 0.45 }}>
                <span style={{ flex: 1, fontFamily: 'var(--font-meta)', fontSize: '0.63rem', color: t.active ? 'var(--text-strong)' : 'var(--text-dim)', letterSpacing: '0.04em' }}>{t.template}</span>
                <button onClick={() => toggleActive(t)}
                  style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.1em', background: t.active ? 'rgba(34,204,102,0.1)' : 'rgba(255,255,255,0.05)', border: `1px solid ${t.active ? '#22cc66' : 'var(--border)'}`, color: t.active ? '#22cc66' : 'var(--text-dim)', padding: '0.3rem 0.65rem', cursor: 'var(--cursor-pointer)', flexShrink: 0 }}>
                  {t.active ? 'Active' : 'Inactive'}
                </button>
                <button onClick={() => deleteTemplate(t.id)}
                  style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.1em', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-dim)', padding: '0.3rem 0.65rem', cursor: 'var(--cursor-pointer)', flexShrink: 0 }}
                  onMouseEnter={e => { const el = e.currentTarget; el.style.borderColor = 'var(--accent-red)'; el.style.color = 'var(--accent-red)' }}
                  onMouseLeave={e => { const el = e.currentTarget; el.style.borderColor = 'var(--border)'; el.style.color = 'var(--text-dim)' }}>
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      ))}
    </div>
  )
}
