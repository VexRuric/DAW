'use client'

/* Show icons are user-uploaded files of any size, so plain <img> is intentional here. */
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { Icon } from '../Icon'
import { localToday } from '@/lib/today'
import { validateImage } from '@/lib/upload'
import { occurrences, seriesShowName, addDays, weekdayOf, shortDate, MAX_OCCURRENCES } from '@/lib/show-recurrence'
import type { RepeatUnit } from '@/lib/show-recurrence'

/* ── Types ───────────────────────────────────────────────── */

interface PShow {
  id: string; name: string; show_date: string; show_type: string; ppv_name: string | null
  status: string; matchcard_locked: boolean; matches: { id: string }[] | null
  icon_url?: string | null; planned_matches?: number | null; series_id?: string | null
}
type Kind = 'weekly' | 'special' | 'ppv'
type Dialog = { mode: 'create'; date: string } | { mode: 'edit'; show: PShow } | null

export type PlannerTarget = 'booker' | 'classic'

const BASE_COLS = 'id, name, show_date, show_type, ppv_name, status, matchcard_locked, matches(id)'
const FULL_COLS = `${BASE_COLS}, icon_url, planned_matches, series_id`
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function ymd(y: number, m0: number, d: number): string {
  return new Date(Date.UTC(y, m0, d)).toISOString().slice(0, 10)
}
/** 42 dates (six Sunday-first weeks) covering the month. */
function monthGrid(year: number, month0: number): string[] {
  const first = ymd(year, month0, 1)
  const start = addDays(first, -weekdayOf(first))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}
/** Chip text: drop the " — Dec 18" suffix because the calendar cell already shows the date. */
function chipName(n: string): string {
  return n.replace(/\s+—\s+[A-Z][a-z]{2}\s+\d{1,2}$/, '')
}
function kindOf(t: string): Kind { return t === 'ppv' ? 'ppv' : t === 'special' ? 'special' : 'weekly' }
function matchCount(s: PShow): number { return s.matches?.length ?? 0 }

async function uploadIcon(file: File): Promise<string> {
  const check = validateImage(file)
  if ('error' in check) throw new Error(check.error)
  const fd = new FormData()
  fd.append('file', file)
  let res: Response
  try { res = await fetch('/api/admin/upload-show-icon', { method: 'POST', body: fd }) }
  catch { throw new Error('Icon upload failed. Check your connection and try again.') }
  const body = await res.json().catch(() => null)
  if (!res.ok || !body?.publicUrl) throw new Error(body?.error ?? `Icon upload failed (${res.status})`)
  return body.publicUrl as string
}

/* ── Planner ─────────────────────────────────────────────── */

