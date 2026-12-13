'use client'

import { useState, useEffect, useCallback, Fragment } from 'react'
import { supabase } from '@/lib/supabase'

interface ScheduleShowRow { id: string; name: string; show_date: string; show_type: string; ppv_name: string | null; ppv_color: string | null; ppv_abbr: string | null; ppv_logo_url: string | null; status: string; saved: boolean }

/* ── Schedule Planner ───────────────────────────────── */

export function ScheduleEditor() {
  const [year, setYear]           = useState(new Date().getFullYear())
  const [showMap, setShowMap]     = useState<Record<string, ScheduleShowRow>>({})
  const [loading, setLoading]     = useState(true)
  const [selected, setSelected]   = useState<string | null>(null)
  const [editForm, setEditForm]   = useState<(Partial<ScheduleShowRow> & { show_date: string }) | null>(null)
  const [saving, setSaving]       = useState(false)
  const [deleting, setDeleting]   = useState(false)
  const [ppvLogoGallery, setPpvLogoGallery] = useState<{ name: string; url: string }[]>([])
  const [ppvLogoUploading, setPpvLogoUploading] = useState(false)

  async function loadPpvGallery() {
    const { data } = await supabase.storage.from('ppv-logos').list('', { limit: 100, sortBy: { column: 'created_at', order: 'desc' } })
    if (!data) return
    const items = data
      .filter(f => f.name !== '.emptyFolderPlaceholder')
      .map(f => ({
        name: f.name,
        url: supabase.storage.from('ppv-logos').getPublicUrl(f.name).data.publicUrl,
      }))
    setPpvLogoGallery(items)
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPpvLogoUploading(true)
    const filename = `${Date.now()}_${file.name.replace(/[^a-z0-9._-]/gi, '_')}`
    const { error } = await supabase.storage.from('ppv-logos').upload(filename, file, { upsert: false })
    if (!error) {
      const { data: { publicUrl } } = supabase.storage.from('ppv-logos').getPublicUrl(filename)
      setEditForm(f => f ? { ...f, ppv_logo_url: publicUrl } : f)
      await loadPpvGallery()
    }
    setPpvLogoUploading(false)
    e.target.value = ''
  }

  const loadYear = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('shows')
      .select('id, name, show_date, show_type, ppv_name, ppv_color, ppv_abbr, ppv_logo_url, status')
      .gte('show_date', `${year}-01-01`)
      .lte('show_date', `${year}-12-31`)
      .order('show_date')
    const map: Record<string, ScheduleShowRow> = {}
    ;(data ?? []).forEach((r: any) => { map[r.show_date] = { ...r, saved: true } })
    setShowMap(map)
    setLoading(false)
  }, [year])

  useEffect(() => { loadYear() }, [loadYear])

  const showType = editForm?.show_type
  useEffect(() => { if (showType === 'ppv') loadPpvGallery() }, [showType])

  function selectDate(dateStr: string) {
    const existing = showMap[dateStr]
    setSelected(dateStr)
    if (existing) {
      setEditForm({ ...existing })
    } else {
      setEditForm({ show_date: dateStr, name: 'DAW Warehouse LIVE', show_type: 'weekly', ppv_name: null, ppv_color: '#a855f7', ppv_abbr: null, ppv_logo_url: null, status: 'draft' })
    }
  }

  function closePanel() { setSelected(null); setEditForm(null) }

  async function saveShow() {
    if (!editForm) return
    setSaving(true)
    const existing = selected ? showMap[selected] : null
    const clash = showMap[editForm.show_date]
    if (clash && clash.id !== existing?.id) { alert(`There is already a show on ${editForm.show_date} (${clash.name}). Pick a different date.`); setSaving(false); return }
    const payload = { name: editForm.name, show_type: editForm.show_type, ppv_name: editForm.ppv_name || null, ppv_color: editForm.ppv_color || null, ppv_abbr: editForm.ppv_abbr || null, ppv_logo_url: editForm.ppv_logo_url || null, show_date: editForm.show_date, status: editForm.status ?? 'draft' }
    if (existing?.id) {
      await supabase.from('shows').update(payload).eq('id', existing.id)
    } else {
      await supabase.from('shows').insert(payload)
    }
    await loadYear()
    setSaving(false)
    closePanel()
  }

  async function deleteShow() {
    if (!selected || !showMap[selected]?.id) return
    setDeleting(true)
    await supabase.from('shows').delete().eq('id', showMap[selected].id)
    await loadYear()
    setDeleting(false)
    closePanel()
  }

  const PLAN_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
  const PLAN_DAYS   = ['Su','Mo','Tu','We','Th','Fr','Sa']
  const PLAN_YEARS  = [2022, 2023, 2024, 2025, 2026, 2027]

  function planDateStr(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
  }

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const ppvColorMap: Record<string, string> = {}
  Object.values(showMap).filter(s => s.show_type === 'ppv').forEach(s => { ppvColorMap[s.show_date] = s.ppv_color ?? '#a855f7' })

  function PlannerCell({ date }: { date: Date | null }) {
    if (!date) return <div style={{ aspectRatio: '1', minHeight: 30 }} />
    const dateStr  = planDateStr(date)
    const isFriDay = date.getDay() === 5
    const show     = showMap[dateStr]
    const isFri    = isFriDay || !!show // any date can hold a show; Fridays are just highlighted
    const isSelected  = selected === dateStr
    const isPpv       = show?.show_type === 'ppv'
    const isSkip      = show?.show_type === 'skip'
    const isDraft     = show?.status === 'draft'
    const isCompleted = show?.status === 'completed'
    const isCommitted = show?.status === 'committed'
    const ppvColor    = isPpv ? (show.ppv_color ?? '#a855f7') : null
    const isPast      = date < today

    const borderColor = isPpv && ppvColor ? ppvColor
      : isSkip ? 'rgba(255,255,255,0.12)'
      : isCompleted ? '#00c864'
      : isCommitted ? 'var(--purple-hot)'
      : isDraft ? 'rgba(128,0,218,0.4)'
      : isFriDay ? 'rgba(128,0,218,0.18)'
      : 'transparent'

    return (
      <div
        onClick={() => selectDate(dateStr)}
        style={{
          aspectRatio: '1', minHeight: 30,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          backgroundColor: isPpv && ppvColor ? (isDraft ? ppvColor + '66' : ppvColor + 'bb') : undefined,
          border: isFri ? `${isDraft ? '1px dashed' : '1px solid'} ${borderColor}` : undefined,
          outline: isSelected ? '2px solid #fff' : undefined, outlineOffset: -2,
          opacity: isDraft ? 0.7 : isPast && !show ? 0.28 : 1,
          cursor: 'var(--cursor-pointer)',
          transition: 'filter 0.1s',
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.filter = 'brightness(1.4)' }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = '' }}
        title={show ? `${show.name}${isDraft ? ' (DRAFT)' : ''}` : 'Click to add show'}
      >
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', lineHeight: 1, color: isPpv && !isDraft ? '#fff' : isFri ? (isCompleted ? '#00c864' : isCommitted ? 'var(--purple-hot)' : isDraft ? 'rgba(168,85,247,0.8)' : 'var(--text-dim)') : 'var(--text-dim)' }}>
          {date.getDate()}
        </span>
        {isFri && !isPpv && show && (
          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.36rem', fontWeight: 700, letterSpacing: '0.1em', marginTop: '1px', color: isSkip ? 'rgba(255,255,255,0.25)' : isCompleted ? '#00c864' : isCommitted ? 'var(--purple-hot)' : 'rgba(168,85,247,0.65)' }}>
            {isSkip ? 'BRK' : isDraft ? 'DFT' : isCompleted ? '✓' : 'DAW'}
          </span>
        )}
        {isPpv && (
          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.36rem', fontWeight: 700, letterSpacing: '0.06em', marginTop: '1px', color: isDraft ? 'rgba(255,255,255,0.6)' : '#fff' }}>
            {show.ppv_abbr ?? (show.ppv_name ?? show.name).slice(0, 4).toUpperCase()}
          </span>
        )}
      </div>
    )
  }

  function PlannerMonthGrid({ month }: { month: number }) {
    const firstDay    = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cells: (Date | null)[] = []
    for (let i = 0; i < firstDay; i++) cells.push(null)
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))
    let monthDotColor: string | null = null
    for (let d = 1; d <= daysInMonth; d++) {
      const c = ppvColorMap[planDateStr(new Date(year, month, d))]
      if (c) { monthDotColor = c; break }
    }
    return (
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0.65rem', borderBottom: '1px solid var(--border)', background: 'var(--surface-2)' }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.82rem', color: 'var(--text-strong)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{PLAN_MONTHS[month]}</span>
          {monthDotColor && <span style={{ width: 7, height: 7, borderRadius: '50%', background: monthDotColor, flexShrink: 0 }} />}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border)' }}>
          {PLAN_DAYS.map((d) => (
            <div key={d} style={{ textAlign: 'center', padding: '0.18rem 0', fontFamily: 'var(--font-meta)', fontSize: '0.44rem', fontWeight: 700, letterSpacing: '0.06em', color: d === 'Fr' ? 'var(--purple-hot)' : 'var(--text-dim)' }}>{d}</div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {cells.map((date, i) => <Fragment key={i}>{PlannerCell({ date })}</Fragment>)}
        </div>
      </div>
    )
  }

  const isPpvEdit       = editForm?.show_type === 'ppv'
  const isExistingShow  = !!(selected && showMap[selected]?.id)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--text-strong)', textTransform: 'uppercase' }}>Schedule Planner</h2>
        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', color: 'var(--text-dim)', letterSpacing: '0.12em', marginRight: '0.25rem' }}>YEAR</span>
          {PLAN_YEARS.map(y => (
            <button key={y} onClick={() => setYear(y)} style={{ padding: '0.3rem 0.6rem', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', background: year === y ? 'rgba(128,0,218,0.15)' : 'transparent', border: `1px solid ${year === y ? 'var(--purple)' : 'var(--border)'}`, color: year === y ? 'var(--purple-hot)' : 'var(--text-dim)' }}>{y}</button>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '1.25rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        {[
          { label: 'Draft', color: 'rgba(128,0,218,0.4)', dashed: true },
          { label: 'Published', color: 'var(--purple-hot)', dashed: false },
          { label: 'Completed', color: '#00c864', dashed: false },
          { label: 'PPV', color: '#a855f7', dot: true },
          { label: 'Break', color: 'rgba(255,255,255,0.12)', dashed: false },
        ].map(({ label, color, dashed, dot }) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {dot ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: color }} />
                 : <span style={{ width: 14, height: 9, border: `${dashed ? '1px dashed' : '1px solid'} ${color}` }} />}
            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>{label}</span>
          </div>
        ))}
        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginLeft: 'auto' }}>Click any date to add or edit a show (Fridays highlighted)</span>
      </div>

      {loading ? (
        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.75rem', color: 'var(--text-dim)', letterSpacing: '0.15em' }}>Loading…</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: editForm ? '1fr 285px' : '1fr', gap: '1.5rem', alignItems: 'start' }}>
          {/* 12-month calendar grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.65rem' }}>
            {PLAN_MONTHS.map((_, monthIdx) => <Fragment key={monthIdx}>{PlannerMonthGrid({ month: monthIdx })}</Fragment>)}
          </div>

          {/* Edit panel */}
          {editForm && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', position: 'sticky', top: '5rem', maxHeight: 'calc(100vh - 6rem)', overflowY: 'auto' }}>
              <div style={{ padding: '0.85rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-2)' }}>
                <div>
                  <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.52rem', color: 'var(--text-dim)', letterSpacing: '0.15em', fontWeight: 700 }}>
                    {isExistingShow ? 'EDIT SHOW' : 'NEW SHOW'}
                  </p>
                  <p style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', color: 'var(--text-strong)', textTransform: 'uppercase', marginTop: '0.1rem' }}>
                    {new Date((editForm.show_date) + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </p>
                </div>
                <button onClick={closePanel} style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-dim)', width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'var(--cursor-pointer)', fontSize: '0.8rem', flexShrink: 0 }}>✕</button>
              </div>

              <div style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                {/* Date — any day, so a show can be moved off Friday (e.g. around a vacation) */}
                <div>
                  <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>DATE</label>
                  <input className="form-input" type="date" value={editForm.show_date} onChange={e => e.target.value && setEditForm(f => f ? { ...f, show_date: e.target.value } : f)} style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 0.55rem', boxSizing: 'border-box' }} />
                </div>

                {/* Type */}
                <div>
                  <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>TYPE</label>
                  <select className="form-input form-select" value={editForm.show_type ?? 'weekly'} onChange={e => setEditForm(f => f ? { ...f, show_type: e.target.value } : f)} style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 1.5rem 0.38rem 0.55rem' }}>
                    <option value="weekly">Weekly Show</option>
                    <option value="ppv">PPV Event</option>
                    <option value="special">Special Event</option>
                    <option value="skip">Skip / Break Week</option>
                  </select>
                </div>

                {/* Name */}
                <div>
                  <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>SHOW NAME</label>
                  <input className="form-input" value={editForm.name ?? ''} onChange={e => setEditForm(f => f ? { ...f, name: e.target.value } : f)} style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 0.55rem', boxSizing: 'border-box' }} />
                </div>

                {/* PPV fields */}
                {isPpvEdit && (<>
                  <div>
                    <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>PPV TITLE</label>
                    <input className="form-input" value={editForm.ppv_name ?? ''} onChange={e => setEditForm(f => f ? { ...f, ppv_name: e.target.value || null } : f)} placeholder="e.g. Fright Night" style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 0.55rem', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>ABBREVIATION (4–6 chars)</label>
                    <input className="form-input" value={editForm.ppv_abbr ?? ''} onChange={e => setEditForm(f => f ? { ...f, ppv_abbr: e.target.value.slice(0, 6).toUpperCase() || null } : f)} placeholder="e.g. FGHT" maxLength={6} style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 0.55rem', boxSizing: 'border-box', textTransform: 'uppercase', letterSpacing: '0.1em' }} />
                  </div>
                  <div>
                    <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>EVENT COLOR</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <input type="color" value={editForm.ppv_color ?? '#a855f7'} onChange={e => setEditForm(f => f ? { ...f, ppv_color: e.target.value } : f)} style={{ width: 40, height: 30, border: 'none', background: 'none', cursor: 'var(--cursor-pointer)', padding: 0, flexShrink: 0 }} />
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--text-dim)', letterSpacing: '0.06em', flexShrink: 0 }}>{editForm.ppv_color ?? '#a855f7'}</span>
                      <span style={{ flex: 1, height: 22, background: editForm.ppv_color ?? '#a855f7', borderRadius: 2 }} />
                    </div>
                  </div>

                </>)}

                {/* Event Logo — any non-skip show; empty means the public site uses the main DAW logo */}
                {editForm.show_type !== 'skip' && (
                  <div>
                    <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.4rem' }}>EVENT LOGO <span style={{ fontWeight: 400, letterSpacing: '0.04em' }}>(blank = main DAW logo)</span></label>

                    {/* Current logo preview */}
                    {editForm.ppv_logo_url && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', padding: '0.35rem 0.5rem', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={editForm.ppv_logo_url} alt="PPV Logo" style={{ maxHeight: 40, maxWidth: 120, objectFit: 'contain', display: 'block' }} />
                        <button onClick={() => setEditForm(f => f ? { ...f, ppv_logo_url: null } : f)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'var(--cursor-pointer)', fontSize: '0.7rem', lineHeight: 1, padding: '2px 4px', flexShrink: 0 }}>✕</button>
                      </div>
                    )}

                    {/* Upload button */}
                    <label style={{ display: 'block', cursor: ppvLogoUploading ? 'default' : 'pointer', marginBottom: '0.5rem' }}>
                      <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleLogoUpload} disabled={ppvLogoUploading} />
                      <span style={{ display: 'block', textAlign: 'center', padding: '0.38rem 0.55rem', background: 'rgba(168,85,247,0.08)', border: '1px dashed rgba(168,85,247,0.4)', color: ppvLogoUploading ? 'var(--text-dim)' : 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em' }}>
                        {ppvLogoUploading ? 'UPLOADING…' : '+ UPLOAD NEW LOGO'}
                      </span>
                    </label>

                    {/* Gallery of previously uploaded logos */}
                    {ppvLogoGallery.length > 0 && (
                      <div>
                        <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.5rem', color: 'var(--text-dim)', letterSpacing: '0.1em', marginBottom: '0.35rem' }}>SELECT FROM LIBRARY</p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
                          {ppvLogoGallery.map(logo => (
                            <button
                              key={logo.name}
                              onClick={() => setEditForm(f => f ? { ...f, ppv_logo_url: logo.url } : f)}
                              style={{
                                padding: '0.3rem',
                                background: editForm.ppv_logo_url === logo.url ? 'rgba(168,85,247,0.15)' : 'var(--surface-2)',
                                border: editForm.ppv_logo_url === logo.url ? '1px solid var(--purple-hot)' : '1px solid var(--border)',
                                cursor: 'var(--cursor-pointer)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minHeight: 44,
                              }}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={logo.url} alt="" style={{ maxHeight: 36, maxWidth: '100%', objectFit: 'contain', display: 'block' }} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Status */}
                <div>
                  <label style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-dim)', display: 'block', marginBottom: '0.3rem' }}>STATUS</label>
                  <select className="form-input form-select" value={editForm.status ?? 'draft'} onChange={e => setEditForm(f => f ? { ...f, status: e.target.value } : f)} style={{ width: '100%', fontSize: '0.7rem', padding: '0.38rem 1.5rem 0.38rem 0.55rem' }}>
                    <option value="draft">Draft (admin only)</option>
                    <option value="committed">Published (public)</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border)' }}>
                  <button onClick={saveShow} disabled={saving} style={{ padding: '0.5rem 1rem', background: 'rgba(128,0,218,0.15)', border: '1px solid var(--purple-hot)', color: 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.63rem', fontWeight: 700, letterSpacing: '0.12em', cursor: 'var(--cursor-pointer)', width: '100%' }}>
                    {saving ? 'Saving…' : isExistingShow ? 'Save Changes' : 'Create Show'}
                  </button>
                  {isExistingShow && (
                    <button onClick={deleteShow} disabled={deleting} style={{ padding: '0.42rem 1rem', background: 'transparent', border: '1px solid rgba(239,68,68,0.4)', color: 'rgba(239,68,68,0.8)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.12em', cursor: 'var(--cursor-pointer)', width: '100%' }}>
                      {deleting ? 'Deleting…' : 'Delete Show'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
