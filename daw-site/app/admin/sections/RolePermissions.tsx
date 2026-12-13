'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { DEFAULT_CREATIVE_SECTIONS, PERMISSION_SECTIONS } from '../permissions'
import type { Section } from '../permissions'

/* ── Role Permissions ────────────────────────────────── */

export function RolePermissions() {
  const [creativeSections, setCreativeSections] = useState<Section[]>(DEFAULT_CREATIVE_SECTIONS)
  const [fanMaxWrestlers, setFanMaxWrestlers]   = useState(1)
  const [fanMaxFactions,  setFanMaxFactions]    = useState(1)
  const [subMaxWrestlers, setSubMaxWrestlers]   = useState(3)
  const [subMaxFactions,  setSubMaxFactions]    = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving,  setSaving]  = useState(false)
  const [saved,   setSaved]   = useState(false)

  useEffect(() => {
    supabase.from('site_settings').select('value').eq('key', 'role_permissions').single().then(({ data }) => {
      if (data?.value) {
        try {
          const p = JSON.parse(data.value)
          if (Array.isArray(p.creative_sections)) setCreativeSections(p.creative_sections)
          if (p.fan_max_wrestlers != null) setFanMaxWrestlers(p.fan_max_wrestlers)
          if (p.fan_max_factions  != null) setFanMaxFactions(p.fan_max_factions)
          if (p.sub_max_wrestlers != null) setSubMaxWrestlers(p.sub_max_wrestlers)
          if (p.sub_max_factions  != null) setSubMaxFactions(p.sub_max_factions)
        } catch { /* use defaults */ }
      }
      setLoading(false)
    })
  }, [])

  function toggle(id: Section) {
    setCreativeSections((prev) => prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id])
  }

  async function save() {
    setSaving(true); setSaved(false)
    const value = JSON.stringify({ creative_sections: creativeSections, fan_max_wrestlers: fanMaxWrestlers, fan_max_factions: fanMaxFactions, sub_max_wrestlers: subMaxWrestlers, sub_max_factions: subMaxFactions })
    await supabase.from('site_settings').upsert({ key: 'role_permissions', value })
    setSaving(false); setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  const groups = [...new Set(PERMISSION_SECTIONS.map((s) => s.group))]
  const metaLabel: React.CSSProperties = { fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-dim)', display: 'block', marginBottom: '0.35rem' }

  const colHead = (label: string, color: string) => (
    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', letterSpacing: '0.15em', color, fontWeight: 700, textAlign: 'center' as const, display: 'block' }}>{label}</span>
  )
  const check = (color: string) => <div style={{ display: 'flex', justifyContent: 'center' }}><span style={{ color, fontSize: '0.9rem' }}>✓</span></div>
  const dash  = () => <div style={{ display: 'flex', justifyContent: 'center' }}><span style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>—</span></div>

  return (
    <div>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--text-strong)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Role Permissions</h2>
      <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.68rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginBottom: '1.75rem', lineHeight: 1.7, maxWidth: 560 }}>
        Toggle which admin panel sections Creative Team can access. Admins always have full access. Fan accounts have no admin panel access.
      </p>

      {loading ? (
        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.75rem', color: 'var(--text-dim)', letterSpacing: '0.15em' }}>Loading…</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

          {/* Permissions grid */}
          <div style={{ border: '1px solid var(--border)', overflow: 'hidden', maxWidth: 620 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 60px', padding: '0.6rem 1rem', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', letterSpacing: '0.2em', color: 'var(--text-dim)', fontWeight: 700 }}>SECTION</span>
              {colHead('ADMIN', 'var(--gold)')}
              {colHead('CREATIVE', 'var(--purple-hot)')}
              {colHead('FAN', 'var(--text-dim)')}
            </div>

            {groups.map((group) => (
              <div key={group}>
                <div style={{ padding: '0.35rem 1rem', background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.52rem', color: 'var(--text-dim)', letterSpacing: '0.2em', fontWeight: 700 }}>{group.toUpperCase()}</span>
                </div>
                {PERMISSION_SECTIONS.filter((s) => s.group === group).map((sec, i, arr) => (
                  <div key={sec.id} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 60px', padding: '0.55rem 1rem', alignItems: 'center', borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.04)' : '1px solid var(--border)' }}>
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.68rem', color: 'var(--text-strong)', letterSpacing: '0.06em' }}>{sec.label}</span>
                    {check('var(--gold)')}
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <input type="checkbox" checked={creativeSections.includes(sec.id)} onChange={() => toggle(sec.id)} style={{ width: 16, height: 16, accentColor: 'var(--purple-hot)', cursor: 'var(--cursor-pointer)' }} />
                    </div>
                    {dash()}
                  </div>
                ))}
              </div>
            ))}

            {/* Admin-only rows */}
            <div>
              <div style={{ padding: '0.35rem 1rem', background: 'rgba(0,0,0,0.2)', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.52rem', color: 'var(--text-dim)', letterSpacing: '0.2em', fontWeight: 700 }}>ADMINISTRATION</span>
              </div>
              {(['Account Management', 'Site Settings', 'Role Permissions'] as const).map((lbl, i, arr) => (
                <div key={lbl} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 60px', padding: '0.55rem 1rem', alignItems: 'center', borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none', opacity: 0.55 }}>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>
                    {lbl} <span style={{ fontSize: '0.48rem', letterSpacing: '0.15em', color: 'var(--gold)' }}>ADMIN ONLY</span>
                  </span>
                  {check('var(--gold)')}
                  {dash()}
                  {dash()}
                </div>
              ))}
            </div>
          </div>

          {/* Creation limits */}
          <div style={{ maxWidth: 500 }}>
            <span style={metaLabel}>Fan Creation Limits</span>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-dim)', letterSpacing: '0.06em', lineHeight: 1.7, marginBottom: '1rem' }}>
              Max wrestlers and factions a fan can have active (pending + hired). Deleting a rejected creation frees a slot.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', maxWidth: 420 }}>
              <div>
                <span style={metaLabel}>Fan — Max Wrestlers</span>
                <input type="number" min={0} max={20} value={fanMaxWrestlers} onChange={(e) => setFanMaxWrestlers(Math.max(0, Math.min(20, parseInt(e.target.value) || 0)))} className="form-input" style={{ width: 80 }} />
              </div>
              <div>
                <span style={metaLabel}>Fan — Max Factions</span>
                <input type="number" min={0} max={10} value={fanMaxFactions} onChange={(e) => setFanMaxFactions(Math.max(0, Math.min(10, parseInt(e.target.value) || 0)))} className="form-input" style={{ width: 80 }} />
              </div>
              <div>
                <span style={{ ...metaLabel, color: '#00c864' }}>Subscriber — Max Wrestlers</span>
                <input type="number" min={0} max={20} value={subMaxWrestlers} onChange={(e) => setSubMaxWrestlers(Math.max(0, Math.min(20, parseInt(e.target.value) || 0)))} className="form-input" style={{ width: 80 }} />
              </div>
              <div>
                <span style={{ ...metaLabel, color: '#00c864' }}>Subscriber — Max Factions</span>
                <input type="number" min={0} max={10} value={subMaxFactions} onChange={(e) => setSubMaxFactions(Math.max(0, Math.min(10, parseInt(e.target.value) || 0)))} className="form-input" style={{ width: 80 }} />
              </div>
            </div>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: '#00c864', letterSpacing: '0.06em', lineHeight: 1.7, marginTop: '0.75rem', opacity: 0.7 }}>
              ★ Subscriber limits apply to fans marked as Discord Boosters or Twitch Subscribers in Account Management.
            </p>
          </div>

          {/* Save */}
          <div>
            <button onClick={save} disabled={saving} style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.12em', padding: '0.6rem 1.5rem', background: saved ? 'rgba(0,200,100,0.15)' : 'rgba(168,77,255,0.15)', border: `1px solid ${saved ? '#00c864' : 'var(--purple-hot)'}`, color: saved ? '#00c864' : 'var(--purple-hot)', cursor: 'var(--cursor-pointer)', transition: 'all 0.2s' }}>
              {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Permissions'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