export function ShowPlanner({ onOpen }: { onOpen: (target: PlannerTarget, showId: string) => void }) {
  const today = localToday()
  const [cursor, setCursor] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }))
  const [shows, setShows]   = useState<PShow[] | null>(null)
  const [full, setFull]     = useState(true)
  const fullRef = useRef(true)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [dialog, setDialog]   = useState<Dialog>(null)
  const [note, setNote]       = useState<string | null>(null)

  const grid = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor])

  const load = useCallback(async () => {
    const run = (cols: string) => supabase.from('shows').select(cols).gte('show_date', grid[0]).lte('show_date', grid[41]).order('show_date', { ascending: true })
    let res = await run(fullRef.current ? FULL_COLS : BASE_COLS)
    // The migration has not been run yet: fall back to the columns every database has
    if (res.error && fullRef.current && /icon_url|planned_matches|series_id|column/i.test(res.error.message)) {
      fullRef.current = false; setFull(false)
      res = await run(BASE_COLS)
    }
    if (res.error) { setLoadErr(res.error.message); setShows([]); return }
    setLoadErr(null)
    setShows((res.data ?? []) as unknown as PShow[])
  }, [grid])

  useEffect(() => { load() }, [load])

  const byDate = useMemo(() => {
    const m = new Map<string, PShow[]>()
    for (const s of shows ?? []) { const a = m.get(s.show_date); if (a) a.push(s); else m.set(s.show_date, [s]) }
    return m
  }, [shows])

  function step(delta: number) {
    setCursor(c => { const t = c.m + delta; return { y: c.y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 } })
  }
  function goToday() { setCursor({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }) }

  return (
    <div className="pl-root">
      <style>{CSS}</style>

      <div className="pl-head">
        <h1>Show Planner <span className="pl-beta" title="Beta: new and still being tested. It works on real data.">beta</span></h1>
        <div className="pl-nav">
          <button type="button" className="pl-btn ghost" onClick={() => step(-1)} aria-label="Previous month"><Icon name="prev" size={16} className="ico" /></button>
          <h2 aria-live="polite">{MONTH_NAMES[cursor.m]} {cursor.y}</h2>
          <button type="button" className="pl-btn ghost" onClick={() => step(1)} aria-label="Next month"><Icon name="next" size={16} className="ico" /></button>
          <button type="button" className="pl-btn ghost" onClick={goToday}>Today</button>
          <button type="button" className="pl-btn gold" onClick={() => { setNote(null); setDialog({ mode: 'create', date: today }) }}>New show</button>
        </div>
      </div>

      {!full && (
        <p className="pl-banner" role="status">
          Basic mode: show icons, planned match counts and editing a whole series are off until the database update is run.
          Ask for <b>sql/migration_show_planner.sql</b> to be run in Supabase. Everything else works.
        </p>
      )}
      {loadErr && <p className="pl-banner bad" role="alert">Could not load shows: {loadErr} <button type="button" className="pl-link" onClick={load}>Retry</button></p>}
      {note && <p className="pl-banner ok" role="status">{note}</p>}

      <div className="pl-grid" role="grid" aria-label={`${MONTH_NAMES[cursor.m]} ${cursor.y}`}>
        {DOW.map((d, i) => <div key={d} className="pl-dow" role="columnheader" aria-label={DOW_LONG[i]}>{d}</div>)}
        {grid.map(d => {
          const inMonth = Number(d.slice(5, 7)) - 1 === cursor.m
          const list = byDate.get(d) ?? []
          const dayNum = Number(d.slice(8, 10))
          return (
            <div key={d} role="gridcell" className={`pl-day${inMonth ? '' : ' out'}${d === today ? ' today' : ''}`}
              onClick={() => { setNote(null); setDialog({ mode: 'create', date: d }) }}>
              <button type="button" className="pl-num" onClick={e => { e.stopPropagation(); setNote(null); setDialog({ mode: 'create', date: d }) }}
                aria-label={`${shortDate(d)}${list.length ? `, ${list.length} show${list.length === 1 ? '' : 's'}` : ''}. Add a show`}>{dayNum}</button>
              {list.map(s => {
                const n = matchCount(s)
                return (
                  <button key={s.id} type="button" className={`pl-chip ${s.show_type}`}
                    onClick={e => { e.stopPropagation(); setNote(null); setDialog({ mode: 'edit', show: s }) }}
                    title={`${s.name}${s.matchcard_locked ? ' (card committed)' : ''}`}>
                    <img src={s.icon_url || '/dawlogo.png'} alt="" className={s.icon_url ? undefined : 'dflt'} />
                    <span className="nm">{chipName(s.name)}</span>
                    <span className="ct">{s.planned_matches != null ? `${n}/${s.planned_matches}` : n > 0 ? n : ''}</span>
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>

      <p className="pl-legend">
        <span className="k weekly" /> Regular <span className="k ppv" /> PPV <span className="k special" /> Special <span className="k skip" /> Skipped
        <span className="sep">·</span> The number on a show is matches booked{full ? ", or booked/planned" : ''}.
      </p>

      {dialog && (
        <ShowDialog
          key={dialog.mode === 'edit' ? dialog.show.id : `new-${dialog.date}`}
          dialog={dialog} full={full}
          onClose={() => setDialog(null)}
          onDone={(msg) => { setDialog(null); setNote(msg); load() }}
          onOpen={(t, id) => { setDialog(null); onOpen(t, id) }}
        />
      )}
    </div>
  )
}

/* ── Create / edit popup ─────────────────────────────────── */

function ShowDialog({ dialog, full, onClose, onDone, onOpen }: {
  dialog: NonNullable<Dialog>; full: boolean
  onClose: () => void; onDone: (msg: string) => void; onOpen: (t: PlannerTarget, id: string) => void
}) {
  const { user } = useAuth()
  const edit = dialog.mode === 'edit' ? dialog.show : null
  const inSeries = !!edit?.series_id

  const [kind, setKind]   = useState<Kind>(edit ? kindOf(edit.show_type) : 'weekly')
  const [name, setName]   = useState(edit && edit.show_type !== 'ppv' ? edit.name : '')
  const [ppv, setPpv]     = useState(edit?.show_type === 'ppv' ? (edit.ppv_name ?? edit.name.replace(/^DAW\s+/, '')) : '')
  const [date, setDate]   = useState(edit ? edit.show_date : dialog.mode === 'create' ? dialog.date : '')
  const [planned, setPlanned] = useState(edit?.planned_matches != null ? String(edit.planned_matches) : '')
  const [iconUrl, setIconUrl] = useState<string | null>(edit?.icon_url ?? null)
  const [iconFile, setIconFile] = useState<File | null>(null)
  const [iconPreview, setIconPreview] = useState<string | null>(null)
  const [iconTouched, setIconTouched] = useState(false)
  const [plannedTouched, setPlannedTouched] = useState(false)

  const [unit, setUnit]   = useState<RepeatUnit>('week')
  const [every, setEvery] = useState(1)
  const [weekdays, setWeekdays] = useState<number[]>(() => [weekdayOf(date || localToday())])
  const [weekdaysTouched, setWeekdaysTouched] = useState(false)
  const [until, setUntil] = useState(() => addDays(date || localToday(), 84))
  const [untilTouched, setUntilTouched] = useState(false)

  const [scope, setScope] = useState<'one' | 'later'>('one')
  const [seriesName, setSeriesName] = useState(edit ? chipName(edit.name) : '')
  const [confirmDel, setConfirmDel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState<string | null>(null)

  const firstField = useRef<HTMLInputElement>(null)
  const prevFocus = useRef<Element | null>(null)
  useEffect(() => {
    prevFocus.current = document.activeElement
    firstField.current?.focus()
    return () => { (prevFocus.current as HTMLElement | null)?.focus?.() }
  }, [])
  useEffect(() => () => { if (iconPreview) URL.revokeObjectURL(iconPreview) }, [iconPreview])

  const repeating = !edit && kind === 'weekly'
  const rule = useMemo(() => ({ start: date, unit, every, weekdays, until }), [date, unit, every, weekdays, until])
  const dates = useMemo(() => (repeating ? occurrences(rule) : []), [repeating, rule])
  const capped = repeating && dates.length >= MAX_OCCURRENCES
  const savedName = kind === 'ppv' ? `DAW ${ppv.trim()}` : repeating ? seriesShowName(name || 'Show name', date || localToday()) : name.trim()
  const eventLabel = kind === 'ppv' ? 'PPV' : kind === 'special' ? 'Special event' : edit ? 'Regular show' : 'Repeating show'
  const matches = edit ? matchCount(edit) : 0

  function changeDate(v: string) {
    setDate(v)
    if (v && !weekdaysTouched) setWeekdays([weekdayOf(v)])
    if (v && !untilTouched) setUntil(addDays(v, 84))
  }
  function toggleDay(i: number) {
    setWeekdaysTouched(true)
    setWeekdays(w => (w.includes(i) ? w.filter(x => x !== i) : [...w, i]).sort((a, b) => a - b))
  }
  function pickIcon(f: File | null) {
    if (!f) return
    const check = validateImage(f)
    if ('error' in check) { setErr(check.error); return }
    setErr(null); setIconFile(f); setIconTouched(true)
    setIconPreview(URL.createObjectURL(f))
  }
  function clearIcon() { setIconFile(null); setIconPreview(null); setIconUrl(null); setIconTouched(true) }

  function validate(): string | null {
    if (kind === 'ppv' && !ppv.trim()) return 'Give the PPV a name.'
    if (kind !== 'ppv' && !(edit && scope === 'later' ? seriesName : name).trim()) return 'Give the show a name.'
    if (!(edit && scope === 'later') && !date) return 'Pick a date.'
    if (planned.trim() !== '' && (!Number.isInteger(Number(planned)) || Number(planned) < 0 || Number(planned) > 40)) return 'Planned matches must be a whole number from 0 to 40.'
    if (repeating) {
      if (every < 1) return 'Repeat every must be 1 or more.'
      if (unit === 'week' && weekdays.length === 0) return 'Pick at least one day of the week.'
      if (until < date) return 'The end date must be on or after the first show.'
      if (dates.length === 0) return 'Those settings do not produce any dates.'
    }
    return null
  }

  async function save() {
    const bad = validate()
    if (bad) { setErr(bad); return }
    setBusy(true); setErr(null)
    try {
      let icon = iconUrl
      if (iconFile) icon = await uploadIcon(iconFile)
      const plannedN = planned.trim() === '' ? null : Number(planned)
      const extras: Record<string, unknown> = full ? { icon_url: icon, planned_matches: plannedN } : {}

      if (!edit) {
        // ── create ──
        const type = kind
        const row = (n: string, d: string, seriesId: string | null) => ({
          name: n, show_date: d, show_type: type, ppv_name: kind === 'ppv' ? ppv.trim() : null,
          status: 'committed', ...extras, ...(seriesId ? { series_id: seriesId } : {}),
        })
        if (!repeating) {
          const { error } = await supabase.from('shows').insert(row(savedName, date, null))
          if (error) throw new Error(error.message)
          onDone(`Created “${savedName}” on ${shortDate(date)}.`)
          return
        }
        // Skip dates that already have a show, so a repeat never double-books a night
        const { data: taken, error: takenErr } = await supabase.from('shows').select('show_date').in('show_date', dates).neq('show_type', 'skip')
        if (takenErr) throw new Error(takenErr.message)
        const busyDays = new Set(((taken ?? []) as { show_date: string }[]).map(r => r.show_date))
        const free = dates.filter(d => !busyDays.has(d))
        if (free.length === 0) throw new Error('Every one of those dates already has a show.')
        let seriesId: string | null = null
        if (full && free.length > 1) {
          const { data: s, error: se } = await supabase.from('show_series').insert({
            name: name.trim(), repeat_unit: unit, repeat_every: every, repeat_weekdays: unit === 'week' ? weekdays : [],
            starts_on: free[0], ends_on: free[free.length - 1], created_by: user?.id ?? null,
          }).select('id').single()
          if (se) throw new Error(se.message)
          seriesId = (s as { id: string }).id
        }
        const { error } = await supabase.from('shows').insert(free.map(d => row(seriesShowName(name, d), d, seriesId)))
        if (error) {
          if (seriesId) await supabase.from('show_series').delete().eq('id', seriesId)
          throw new Error(error.message)
        }
        const skipped = dates.length - free.length
        onDone(`Created ${free.length} show${free.length === 1 ? '' : 's'}, ${shortDate(free[0])} to ${shortDate(free[free.length - 1])}.${skipped ? ` ${skipped} date${skipped === 1 ? '' : 's'} already had a show and ${skipped === 1 ? 'was' : 'were'} skipped.` : ''}`)
        return
      }

      // ── edit ──
      if (scope === 'later' && inSeries) {
        const { data, error } = await supabase.from('shows').select('id, show_date').eq('series_id', edit.series_id!).gte('show_date', edit.show_date)
        if (error) throw new Error(error.message)
        const targets = (data ?? []) as { id: string; show_date: string }[]
        const patch: Record<string, unknown> = {}
        if (full && iconTouched) patch.icon_url = icon
        if (full && plannedTouched) patch.planned_matches = plannedN
        const results = await Promise.all(targets.map(t =>
          supabase.from('shows').update({ ...patch, name: seriesShowName(seriesName, t.show_date) }).eq('id', t.id)))
        const failed = results.find(r => r.error)
        if (failed?.error) throw new Error(failed.error.message)
        onDone(`Updated ${targets.length} show${targets.length === 1 ? '' : 's'} from ${shortDate(edit.show_date)} on.`)
        return
      }
      const { error } = await supabase.from('shows').update({
        name: savedName, show_date: date, show_type: kind, ppv_name: kind === 'ppv' ? ppv.trim() : null, ...extras,
      }).eq('id', edit.id)
      if (error) throw new Error(error.message)
      onDone(`Saved “${savedName}”.`)
    } catch (e) {
      setErr((e as { message?: string })?.message ?? 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!edit) return
    setBusy(true); setErr(null)
    try {
      if (scope === 'later' && inSeries) {
        const { data, error } = await supabase.from('shows').select('id, matches(id)').eq('series_id', edit.series_id!).gte('show_date', edit.show_date)
        if (error) throw new Error(error.message)
        const rows = (data ?? []) as unknown as { id: string; matches: { id: string }[] | null }[]
        const empty = rows.filter(r => (r.matches?.length ?? 0) === 0).map(r => r.id)
        if (empty.length) {
          const { error: de } = await supabase.from('shows').delete().in('id', empty)
          if (de) throw new Error(de.message)
        }
        const kept = rows.length - empty.length
        onDone(`Deleted ${empty.length} show${empty.length === 1 ? '' : 's'}.${kept ? ` Kept ${kept} that already ha${kept === 1 ? 's' : 've'} matches booked.` : ''}`)
        return
      }
      const { error } = await supabase.from('shows').delete().eq('id', edit.id)
      if (error) throw new Error(error.message)
      onDone(`Deleted “${edit.name}”.`)
    } catch (e) {
      setErr((e as { message?: string })?.message ?? 'Delete failed')
      setConfirmDel(false)
    } finally {
      setBusy(false)
    }
  }

  function onKey(e: React.KeyboardEvent) { if (e.key === 'Escape' && !busy) { e.preventDefault(); onClose() } }

  const iconShown = iconPreview ?? iconUrl
  const laterScope = !!edit && inSeries && scope === 'later'

  return (
    <div className="pl-back">
      <div className="pl-dlg" role="dialog" aria-modal="true" aria-labelledby="pl-dlg-title" onKeyDown={onKey}>
        <div className="pl-dlg-head">
          <h2 id="pl-dlg-title">{edit ? 'Edit show' : `New show · ${shortDate(date || localToday())}`}</h2>
          <button type="button" className="pl-x" onClick={onClose} disabled={busy} aria-label="Close"><Icon name="close" size={18} className="ico" /></button>
        </div>

        <div className="pl-dlg-body">
          {edit && inSeries && (
            <fieldset className="pl-fs">
              <legend>Apply changes to</legend>
              <label><input type="radio" name="scope" checked={scope === 'one'} onChange={() => setScope('one')} /> This show only</label>
              <label><input type="radio" name="scope" checked={scope === 'later'} onChange={() => setScope('later')} /> This and all later shows in the series</label>
            </fieldset>
          )}

          {!laterScope && (
            <fieldset className="pl-fs">
              <legend>Type</legend>
              <div className="pl-seg" role="radiogroup" aria-label="Show type">
                {(['weekly', 'special', 'ppv'] as Kind[]).map(k => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
                    {k === 'weekly' ? (edit ? 'Regular' : 'Repeating') : k === 'special' ? 'Special event' : 'PPV'}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {kind === 'ppv' && !laterScope ? (
            <label className="pl-f">PPV name
              <input ref={firstField} value={ppv} onChange={e => setPpv(e.target.value)} placeholder="e.g. Banned Portal" maxLength={80} />
              <small>Saved as “{savedName}”.</small>
            </label>
          ) : (
            <label className="pl-f">{laterScope ? 'Series name' : repeating ? 'Show name' : `${eventLabel} name`}
              <input ref={firstField} value={laterScope ? seriesName : name} onChange={e => (laterScope ? setSeriesName(e.target.value) : setName(e.target.value))}
                placeholder={repeating ? 'e.g. DAW Warehouse LIVE' : 'e.g. Holiday Spectacular'} maxLength={80} />
              {repeating && <small>Each show is saved with its date, e.g. “{savedName}”.</small>}
              {laterScope && <small>Each show keeps its own date in the name.</small>}
            </label>
          )}

          {!laterScope && (
            <label className="pl-f">{repeating ? 'First show' : 'Date'}
              <input type="date" value={date} onChange={e => changeDate(e.target.value)} />
            </label>
          )}

          {repeating && (
            <fieldset className="pl-fs">
              <legend>Repeat</legend>
              <div className="pl-row">
                <label>Every <input type="number" min={1} max={52} value={every} onChange={e => setEvery(Math.max(1, Number(e.target.value) || 1))} className="pl-n" /></label>
                <select value={unit} onChange={e => setUnit(e.target.value as RepeatUnit)} aria-label="Repeat unit">
                  <option value="day">{every === 1 ? 'day' : 'days'}</option>
                  <option value="week">{every === 1 ? 'week' : 'weeks'}</option>
                  <option value="month">{every === 1 ? 'month' : 'months'}</option>
                </select>
              </div>
              {unit === 'week' && (
                <div className="pl-days" role="group" aria-label="Days of the week">
                  {DOW.map((d, i) => (
                    <button key={d} type="button" aria-pressed={weekdays.includes(i)} aria-label={DOW_LONG[i]} className={weekdays.includes(i) ? 'on' : ''} onClick={() => toggleDay(i)}>{d}</button>
                  ))}
                </div>
              )}
              {unit === 'month' && <small>Same day each month ({date ? Number(date.slice(8, 10)) : '?'}); shortened to the last day in short months.</small>}
              <label className="pl-f">Until
                <input type="date" value={until} min={date} onChange={e => { setUntil(e.target.value); setUntilTouched(true) }} />
              </label>
              <p className="pl-preview" role="status">
                {dates.length === 0 ? 'No dates with these settings'
                  : <>Creates <b>{dates.length}</b> show{dates.length === 1 ? '' : 's'}: {shortDate(dates[0])}{dates.length > 1 ? ` to ${shortDate(dates[dates.length - 1])}` : ''}.{capped && ` One batch is capped at ${MAX_OCCURRENCES}; add the rest afterward.`}</>}
                {!full && dates.length > 1 && ' (Not linked as a series until the database update is run.)'}
              </p>
            </fieldset>
          )}

          <div className="pl-two">
            {full && (
              <label className="pl-f">Planned matches
                <input type="number" min={0} max={40} value={planned} placeholder="not set" onChange={e => { setPlanned(e.target.value); setPlannedTouched(true) }} />
              </label>
            )}
            {full && (
              <div className="pl-f">Icon
                <div className="pl-icon">
                  {iconShown ? <img src={iconShown} alt="Show icon preview" /> : <img src="/dawlogo.png" alt="Default icon: the site logo" className="dflt" />}
                  <label className="pl-btn ghost">{iconShown ? 'Replace' : 'Upload'}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={e => { pickIcon(e.target.files?.[0] ?? null); e.target.value = '' }} />
                  </label>
                  {iconShown && <button type="button" className="pl-btn ghost" onClick={clearIcon}>Remove</button>}
                </div>
                <small>PNG, JPEG, WebP or GIF, up to 4 MB. With none, the site logo is used.</small>
              </div>
            )}
          </div>

          {edit && (
            <p className="pl-state">
              {matches} match{matches === 1 ? '' : 'es'} booked{edit.planned_matches != null ? ` of ${edit.planned_matches} planned` : ''} · {edit.matchcard_locked ? 'card committed' : 'card not committed'}
            </p>
          )}

          {err && <p className="pl-err" role="alert">{err}</p>}

          {confirmDel && edit && (
            <div className="pl-confirm" role="alertdialog" aria-label="Confirm delete">
              <p>{scope === 'later' && inSeries ? 'Delete this show and all later shows in the series? Shows that already have matches booked are kept.' : `Delete “${edit.name}”? This cannot be undone.`}</p>
              <button type="button" className="pl-btn red" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Yes, delete'}</button>
              <button type="button" className="pl-btn ghost" onClick={() => setConfirmDel(false)} disabled={busy}>Keep it</button>
            </div>
          )}
        </div>

        <div className="pl-dlg-foot">
          {edit && (
            <>
              <button type="button" className="pl-btn" onClick={() => onOpen('booker', edit.id)} disabled={busy}>Open in Show Booker</button>
              <button type="button" className="pl-btn ghost" onClick={() => onOpen('classic', edit.id)} disabled={busy}>Classic Booker</button>
              <button type="button" className="pl-btn ghost danger" onClick={() => setConfirmDel(true)}
                disabled={busy || (matches > 0 && !(scope === 'later' && inSeries))}
                title={matches > 0 && !(scope === 'later' && inSeries) ? 'This show has matches booked. Remove them in the booker first.' : undefined}>Delete</button>
            </>
          )}
          <span className="sp" />
          <button type="button" className="pl-btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="pl-btn gold" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : edit ? 'Save changes' : repeating && dates.length > 1 ? `Create ${dates.length} shows` : 'Create show'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ── Styles (square, 1px edges, gold for the one main action; see DESIGN.md) ── */

const CSS = `
.pl-root{color:var(--text-strong,#fff);font-variant-numeric:tabular-nums}
:where(.pl-root,.pl-dlg) button{color:inherit;font-family:inherit}
.pl-head{display:flex;flex-wrap:wrap;align-items:center;gap:0.75rem 1.5rem;margin-bottom:1rem}
.pl-head h1{font-family:var(--font-display);font-weight:400;font-size:2rem;text-transform:uppercase}
.pl-beta{font-family:var(--font-meta);font-size:.7rem;letter-spacing:.08em;padding:0 0.25rem;border:1px solid var(--gold);color:var(--gold);text-transform:uppercase;vertical-align:middle;cursor:help}
.pl-nav{display:flex;align-items:center;gap:0.5rem;margin-left:auto;flex-wrap:wrap}
.pl-nav h2{font-family:var(--font-meta);font-size:.95rem;min-width:9.5rem;text-align:center}
.pl-btn{display:inline-flex;align-items:center;justify-content:center;padding:0.5rem 1rem;background:var(--purple);border:1px solid var(--purple-hot);font-family:var(--font-meta);font-size:.76rem;font-weight:700;letter-spacing:.05em;cursor:var(--cursor-pointer);color:#fff}
.pl-btn.ghost{background:transparent;border-color:var(--border);color:var(--text-muted)}
.pl-btn.ghost:hover{border-color:var(--purple);color:var(--text-strong)}
.pl-btn.gold{background:var(--gold);border-color:var(--gold);color:#000}
.pl-btn.red{background:var(--accent-red);border-color:var(--accent-red);color:#fff}
.pl-btn.danger{color:var(--accent-red)}
.pl-btn:disabled{opacity:.45;cursor:not-allowed}
.pl-btn:focus-visible,.pl-num:focus-visible,.pl-chip:focus-visible,.pl-x:focus-visible,.pl-seg button:focus-visible,.pl-days button:focus-visible,.pl-link:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.pl-banner{font-family:var(--font-meta);font-size:.8rem;padding:0.5rem 0.75rem;border:1px solid var(--gold);color:var(--text);margin-bottom:0.75rem;line-height:1.5}
.pl-banner.bad{border-color:var(--accent-red)}
.pl-banner.ok{border-color:var(--shell-ok)}
.pl-link{background:none;border:0;text-decoration:underline;cursor:var(--cursor-pointer);color:var(--purple-hot);font-size:inherit}
.pl-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:1px;background:var(--border);border:1px solid var(--border)}
.pl-dow{background:var(--surface);padding:0.5rem 0.5rem;font-family:var(--font-meta);font-size:.74rem;font-weight:700;color:var(--text-dim);letter-spacing:.05em}
.pl-day{background:var(--surface);min-height:104px;padding:0.25rem;display:flex;flex-direction:column;gap:4px;cursor:var(--cursor-pointer)}
.pl-day:hover{background:var(--surface-2)}
.pl-day.out{background:var(--bg-mid);}
.pl-day.out .pl-num{color:var(--text-dim);opacity:.7}
.pl-day.today{outline:2px solid var(--shell-today);outline-offset:-2px}
.pl-num{align-self:flex-start;background:none;border:0;font-family:var(--font-meta);font-size:.8rem;font-weight:700;padding:0.125rem 0.25rem;cursor:var(--cursor-pointer)}
.pl-chip{display:flex;align-items:center;gap:0.25rem;width:100%;text-align:left;padding:0.25rem 0.25rem;border:1px solid transparent;background:var(--purple);font-family:var(--font-meta);font-size:.72rem;color:#fff;cursor:var(--cursor-pointer);min-width:0}
.pl-chip.ppv{background:var(--shell-ppv)}
.pl-chip.special{background:var(--shell-special)}
.pl-chip.skip{background:var(--surface-3);color:var(--text-muted)}
.pl-chip:hover{border-color:#fff}
.pl-chip img{width:18px;height:18px;object-fit:cover;flex:none}
.pl-chip img.dflt,.pl-icon img.dflt{object-fit:contain;background:var(--surface-3)}
.pl-chip .nm{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pl-chip .ct{flex:none;font-weight:700;opacity:.9}
.pl-legend{font-family:var(--font-meta);font-size:.76rem;color:var(--text-dim);margin-top:0.75rem;display:flex;flex-wrap:wrap;gap:0.25rem 0.75rem;align-items:center}
.pl-legend .k{width:.7rem;height:.7rem;display:inline-block;background:var(--purple)}
.pl-legend .k.ppv{background:var(--shell-ppv)}.pl-legend .k.special{background:var(--shell-special)}.pl-legend .k.skip{background:var(--surface-3)}
.pl-back{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.72);display:flex;justify-content:center;align-items:flex-start;padding:5vh 1rem;overflow-y:auto}
.pl-dlg{width:min(560px,100%);background:var(--bg-mid);border:1px solid var(--border-hot);color:var(--text-strong)}
.pl-dlg-head{display:flex;align-items:center;justify-content:space-between;padding:0.75rem 1rem;border-bottom:1px solid var(--border)}
.pl-dlg-head h2{font-family:var(--font-display);font-weight:400;font-size:1.4rem;text-transform:uppercase}
.pl-x{background:none;border:0;font-size:1.6rem;line-height:1;padding:0 0.5rem;cursor:var(--cursor-pointer)}
.pl-dlg-body{padding:1rem;display:flex;flex-direction:column;gap:1rem}
.pl-dlg-foot{display:flex;flex-wrap:wrap;gap:0.5rem;padding:0.75rem 1rem;border-top:1px solid var(--border)}
.pl-dlg-foot .sp{flex:1}
.pl-f{display:flex;flex-direction:column;gap:0.25rem;font-family:var(--font-meta);font-size:.78rem;font-weight:700;color:var(--text-muted)}
.pl-f small,.pl-fs small{font-weight:400;color:var(--text-dim);font-size:.74rem}
.pl-dlg input:not([type=radio]):not([type=checkbox]),.pl-dlg select{background:var(--surface);color:var(--text-strong);border:1px solid var(--border);padding:0.5rem 0.5rem;font-family:var(--font-meta);font-size:.84rem}
.pl-dlg input::placeholder{color:var(--text-dim)}
.pl-dlg select option{background:var(--surface-2);color:var(--text-strong)}
.pl-dlg input:focus-visible,.pl-dlg select:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.pl-fs{border:1px solid var(--border);padding:0.75rem 0.75rem;display:flex;flex-direction:column;gap:0.5rem;font-family:var(--font-meta);font-size:.8rem}
.pl-fs legend{padding:0 0.5rem;font-size:.74rem;font-weight:700;color:var(--text-dim)}
.pl-fs label{display:flex;align-items:center;gap:0.5rem;cursor:var(--cursor-pointer)}
.pl-fs label.pl-f{flex-direction:column;align-items:stretch;gap:0.25rem;cursor:auto}
.pl-seg{display:flex}
.pl-seg button{flex:1;padding:0.5rem 0.5rem;background:var(--surface);border:1px solid var(--border);font-family:var(--font-meta);font-size:.78rem;font-weight:700;cursor:var(--cursor-pointer);color:var(--text-muted)}
.pl-seg button+button{border-left:0}
.pl-seg button.on{background:var(--purple);border-color:var(--purple-hot);color:#fff}
.pl-row{display:flex;align-items:center;gap:0.5rem}
.pl-n{width:4.5rem}
.pl-days{display:flex;gap:0.25rem;flex-wrap:wrap}
.pl-days button{width:2.9rem;padding:0.5rem 0;background:var(--surface);border:1px solid var(--border);font-family:var(--font-meta);font-size:.74rem;font-weight:700;cursor:var(--cursor-pointer);color:var(--text-muted)}
.pl-days button.on{background:var(--purple);border-color:var(--purple-hot);color:#fff}
.pl-preview{font-family:var(--font-meta);font-size:.8rem;color:var(--text);line-height:1.5}
.pl-two{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
.pl-icon{display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap}
.pl-icon img{width:44px;height:44px;object-fit:cover;border:1px solid var(--border)}
.pl-icon .none{width:44px;height:44px;border:1px dashed var(--border);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:400;color:var(--text-dim)}
.pl-state{font-family:var(--font-meta);font-size:.78rem;color:var(--text-dim)}
.pl-err{font-family:var(--font-meta);font-size:.8rem;color:var(--accent-red);border:1px solid var(--accent-red);padding:0.5rem 0.75rem}
.pl-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;border:1px solid var(--accent-red);padding:0.75rem;font-family:var(--font-meta);font-size:.8rem}
.pl-confirm p{flex-basis:100%}
@media (max-width:700px){.pl-day{min-height:72px}.pl-chip .nm{display:none}.pl-two{grid-template-columns:1fr}}
`
