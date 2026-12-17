'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { replaceMatches } from '@/lib/replace-matches'
import { bySide, sideNumbers } from '@/lib/results'
import { insertParticipant } from '@/lib/participants'
import { MATCH_TYPES, STIP_COLORS, getParticipantsPerSide } from '@/lib/match-format'

/* ── Types ──────────────────────────────────────────── */

interface ScheduledShow {
  id: string; name: string; show_date: string; show_type: string
  ppv_name: string | null; status: string; match_count: number
  stream_url: string | null; matchcard_locked: boolean
}

interface BookerRosterEntry {
  id: string; name: string; isChamp: boolean; champTitle: string | null
  role: string | null; injured: boolean
  brand: string | null; gender: string | null; division: string | null
}
interface BookerTitle { id: string; name: string }
interface BookerFaction { id: string; name: string; members: { id: string; name: string }[] }
interface BookerParticipant { type: 'roster' | 'writein'; wrestlerId: string | null; name: string }
interface BookerSlot {
  id: number; matchType: string; matchSize: number
  scheme: 'Match' | 'Promo' | 'Write-In'
  writeInHasType: boolean
  hasStipulation: boolean; stipTags: string[]; stipText: string
  isTitleMatch: boolean; titleId: string
  participants: BookerParticipant[]; isMainEvent: boolean; sideNames: string[]; sideFactionIds: (string | null)[]
}

/* ── Constants ──────────────────────────────────────── */

const STIP_TAGS   = ['Extreme', 'Weapons', 'Steel Cage', 'Falls Count Anywhere', 'No Holds Barred', 'Iron Man', 'Ladder', 'TLC', 'Table', 'No DQ', 'Elimination Chamber', 'Hardcore', 'Ambulance', 'War Games', 'Casket']
const STIP_TAG_SET = new Set(STIP_TAGS)

/* ── Helpers ─────────────────────────────────────────── */

function defaultMatchSize(matchType: string): number {
  if (matchType === 'Tag Team') return 4
  if (matchType === 'Battle Royal') return 8
  if (matchType === 'Royal Rumble') return 30
  return 0
}

function participantCount(matchType: string, matchSize?: number): number {
  switch (matchType) {
    case 'Tag Team':      return matchSize === 8 ? 8 : matchSize === 6 ? 6 : 4
    case '2v2v2':         return 6
    case '2v2v2v2':       return 8
    case 'Triple Threat': return 3
    case 'Fatal 4-Way':   return 4
    case 'Gauntlet':      return 6
    case 'Battle Royal':  return matchSize ?? 8
    case 'Royal Rumble':  return matchSize ?? 30
    case 'Handicap':      return 3
    default:              return 2
  }
}

function buildSideGroups(participants: BookerParticipant[], matchType: string, matchSize?: number) {
  const perSide = getParticipantsPerSide(matchType, matchSize)
  let idx = 0
  return perSide.map(n => { const s = { side: participants.slice(idx, idx + n), startIdx: idx }; idx += n; return s })
}

function emptyParticipant(): BookerParticipant { return { type: 'roster', wrestlerId: null, name: '' } }

function makeBookerSlots(count: number): BookerSlot[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1, matchType: 'Singles', matchSize: 8,
    scheme: 'Match' as const, writeInHasType: false,
    hasStipulation: false, stipTags: [], stipText: '',
    isTitleMatch: false, titleId: '',
    participants: [emptyParticipant(), emptyParticipant()],
    isMainEvent: i === count - 1, sideNames: ['', ''], sideFactionIds: [null, null],
  }))
}

function parseStipulation(stip: string | null): { hasStipulation: boolean; stipTags: string[]; stipText: string } {
  if (!stip) return { hasStipulation: false, stipTags: [], stipText: '' }
  const parts = stip.split(', ').map(s => s.trim()).filter(Boolean)
  const tags   = parts.filter(p => STIP_TAG_SET.has(p))
  const custom = parts.filter(p => !STIP_TAG_SET.has(p)).join(', ')
  return { hasStipulation: true, stipTags: tags, stipText: custom }
}

function buildStipulationString(slot: BookerSlot): string | null {
  if (!slot.hasStipulation) return null
  const parts = [...slot.stipTags, ...(slot.stipText.trim() ? [slot.stipText.trim()] : [])]
  return parts.length > 0 ? parts.join(', ') : null
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function nextFridayAfter(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  d.setDate(d.getDate() + 1)
  while (d.getDay() !== 5) d.setDate(d.getDate() + 1)
  return toDateStr(d)
}

function formatShowDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}

/* ── Booker Modal ─────────────────────────────────────── */

function BookerModal({
  show, roster, titles, factions, onClose, onSaved,
}: {
  show: ScheduledShow
  roster: BookerRosterEntry[]
  titles: BookerTitle[]
  factions: BookerFaction[]
  onClose: () => void
  onSaved: (showId: string, matchCount: number, locked: boolean) => void
}) {
  const initialSlotCount = show.show_type === 'ppv' ? 12 : 9
  const [slotCount, setSlotCount]           = useState(initialSlotCount)
  const [slots, setSlots]                   = useState<BookerSlot[]>(makeBookerSlots(initialSlotCount))
  const [selectedSlot, setSelectedSlot]     = useState<number | null>(null)
  const [sidebarTab, setSidebarTab]         = useState<'roster' | 'factions'>('roster')
  const [search, setSearch]                 = useState('')
  const [filterBrand, setFilterBrand]       = useState('')
  const [filterGender, setFilterGender]     = useState('')
  const [filterDivision, setFilterDivision] = useState('')
  const [showWriteIn, setShowWriteIn]       = useState(false)
  const [writeInName, setWriteInName]       = useState('')
  const [loading, setLoading]               = useState(true)
  const [locked, setLocked]                 = useState(show.matchcard_locked)
  // Snapshot of slots taken when an admin reopens a committed card for editing; null = not editing
  const [editSnapshot, setEditSnapshot]     = useState<{ slots: BookerSlot[]; slotCount: number } | null>(null)
  const readOnly = locked && !editSnapshot
  const [saving, setSaving]                 = useState(false)
  const [committing, setCommitting]         = useState(false)
  const [saveError, setSaveError]           = useState<string | null>(null)
  const [saveDone, setSaveDone]             = useState(false)
  const [copied, setCopied]                 = useState(false)
  const [factionPickerOpen, setFactionPickerOpen] = useState<string | null>(null)
  const [checkedMemberIds, setCheckedMemberIds]   = useState<Set<string>>(new Set())
  const [dragSlotId, setDragSlotId]               = useState<number | null>(null)
  const [dragOverSlotId, setDragOverSlotId]       = useState<number | null>(null)

  // Auto-switch sidebar to Factions when a tag-type slot is selected; reset picker on change
  useEffect(() => {
    setFactionPickerOpen(null)
    setCheckedMemberIds(new Set())
    if (selectedSlot === null) return
    const slot = slots.find(s => s.id === selectedSlot)
    if (slot && ['Tag Team', 'Handicap', '2v2v2', '2v2v2v2'].includes(slot.matchType)) setSidebarTab('factions')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSlot])

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('matches')
        .select('id, match_number, match_type, scheme, stipulation, is_title_match, title_id, match_participants(*, wrestlers(name))')
        .eq('show_id', show.id)
        .order('match_number')

      if (data && data.length > 0) {
        const maxNum    = Math.max(...data.map((m: any) => m.match_number))
        const finalCount = Math.min(20, Math.max(data.length, initialSlotCount))
        const loaded: BookerSlot[] = data.map((m: any) => {
          const allMPs      = bySide<any>(m.match_participants ?? [])
          const wrestlerMPs = allMPs.filter((mp: any) => mp.wrestler_id || mp.write_in_name)
          const factionMPs  = allMPs.filter((mp: any) => mp.team_id && !mp.wrestler_id && !mp.write_in_name)
          const rawSize = wrestlerMPs.length
          const sided = wrestlerMPs.some((mp: any) => mp.side)
          const bigSide = [1, 2].some(n => wrestlerMPs.filter((mp: any) => mp.side === n).length > 2)
          const ms = m.match_type === 'Battle Royal'
            ? Math.max(8, rawSize)
            : m.match_type === 'Royal Rumble'
            ? Math.max(30, rawSize)
            : m.match_type === 'Tag Team'
            ? (rawSize >= 8 || wrestlerMPs.some((mp: any) => mp.side && wrestlerMPs.filter((o: any) => o.side === mp.side).length > 3) ? 8 : rawSize === 6 || bigSide ? 6 : 4)
            : 0
          const count   = participantCount(m.match_type, ms || undefined)
          const toSlot = (mp: any): BookerParticipant => ({
            type: mp.wrestler_id ? 'roster' as const : 'writein' as const,
            wrestlerId: mp.wrestler_id ?? null,
            name: mp.wrestlers?.name ?? mp.write_in_name ?? '',
          })
          // With stored sides, an empty spot stays on its own side instead of closing up
          const filled: BookerParticipant[] = sided
            ? getParticipantsPerSide(m.match_type, ms || undefined).flatMap((size, i) => {
                const team = wrestlerMPs.filter((mp: any) => mp.side === i + 1).map(toSlot)
                while (team.length < size) team.push(emptyParticipant())
                return team
              }).concat(wrestlerMPs.filter((mp: any) => !mp.side).map(toSlot))
            : wrestlerMPs.map(toSlot)
          while (filled.length < count) filled.push(emptyParticipant())
          const perSide = getParticipantsPerSide(m.match_type, ms || undefined)
          const sideFactionIds: (string | null)[] = Array(perSide.length).fill(null)
          if (factionMPs.length > 0) {
            const groups = buildSideGroups(filled, m.match_type, ms || undefined)
            for (const fmp of factionMPs) {
              const faction = factions.find(f => f.id === fmp.team_id)
              if (!faction) continue
              if (fmp.side) { sideFactionIds[fmp.side - 1] = fmp.team_id; continue }
              const memberIds = new Set(faction.members.map((mem: { id: string }) => mem.id))
              for (let si = 0; si < groups.length; si++) {
                if (groups[si].side.some(p => p.wrestlerId && memberIds.has(p.wrestlerId))) {
                  sideFactionIds[si] = fmp.team_id; break
                }
              }
            }
          }
          const stip = parseStipulation(m.stipulation)
          return {
            id: m.match_number, matchType: m.match_type,
            scheme: (m.scheme ?? 'Match') as 'Match' | 'Promo' | 'Write-In',
            writeInHasType: m.scheme === 'Write-In' && !!m.match_type && m.match_type !== 'Singles',
            matchSize: ms || defaultMatchSize(m.match_type) || 8,
            hasStipulation: stip.hasStipulation, stipTags: stip.stipTags, stipText: stip.stipText,
            isTitleMatch: m.is_title_match, titleId: m.title_id ?? '',
            isMainEvent: m.match_number === maxNum, participants: filled,
            sideNames: perSide.map((_, sideIdx) => {
              const fid = sideFactionIds[sideIdx]
              return fid ? (factions.find(f => f.id === fid)?.name ?? '') : ''
            }),
            sideFactionIds,
          }
        })
        const padded = [...loaded]
        while (padded.length < finalCount) {
          const next = padded.length + 1
          padded.push({ id: next, matchType: 'Singles', matchSize: 8, scheme: 'Match' as const, writeInHasType: false, hasStipulation: false, stipTags: [], stipText: '', isTitleMatch: false, titleId: '', participants: [emptyParticipant(), emptyParticipant()], isMainEvent: false, sideNames: ['', ''], sideFactionIds: [null, null] })
        }
        padded[padded.length - 1].isMainEvent = true
        setSlotCount(finalCount)
        setSlots(padded)
      }
      setLoading(false)
    }
    load()
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show.id, initialSlotCount, onClose])

  function assignRosterWrestler(entry: BookerRosterEntry) {
    if (selectedSlot === null) return
    setSlots(prev => prev.map(s => {
      if (s.id !== selectedSlot) return s
      if (s.participants.some(p => p.type === 'roster' && p.wrestlerId === entry.id)) return s
      const count = participantCount(s.matchType, s.matchSize)
      const parts = [...s.participants]
      const emptyIdx = parts.slice(0, count).findIndex(p => !p.name)
      if (emptyIdx === -1) return s
      parts[emptyIdx] = { type: 'roster', wrestlerId: entry.id, name: entry.name }
      return { ...s, participants: parts }
    }))
  }

  function assignFactionMembers(faction: BookerFaction) {
    if (selectedSlot === null) return
    setSlots(prev => prev.map(s => {
      if (s.id !== selectedSlot) return s
      const count = participantCount(s.matchType, s.matchSize)
      const parts = [...s.participants]
      for (const member of faction.members) {
        if (parts.some(p => p.type === 'roster' && p.wrestlerId === member.id)) continue
        const emptyIdx = parts.slice(0, count).findIndex(p => !p.name)
        if (emptyIdx === -1) break
        parts[emptyIdx] = { type: 'roster', wrestlerId: member.id, name: member.name }
      }
      return { ...s, participants: parts }
    }))
  }

  function addWriteIn() {
    if (!writeInName.trim() || selectedSlot === null) return
    setSlots(prev => prev.map(s => {
      if (s.id !== selectedSlot) return s
      const count = participantCount(s.matchType, s.matchSize)
      const parts = [...s.participants]
      const emptyIdx = parts.slice(0, count).findIndex(p => !p.name)
      if (emptyIdx === -1) return s
      parts[emptyIdx] = { type: 'writein', wrestlerId: null, name: writeInName.trim() }
      return { ...s, participants: parts }
    }))
    setWriteInName('')
  }

  function addCheckedFactionMembers() {
    if (selectedSlot === null) return
    const allMembers = factions.flatMap(f => f.members)
    setSlots(prev => prev.map(s => {
      if (s.id !== selectedSlot) return s
      const count = participantCount(s.matchType, s.matchSize)
      const parts = [...s.participants]
      for (const memberId of checkedMemberIds) {
        if (parts.some(p => p.type === 'roster' && p.wrestlerId === memberId)) continue
        const emptyIdx = parts.slice(0, count).findIndex(p => !p.name)
        if (emptyIdx === -1) break
        const member = allMembers.find(m => m.id === memberId)
        if (!member) continue
        parts[emptyIdx] = { type: 'roster', wrestlerId: member.id, name: member.name }
      }
      return { ...s, participants: parts }
    }))
    setCheckedMemberIds(new Set())
    setFactionPickerOpen(null)
  }

  function removeParticipant(slotId: number, idx: number) {
    setSlots(prev => prev.map(s => {
      if (s.id !== slotId) return s
      const parts = [...s.participants]
      parts[idx] = emptyParticipant()
      return { ...s, participants: parts }
    }))
  }

  function updateSideName(slotId: number, sideIdx: number, name: string) {
    setSlots(prev => prev.map(s => {
      if (s.id !== slotId) return s
      const sideNames = [...s.sideNames]
      sideNames[sideIdx] = name
      return { ...s, sideNames }
    }))
  }

  function updateSideFaction(slotId: number, sideIdx: number, factionId: string | null) {
    setSlots(prev => prev.map(s => {
      if (s.id !== slotId) return s
      const sideFactionIds = [...(s.sideFactionIds ?? [])]
      sideFactionIds[sideIdx] = factionId
      const sideNames = [...s.sideNames]
      sideNames[sideIdx] = factionId ? (factions.find(f => f.id === factionId)?.name ?? '') : ''
      return { ...s, sideFactionIds, sideNames }
    }))
  }

  function updateSlotField(id: number, key: keyof BookerSlot, value: unknown) {
    setSlots(prev => prev.map(s => {
      if (s.id !== id) return s
      const updated = { ...s, [key]: value }
      if (key === 'matchType') {
        const newSize = defaultMatchSize(value as string) || 8
        updated.matchSize = newSize
        const count = participantCount(value as string, newSize)
        const perSide = getParticipantsPerSide(value as string, newSize)
        const existing = s.participants.slice(0, count)
        while (existing.length < count) existing.push(emptyParticipant())
        updated.participants = existing
        updated.sideNames = Array(perSide.length).fill('')
        updated.sideFactionIds = Array(perSide.length).fill(null)
      }
      if (key === 'matchSize') {
        const count = participantCount(s.matchType, value as number)
        const perSide = getParticipantsPerSide(s.matchType, value as number)
        const existing = s.participants.slice(0, count)
        while (existing.length < count) existing.push(emptyParticipant())
        updated.participants = existing
        updated.sideNames = Array(perSide.length).fill('')
        updated.sideFactionIds = Array(perSide.length).fill(null)
      }
      return updated
    }))
  }

  function moveSlot(fromId: number, toId: number) {
    if (fromId === toId) return
    setSlots(prev => {
      const fromIdx = prev.findIndex(s => s.id === fromId)
      const toIdx   = prev.findIndex(s => s.id === toId)
      if (fromIdx === -1 || toIdx === -1) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next.map((s, i) => ({ ...s, id: i + 1, isMainEvent: i === next.length - 1 }))
    })
  }

  function toggleStipTag(slotId: number, tag: string) {
    setSlots(prev => prev.map(s => {
      if (s.id !== slotId) return s
      const tags = s.stipTags.includes(tag) ? s.stipTags.filter(t => t !== tag) : [...s.stipTags, tag]
      return { ...s, stipTags: tags }
    }))
  }

  function changeSlotCount(n: number) {
    setSlotCount(n)
    setSlots(prev => {
      const next = prev.slice(0, n)
      while (next.length < n) {
        const id = next.length + 1
        next.push({ id, matchType: 'Singles', matchSize: 8, scheme: 'Match' as const, writeInHasType: false, hasStipulation: false, stipTags: [], stipText: '', isTitleMatch: false, titleId: '', participants: [emptyParticipant(), emptyParticipant()], isMainEvent: false, sideNames: ['', ''], sideFactionIds: [null, null] })
      }
      next.forEach((s, i) => { s.isMainEvent = i === n - 1 })
      return next
    })
  }

  async function doSaveMatchcard(): Promise<number> {
    let savedCount = 0
    await replaceMatches(supabase, show.id, async () => { savedCount = await writeMatchcard() })
    return savedCount
  }

  async function writeMatchcard(): Promise<number> {
    let savedCount = 0
    for (const slot of slots) {
      const count  = participantCount(slot.matchType, slot.matchSize)
      const numbers = sideNumbers(slot.matchType, count) // by position, before empty spots are dropped
      const filled = slot.participants.slice(0, count).map((p, i) => ({ ...p, side: numbers[i] })).filter(p => p.name)
      const stipStr = buildStipulationString(slot)
      const { data: matchData, error: matchErr } = await supabase
        .from('matches')
        .insert({
          show_id: show.id, match_number: slot.id, match_type: slot.matchType,
          scheme: slot.scheme,
          stipulation: stipStr,
          is_title_match: slot.isTitleMatch,
          title_id: slot.isTitleMatch && slot.titleId ? slot.titleId : null,
          is_mitb: false, mitb_cashin: false, is_draw: false,
        })
        .select('id').single()
      if (matchErr) throw matchErr
      const matchId = matchData.id
      for (const p of filled) {
        const { error: mpErr } = await insertParticipant(supabase, {
          match_id: matchId,
          wrestler_id: p.type === 'roster' ? p.wrestlerId : null,
          team_id: null,
          write_in_name: p.type === 'writein' ? p.name : null,
          result: 'loser',
          side: p.side,
        })
        if (mpErr) throw mpErr
      }
      const perSide = getParticipantsPerSide(slot.matchType, slot.matchSize)
      for (let si = 0; si < perSide.length; si++) {
        const factionId = slot.sideFactionIds?.[si]
        if (!factionId) continue
        const { error: fpErr } = await insertParticipant(supabase, {
          match_id: matchId, wrestler_id: null, team_id: factionId, write_in_name: null, result: 'loser', side: si + 1,
        })
        if (fpErr) throw fpErr
      }
      if (filled.length > 0) savedCount++
    }
    return savedCount
  }

  async function saveMatchcard() {
    if (locked) return
    setSaving(true); setSaveError(null); setSaveDone(false)
    try {
      const savedCount = await doSaveMatchcard()
      setSaveDone(true)
      onSaved(show.id, savedCount, false)
    } catch (e: any) {
      setSaveError(e?.message ?? 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function commitMatchcard() {
    setCommitting(true); setSaveError(null); setSaveDone(false)
    try {
      const savedCount = await doSaveMatchcard()
      const { error } = await supabase.from('shows').update({ matchcard_locked: true }).eq('id', show.id)
      if (error) throw error
      setLocked(true)
      setEditSnapshot(null)
      onSaved(show.id, savedCount, true)
    } catch (e: any) {
      setSaveError(e?.message ?? 'Commit failed')
    } finally {
      setCommitting(false)
    }
  }

  function startEditingCommitted() {
    setEditSnapshot({ slots: slots.map(s => ({ ...s, participants: [...s.participants] })), slotCount })
    setSaveError(null)
  }

  function cancelEditingCommitted() {
    if (editSnapshot) { setSlots(editSnapshot.slots); setSlotCount(editSnapshot.slotCount) }
    setEditSnapshot(null)
    setSelectedSlot(null)
    setSaveError(null)
  }

  function exportToDiscord() {
    const header = show.show_type === 'ppv' && show.ppv_name
      ? `**DAW ${show.ppv_name.toUpperCase()} — MATCH CARD**`
      : `**DAW WEEKLY — MATCH CARD**`
    const lines = [
      header, `📅 ${formatShowDate(show.show_date)}`, '```',
      ...slots.map(s => {
        const prefix = s.isMainEvent ? '★ MAIN EVENT — ' : `Match ${s.id} — `
        if (s.scheme === 'Promo') return `${prefix}PROMO SEGMENT`
        if (s.scheme === 'Write-In') return `${prefix}TBA`
        const names = buildSideGroups(s.participants, s.matchType, s.matchSize)
          .map(({ side }, sideIdx) => {
            const faction = s.sideNames[sideIdx]?.trim()
            return faction || side.filter(p => p.name).map(p => p.name).join(' & ')
          }).join(' vs ')
        const stipStr = buildStipulationString(s)
        const extra   = [s.matchType !== 'Singles' ? s.matchType : '', stipStr ?? '', s.isTitleMatch ? 'TITLE' : ''].filter(Boolean).join(' · ')
        return `${prefix}${names || 'TBA'}${extra ? ` (${extra})` : ''}`
      }),
      '```',
    ]
    navigator.clipboard.writeText(lines.join('\n'))
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }

  const allBrands    = [...new Set(roster.map(w => w.brand).filter(Boolean) as string[])].sort()
  const allGenders   = [...new Set(roster.map(w => w.gender).filter(Boolean) as string[])].sort()
  const allDivisions = [...new Set(roster.map(w => w.division).filter(Boolean) as string[])].sort()

  const filteredRoster = roster.filter(w =>
    w.name.toLowerCase().includes(search.toLowerCase()) &&
    (!filterBrand    || w.brand    === filterBrand) &&
    (!filterGender   || w.gender   === filterGender) &&
    (!filterDivision || w.division === filterDivision)
  )

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 9000, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '1.5rem', overflowY: 'auto' }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', width: '100%', maxWidth: 1100, position: 'relative', marginTop: '1rem', marginBottom: '1rem' }}
      >
        {/* Modal header */}
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button
              onClick={onClose}
              style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-dim)', padding: '0.35rem 0.75rem', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', flexShrink: 0, whiteSpace: 'nowrap' }}
              onMouseEnter={e => { const el = e.currentTarget; el.style.borderColor = 'var(--purple)'; el.style.color = 'var(--purple-hot)' }}
              onMouseLeave={e => { const el = e.currentTarget; el.style.borderColor = 'var(--border)'; el.style.color = 'var(--text-dim)' }}
            >← Back to Schedule</button>
            <div>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: show.show_type === 'ppv' ? 'var(--gold)' : 'var(--purple-hot)', letterSpacing: '0.25em', fontWeight: 700, marginBottom: '0.2rem' }}>
                {show.show_type === 'ppv' ? '★ PPV' : 'WEEKLY'}
              </p>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1 }}>
                {show.ppv_name ?? show.name}
              </h2>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--text-dim)', letterSpacing: '0.12em', marginTop: '0.2rem' }}>
                {formatShowDate(show.show_date)}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={exportToDiscord} className="btn" style={{ padding: '0.55rem 1rem', fontSize: '0.65rem' }}>
              {copied ? '✓ Copied!' : '📋 Discord'}
            </button>
            {readOnly ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', background: 'rgba(0,200,100,0.1)', border: '1px solid #00c864' }}>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: '#00c864', fontWeight: 700, letterSpacing: '0.1em' }}>✓ MATCHCARD COMMITTED</span>
                </div>
                <button onClick={startEditingCommitted} className="btn" style={{ padding: '0.55rem 1.1rem', fontSize: '0.65rem' }}>
                  ✎ Edit Matchcard
                </button>
              </>
            ) : locked ? (
              <>
                {/* Editing an already-committed card: changes save straight to the live card */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.5rem', color: 'var(--text-dim)', letterSpacing: '0.15em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Slots</span>
                  <input type="range" min={9} max={20} value={slotCount}
                    onChange={e => changeSlotCount(Number(e.target.value))}
                    style={{ width: 80, accentColor: 'var(--purple)', cursor: 'var(--cursor-pointer)' }} />
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--purple-hot)', fontWeight: 700, minWidth: 20, textAlign: 'center' }}>{slotCount}</span>
                </div>
                <button onClick={cancelEditingCommitted} disabled={committing} className="btn" style={{ padding: '0.55rem 1.1rem', fontSize: '0.65rem' }}>
                  Cancel
                </button>
                <button onClick={commitMatchcard} disabled={committing} className="btn btn-primary" style={{ padding: '0.55rem 1.1rem', fontSize: '0.65rem' }}>
                  {committing ? 'Saving…' : 'Save Changes'}
                </button>
              </>
            ) : (
              <>
                {/* Slot count slider */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.5rem', color: 'var(--text-dim)', letterSpacing: '0.15em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Slots</span>
                  <input type="range" min={9} max={20} value={slotCount}
                    onChange={e => changeSlotCount(Number(e.target.value))}
                    style={{ width: 80, accentColor: 'var(--purple)', cursor: 'var(--cursor-pointer)' }} />
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--purple-hot)', fontWeight: 700, minWidth: 20, textAlign: 'center' }}>{slotCount}</span>
                </div>
                <button onClick={saveMatchcard} disabled={saving || committing || saveDone} className="btn" style={{ padding: '0.55rem 1.1rem', fontSize: '0.65rem' }}>
                  {saving ? 'Saving…' : saveDone ? '✓ Draft Saved' : 'Save Draft'}
                </button>
                <button onClick={commitMatchcard} disabled={saving || committing} className="btn btn-primary" style={{ padding: '0.55rem 1.1rem', fontSize: '0.65rem' }}>
                  {committing ? 'Committing…' : 'Commit Matchcard'}
                </button>
              </>
            )}
          </div>
        </div>

        {saveError && <div style={{ margin: '0.75rem 1.5rem 0', padding: '0.6rem 1rem', background: 'rgba(255,51,85,0.1)', border: '1px solid var(--accent-red)', color: 'var(--accent-red)', fontFamily: 'var(--font-meta)', fontSize: '0.68rem', letterSpacing: '0.08em' }}>✕ {saveError}</div>}
        {saveDone  && <div style={{ margin: '0.75rem 1.5rem 0', padding: '0.6rem 1rem', background: 'rgba(0,200,100,0.1)', border: '1px solid #00c864', color: '#00c864', fontFamily: 'var(--font-meta)', fontSize: '0.68rem', letterSpacing: '0.08em' }}>✓ Draft saved.</div>}

        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.2em' }}>Loading…</div>
        ) : readOnly ? (
          /* ── Read-only committed matchcard view ── */
          <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ padding: '0.75rem 1rem', background: 'rgba(0,200,100,0.08)', border: '1px solid #00c864', color: '#00c864', fontFamily: 'var(--font-meta)', fontSize: '0.65rem', letterSpacing: '0.1em', fontWeight: 700 }}>
              ✓ MATCHCARD COMMITTED — Use Results Entry to record match results
            </div>
            {slots.map(slot => {
              if (slot.scheme === 'Promo') return (
                <div key={slot.id} style={{ background: 'var(--surface-2)', border: `2px solid ${slot.isMainEvent ? 'var(--gold)' : 'var(--border)'}`, padding: '0.85rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: slot.isMainEvent ? 'var(--gold)' : 'var(--text-dim)', textTransform: 'uppercase' }}>{slot.isMainEvent ? '★ Main Event' : `Match ${slot.id}`}</span>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: 'var(--gold)', letterSpacing: '0.15em', fontWeight: 700 }}>PROMO SEGMENT</span>
                </div>
              )
              if (slot.scheme === 'Write-In') return (
                <div key={slot.id} style={{ background: 'var(--surface-2)', border: `2px solid ${slot.isMainEvent ? 'var(--gold)' : 'var(--border)'}`, padding: '0.85rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: slot.isMainEvent ? 'var(--gold)' : 'var(--text-dim)', textTransform: 'uppercase' }}>{slot.isMainEvent ? '★ Main Event' : `Match ${slot.id}`}</span>
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: 'var(--accent-red)', letterSpacing: '0.15em', fontWeight: 700 }}>WRITE-IN / TBA</span>
                </div>
              )
              const count = participantCount(slot.matchType, slot.matchSize)
              const filled = slot.participants.slice(0, count).filter(p => p.name)
              const matchupStr = buildSideGroups(filled, slot.matchType, slot.matchSize)
                .map(({ side }, si) => {
                  const facName = slot.sideNames[si]?.trim()
                  return facName || side.filter(p => p.name).map(p => p.name).join(' & ')
                }).join(' vs ')
              const stipStr = buildStipulationString(slot)
              return (
                <div key={slot.id} style={{ background: 'var(--surface-2)', border: `2px solid ${slot.isMainEvent ? 'var(--gold)' : 'var(--border)'}`, padding: '0.85rem 1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: slot.isMainEvent ? 'var(--gold)' : 'var(--text-dim)', textTransform: 'uppercase' }}>{slot.isMainEvent ? '★ Main Event' : `Match ${slot.id}`}</span>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--purple-hot)', letterSpacing: '0.1em' }}>{slot.matchType}{stipStr ? ` · ${stipStr}` : ''}</span>
                      {slot.isTitleMatch && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.5rem', background: 'rgba(255,201,51,0.2)', color: 'var(--gold)', border: '1px solid var(--gold)', padding: '1px 5px', fontWeight: 700, letterSpacing: '0.08em' }}>TITLE</span>}
                    </div>
                  </div>
                  <p style={{ fontFamily: 'var(--font-display)', fontSize: '1rem', color: 'var(--text-muted)', textTransform: 'uppercase', lineHeight: 1.3 }}>{matchupStr || 'TBA'}</p>
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: '1.25rem', padding: '1.25rem 1.5rem' }}>

            {/* Roster / Factions sidebar */}
            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', maxHeight: '72vh' }}>
              {/* Tab bar */}
              <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                {(['roster', 'factions'] as const).map(tab => (
                  <button key={tab} onClick={() => setSidebarTab(tab)}
                    style={{ flex: 1, padding: '0.5rem', background: sidebarTab === tab ? 'var(--surface)' : 'none', border: 'none', borderBottom: sidebarTab === tab ? '2px solid var(--purple)' : '2px solid transparent', color: sidebarTab === tab ? 'var(--purple-hot)' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', cursor: 'var(--cursor-pointer)' }}>
                    {tab === 'roster' ? 'Roster' : 'Factions'}
                  </button>
                ))}
              </div>

              {sidebarTab === 'roster' ? (
                <>
                  <div style={{ padding: '0.65rem', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                    <input className="form-input" placeholder="Search roster…" value={search} onChange={e => setSearch(e.target.value)} style={{ fontSize: '0.72rem', marginBottom: '0.4rem' }} />
                    {/* Filter chips */}
                    {(allBrands.length > 0 || allGenders.length > 0 || allDivisions.length > 0) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginBottom: '0.4rem' }}>
                        {allBrands.map(b => (
                          <button key={b} onClick={() => setFilterBrand(filterBrand === b ? '' : b)}
                            style={{ padding: '0.12rem 0.38rem', background: filterBrand === b ? 'var(--purple)' : 'transparent', border: `1px solid ${filterBrand === b ? 'var(--purple)' : 'var(--border)'}`, color: filterBrand === b ? 'white' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.46rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'var(--cursor-pointer)' }}>
                            {b}
                          </button>
                        ))}
                        {allGenders.map(g => (
                          <button key={g} onClick={() => setFilterGender(filterGender === g ? '' : g)}
                            style={{ padding: '0.12rem 0.38rem', background: filterGender === g ? 'rgba(34,204,136,0.3)' : 'transparent', border: `1px solid ${filterGender === g ? '#22cc88' : 'var(--border)'}`, color: filterGender === g ? '#22cc88' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.46rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'var(--cursor-pointer)' }}>
                            {g}
                          </button>
                        ))}
                        {allDivisions.map(d => (
                          <button key={d} onClick={() => setFilterDivision(filterDivision === d ? '' : d)}
                            style={{ padding: '0.12rem 0.38rem', background: filterDivision === d ? 'rgba(255,201,51,0.2)' : 'transparent', border: `1px solid ${filterDivision === d ? 'var(--gold)' : 'var(--border)'}`, color: filterDivision === d ? 'var(--gold)' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.46rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'var(--cursor-pointer)' }}>
                            {d}
                          </button>
                        ))}
                      </div>
                    )}
                    <button onClick={() => setShowWriteIn(!showWriteIn)} style={{ width: '100%', padding: '0.38rem', background: showWriteIn ? 'rgba(128,0,218,0.2)' : 'rgba(128,0,218,0.08)', border: '1px solid var(--purple)', color: 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)' }}>
                      {showWriteIn ? '▲ Hide Write-In' : '+ Write-In Wrestler'}
                    </button>
                    {showWriteIn && (
                      <div style={{ marginTop: '0.45rem', display: 'flex', gap: '0.4rem' }}>
                        <input className="form-input" placeholder="Guest name…" value={writeInName} onChange={e => setWriteInName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addWriteIn() }} style={{ fontSize: '0.7rem', flex: 1 }} />
                        <button onClick={addWriteIn} disabled={!writeInName.trim() || selectedSlot === null} style={{ padding: '0 0.65rem', background: 'rgba(128,0,218,0.15)', border: '1px solid var(--purple)', color: 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.65rem', fontWeight: 700, cursor: 'var(--cursor-pointer)', flexShrink: 0, opacity: (!writeInName.trim() || selectedSlot === null) ? 0.4 : 1 }}>Add</button>
                      </div>
                    )}
                  </div>
                  <div style={{ overflowY: 'auto', flex: 1 }}>
                    {filteredRoster.map(w => (
                      <button key={w.id} onClick={() => assignRosterWrestler(w)}
                        style={{ width: '100%', textAlign: 'left', padding: '0.5rem 0.85rem', background: 'none', border: 'none', borderBottom: '1px solid rgba(42,42,51,0.5)', cursor: 'var(--cursor-pointer)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', opacity: w.injured ? 0.5 : 1 }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--surface)' }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'none' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: 'var(--text-strong)', letterSpacing: '0.05em', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
                          {(w.brand || w.division) && (
                            <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.46rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>
                              {[w.brand, w.division].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexShrink: 0 }}>
                          {w.isChamp   && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.45rem', color: 'var(--bg-top)', background: 'var(--gold)', padding: '1px 4px', fontWeight: 700, letterSpacing: '0.08em' }}>CHAMP</span>}
                          {w.injured   && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.45rem', color: 'var(--accent-red)', border: '1px solid var(--accent-red)', padding: '0px 4px', fontWeight: 700 }}>INJ</span>}
                          {w.role      && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.48rem', fontWeight: 700, letterSpacing: '0.1em', color: w.role === 'Face' ? '#00c864' : w.role === 'Heel' ? 'var(--accent-red)' : 'var(--text-dim)' }}>{w.role.charAt(0)}</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                /* Factions tab */
                <>
                  {(() => {
                    const selSlot = selectedSlot !== null ? slots.find(s => s.id === selectedSlot) : null
                    const isTagMode = selSlot ? ['Tag Team', 'Handicap', '2v2v2', '2v2v2v2'].includes(selSlot.matchType) : false
                    return (
                      <div style={{ overflowY: 'auto', flex: 1 }}>
                        {isTagMode && (
                          <div style={{ padding: '0.45rem 0.85rem', background: 'rgba(128,0,218,0.08)', borderBottom: '1px solid rgba(128,0,218,0.2)', fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--purple-hot)', letterSpacing: '0.1em' }}>
                            Select members to add — check names then click Add
                          </div>
                        )}
                        {factions.length === 0 ? (
                          <div style={{ padding: '1.5rem', fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-dim)', letterSpacing: '0.1em' }}>No factions on record.</div>
                        ) : factions.map(faction => {
                          const isOpen = factionPickerOpen === faction.id
                          return (
                            <div key={faction.id} style={{ borderBottom: '1px solid rgba(42,42,51,0.5)' }}>
                              {/* Faction header */}
                              <div style={{ display: 'flex', alignItems: 'center' }}>
                                <button
                                  onClick={() => {
                                    if (isTagMode) {
                                      setFactionPickerOpen(isOpen ? null : faction.id)
                                      if (!isOpen) setCheckedMemberIds(new Set())
                                    } else {
                                      assignFactionMembers(faction)
                                    }
                                  }}
                                  style={{ flex: 1, textAlign: 'left', padding: '0.65rem 0.85rem', background: 'none', border: 'none', cursor: 'var(--cursor-pointer)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}
                                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--surface)' }}
                                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'none' }}
                                >
                                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: 'var(--gold)', letterSpacing: '0.08em', fontWeight: 700 }}>{faction.name}</span>
                                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.5rem', color: 'var(--text-dim)', letterSpacing: '0.08em', flexShrink: 0 }}>
                                    {faction.members.length}m {isTagMode ? (isOpen ? '▲' : '▼') : '▶'}
                                  </span>
                                </button>
                                {/* Quick "Add All" button in tag mode */}
                                {isTagMode && (
                                  <button
                                    onClick={() => assignFactionMembers(faction)}
                                    title="Add all members"
                                    style={{ padding: '0.3rem 0.5rem', background: 'none', border: 'none', borderLeft: '1px solid rgba(42,42,51,0.5)', color: 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.5rem', cursor: 'var(--cursor-pointer)', letterSpacing: '0.06em', flexShrink: 0, whiteSpace: 'nowrap' }}
                                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--gold)' }}
                                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--text-dim)' }}
                                  >All ▶</button>
                                )}
                              </div>

                              {/* Tag mode: checkbox member picker */}
                              {isTagMode && isOpen && (
                                <div style={{ paddingBottom: '0.5rem', background: 'rgba(0,0,0,0.15)', borderTop: '1px solid rgba(42,42,51,0.5)' }}>
                                  {faction.members.map(m => {
                                    const isChecked = checkedMemberIds.has(m.id)
                                    return (
                                      <label key={m.id}
                                        style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.3rem 0.85rem 0.3rem 1rem', cursor: 'var(--cursor-pointer)' }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.03)' }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'none' }}
                                      >
                                        <input
                                          type="checkbox" checked={isChecked}
                                          onChange={() => {
                                            const next = new Set(checkedMemberIds)
                                            isChecked ? next.delete(m.id) : next.add(m.id)
                                            setCheckedMemberIds(next)
                                          }}
                                          style={{ accentColor: 'var(--purple-hot)', cursor: 'var(--cursor-pointer)', flexShrink: 0 }}
                                        />
                                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: isChecked ? 'var(--text-strong)' : 'var(--text-muted)', letterSpacing: '0.05em' }}>{m.name}</span>
                                      </label>
                                    )
                                  })}
                                  {checkedMemberIds.size > 0 && (
                                    <div style={{ padding: '0.4rem 0.85rem 0 1rem' }}>
                                      <button
                                        onClick={addCheckedFactionMembers}
                                        style={{ width: '100%', padding: '0.38rem', background: 'rgba(128,0,218,0.2)', border: '1px solid var(--purple)', color: 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)' }}
                                      >
                                        + Add {checkedMemberIds.size} Selected
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Non-tag mode: always-visible individual member buttons */}
                              {!isTagMode && (
                                <div style={{ paddingLeft: '0.85rem', paddingBottom: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                                  {faction.members.map(m => (
                                    <button key={m.id}
                                      onClick={() => {
                                        const entry = roster.find(r => r.id === m.id)
                                        if (entry) assignRosterWrestler(entry)
                                        else assignRosterWrestler({ id: m.id, name: m.name, isChamp: false, champTitle: null, role: null, injured: false, brand: null, gender: null, division: null })
                                      }}
                                      style={{ textAlign: 'left', padding: '0.2rem 0.55rem', background: 'none', border: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font-meta)', fontSize: '0.62rem', cursor: 'var(--cursor-pointer)', letterSpacing: '0.05em' }}
                                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = 'var(--text-strong)' }}
                                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)' }}
                                    >
                                      {m.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}
                </>
              )}

              {selectedSlot !== null && (
                <div style={{ padding: '0.55rem 0.85rem', background: 'rgba(128,0,218,0.1)', borderTop: '1px solid var(--purple)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--purple-hot)', letterSpacing: '0.12em', flexShrink: 0 }}>
                  ► Assigning to Match {selectedSlot}
                </div>
              )}
            </div>

            {/* Match slots */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', overflowY: 'auto', maxHeight: '72vh' }}>
              {slots.map(slot => {
                const count      = participantCount(slot.matchType, slot.matchSize)
                const isSelected = selectedSlot === slot.id
                const isMass     = slot.matchType === 'Battle Royal' || slot.matchType === 'Royal Rumble'
                const isDragging = dragSlotId === slot.id
                const isDragOver = dragOverSlotId === slot.id
                return (
                  <div key={slot.id}
                    onClick={() => setSelectedSlot(isSelected ? null : slot.id)}
                    onDragOver={e => { e.preventDefault(); e.stopPropagation(); if (dragSlotId !== null && dragSlotId !== slot.id) setDragOverSlotId(slot.id) }}
                    onDragLeave={e => { e.stopPropagation(); setDragOverSlotId(v => v === slot.id ? null : v) }}
                    onDrop={e => { e.preventDefault(); e.stopPropagation(); if (dragSlotId !== null) { moveSlot(dragSlotId, slot.id) } setDragSlotId(null); setDragOverSlotId(null) }}
                    style={{ background: 'var(--surface-2)', border: `2px solid ${slot.isMainEvent ? 'var(--gold)' : isDragOver ? 'rgba(128,0,218,0.6)' : isSelected ? 'var(--purple)' : 'var(--border)'}`, padding: '0.85rem 1rem', cursor: 'var(--cursor-pointer)', opacity: isDragging ? 0.45 : 1, transition: 'border-color 0.1s, opacity 0.1s' }}
                  >
                    {/* Slot header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span
                          draggable
                          onDragStart={e => { e.stopPropagation(); setDragSlotId(slot.id) }}
                          onDragEnd={() => { setDragSlotId(null); setDragOverSlotId(null) }}
                          onClick={e => e.stopPropagation()}
                          title="Drag to reorder"
                          style={{ cursor: 'grab', color: 'var(--text-dim)', fontSize: '1rem', lineHeight: 1, userSelect: 'none', flexShrink: 0, padding: '0 0.1rem' }}
                        >⠿</span>
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', color: slot.isMainEvent ? 'var(--gold)' : 'var(--text-dim)', textTransform: 'uppercase' }}>
                          {slot.isMainEvent ? '★ Main Event' : `Match ${slot.id}`}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <select className="form-input form-select" style={{ padding: '0.28rem 1.8rem 0.28rem 0.55rem', fontSize: '0.6rem', width: 'auto', accentColor: slot.scheme === 'Promo' ? 'var(--gold)' : slot.scheme === 'Write-In' ? 'var(--accent-red)' : undefined, color: slot.scheme === 'Promo' ? 'var(--gold)' : slot.scheme === 'Write-In' ? 'var(--accent-red)' : undefined }}
                          value={slot.scheme} onChange={e => { e.stopPropagation(); updateSlotField(slot.id, 'scheme', e.target.value) }} onClick={e => e.stopPropagation()}>
                          <option value="Match">Match</option>
                          <option value="Promo">Promo</option>
                          <option value="Write-In">Write-In</option>
                        </select>
                        {/* Match type: always for Match; opt-in checkbox for Write-In; hidden for Promo */}
                        {slot.scheme === 'Match' && (
                          <select className="form-input form-select" style={{ padding: '0.28rem 1.8rem 0.28rem 0.55rem', fontSize: '0.6rem', width: 'auto' }}
                            value={slot.matchType} onChange={e => { e.stopPropagation(); updateSlotField(slot.id, 'matchType', e.target.value) }} onClick={e => e.stopPropagation()}>
                            {MATCH_TYPES.map(t => <option key={t}>{t}</option>)}
                          </select>
                        )}
                        {slot.scheme === 'Write-In' && (
                          <>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'var(--cursor-pointer)' }} onClick={e => e.stopPropagation()}>
                              <input type="checkbox" checked={slot.writeInHasType} onChange={e => updateSlotField(slot.id, 'writeInHasType', e.target.checked)} style={{ accentColor: 'var(--accent-red)' }} />
                              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: slot.writeInHasType ? 'var(--text-strong)' : 'var(--text-dim)', letterSpacing: '0.06em' }}>Type</span>
                            </label>
                            {slot.writeInHasType && (
                              <select className="form-input form-select" style={{ padding: '0.28rem 1.8rem 0.28rem 0.55rem', fontSize: '0.6rem', width: 'auto' }}
                                value={slot.matchType} onChange={e => { e.stopPropagation(); updateSlotField(slot.id, 'matchType', e.target.value) }} onClick={e => e.stopPropagation()}>
                                {MATCH_TYPES.map(t => <option key={t}>{t}</option>)}
                              </select>
                            )}
                          </>
                        )}
                        {/* Tag Team 2v2/3v3 toggle */}
                        {slot.matchType === 'Tag Team' && (
                          <div style={{ display: 'flex', gap: '0.2rem' }} onClick={e => e.stopPropagation()}>
                            {([4, 6, 8] as const).map(n => (
                              <button key={n} onClick={e => { e.stopPropagation(); updateSlotField(slot.id, 'matchSize', n) }}
                                style={{ padding: '0.28rem 0.55rem', background: slot.matchSize === n ? 'var(--purple)' : 'transparent', border: `1px solid ${slot.matchSize === n ? 'var(--purple)' : 'var(--border)'}`, color: slot.matchSize === n ? 'white' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, cursor: 'var(--cursor-pointer)' }}>
                                {n === 4 ? '2v2' : n === 6 ? '3v3' : '4v4'}
                              </button>
                            ))}
                          </div>
                        )}
                        {/* Battle Royal size picker */}
                        {slot.matchType === 'Battle Royal' && (
                          <div style={{ display: 'flex', gap: '0.2rem' }} onClick={e => e.stopPropagation()}>
                            {[6, 8].map(n => (
                              <button key={n} onClick={e => { e.stopPropagation(); updateSlotField(slot.id, 'matchSize', n) }}
                                style={{ padding: '0.28rem 0.55rem', background: slot.matchSize === n ? 'var(--purple)' : 'transparent', border: `1px solid ${slot.matchSize === n ? 'var(--purple)' : 'var(--border)'}`, color: slot.matchSize === n ? 'white' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, cursor: 'var(--cursor-pointer)' }}>{n}</button>
                            ))}
                          </div>
                        )}
                        {/* Royal Rumble size picker */}
                        {slot.matchType === 'Royal Rumble' && (
                          <div style={{ display: 'flex', gap: '0.2rem' }} onClick={e => e.stopPropagation()}>
                            {[30, 40].map(n => (
                              <button key={n} onClick={e => { e.stopPropagation(); updateSlotField(slot.id, 'matchSize', n) }}
                                style={{ padding: '0.28rem 0.55rem', background: slot.matchSize === n ? 'var(--purple)' : 'transparent', border: `1px solid ${slot.matchSize === n ? 'var(--purple)' : 'var(--border)'}`, color: slot.matchSize === n ? 'white' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, cursor: 'var(--cursor-pointer)' }}>{n}</button>
                            ))}
                          </div>
                        )}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'var(--cursor-pointer)' }} onClick={e => e.stopPropagation()}>
                          <input type="checkbox" checked={slot.isTitleMatch} onChange={e => updateSlotField(slot.id, 'isTitleMatch', e.target.checked)} style={{ accentColor: 'var(--gold)' }} />
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: slot.isTitleMatch ? 'var(--gold)' : 'var(--text-dim)', letterSpacing: '0.1em' }}>Title</span>
                        </label>
                        {slot.isTitleMatch && (
                          <select className="form-input form-select" style={{ padding: '0.28rem 1.8rem 0.28rem 0.55rem', fontSize: '0.6rem', width: 'auto' }}
                            value={slot.titleId} onChange={e => { e.stopPropagation(); updateSlotField(slot.id, 'titleId', e.target.value) }} onClick={e => e.stopPropagation()}>
                            <option value=''>— Title —</option>
                            {titles.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                          </select>
                        )}
                      </div>
                    </div>

                    {/* Stipulation */}
                    <div style={{ marginBottom: '0.6rem' }} onClick={e => e.stopPropagation()}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'var(--cursor-pointer)', marginBottom: slot.hasStipulation ? '0.45rem' : 0 }}>
                        <input type="checkbox" checked={slot.hasStipulation} onChange={e => updateSlotField(slot.id, 'hasStipulation', e.target.checked)} style={{ accentColor: 'var(--accent-red)' }} />
                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: slot.hasStipulation ? 'var(--accent-red)' : 'var(--text-dim)', letterSpacing: '0.1em', fontWeight: slot.hasStipulation ? 700 : 400 }}>Stipulation</span>
                        {slot.hasStipulation && slot.stipTags.length > 0 && (
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.46rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>· {slot.stipTags.join(', ')}{slot.stipText ? `, ${slot.stipText}` : ''}</span>
                        )}
                      </label>
                      {slot.hasStipulation && (
                        <>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginBottom: '0.4rem' }}>
                            {STIP_TAGS.map(tag => {
                              const active = slot.stipTags.includes(tag)
                              const color  = STIP_COLORS[tag] ?? 'var(--text-dim)'
                              return (
                                <button key={tag} onClick={e => { e.stopPropagation(); toggleStipTag(slot.id, tag) }}
                                  style={{ padding: '0.15rem 0.42rem', background: active ? `${color}22` : 'transparent', border: `1px solid ${active ? color : 'var(--border)'}`, color: active ? color : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.46rem', fontWeight: active ? 700 : 400, letterSpacing: '0.08em', cursor: 'var(--cursor-pointer)', transition: 'all 0.15s' }}>
                                  {tag}
                                </button>
                              )
                            })}
                          </div>
                          <input
                            type="text" placeholder="Custom stipulation…" value={slot.stipText}
                            onChange={e => { e.stopPropagation(); setSlots(prev => prev.map(s => s.id === slot.id ? { ...s, stipText: e.target.value } : s)) }}
                            onClick={e => e.stopPropagation()}
                            style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', padding: '0.25rem 0.5rem', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-strong)', outline: 'none', width: '100%', letterSpacing: '0.05em' }}
                          />
                        </>
                      )}
                    </div>

                    {/* Participant slots */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', flexWrap: 'wrap' }}>
                      {buildSideGroups(slot.participants.slice(0, count), slot.matchType, slot.matchSize).map(({ side, startIdx }, sideIdx) => (
                        <div key={sideIdx} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                          {sideIdx > 0 && <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: 'var(--accent-red)', opacity: 0.6, paddingTop: '0.3rem' }}>vs</span>}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
                            {side.map((p, i) => (
                              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                {i > 0 && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: 'var(--text-dim)' }}>&amp;</span>}
                                <div style={{ padding: '0.35rem 0.65rem', background: p.name ? (p.type === 'writein' ? 'rgba(128,0,218,0.1)' : 'var(--surface)') : 'transparent', border: `1px solid ${p.name ? (p.type === 'writein' ? 'var(--purple)' : 'var(--border-hot)') : 'rgba(42,42,51,0.5)'}`, display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 80 }}>
                                  {p.type === 'writein' && p.name && <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.42rem', color: 'var(--purple-hot)', fontWeight: 700, letterSpacing: '0.08em', background: 'rgba(128,0,218,0.2)', padding: '1px 4px', flexShrink: 0 }}>GUEST</span>}
                                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.66rem', color: p.name ? 'var(--text-strong)' : 'var(--text-dim)', letterSpacing: '0.06em', flex: 1 }}>{p.name || `Slot ${startIdx + i + 1}`}</span>
                                  {p.name && <button onClick={e => { e.stopPropagation(); removeParticipant(slot.id, startIdx + i) }} style={{ background: 'none', border: 'none', color: 'var(--text-dim)', fontSize: '0.65rem', cursor: 'var(--cursor-pointer)', padding: 0, lineHeight: 1 }}>✕</button>}
                                </div>
                              </div>
                            ))}
                            {!isMass && (
                              <select
                                value={slot.sideFactionIds?.[sideIdx] ?? ''}
                                onChange={e => { e.stopPropagation(); updateSideFaction(slot.id, sideIdx, e.target.value || null) }}
                                onClick={e => e.stopPropagation()}
                                style={{ fontFamily: 'var(--font-meta)', fontSize: '0.56rem', padding: '0.12rem 0.45rem', background: slot.sideFactionIds?.[sideIdx] ? 'rgba(128,0,218,0.1)' : 'transparent', border: '1px dashed rgba(128,0,218,0.3)', color: slot.sideFactionIds?.[sideIdx] ? 'var(--purple-hot)' : 'var(--text-dim)', outline: 'none', width: '100%', minWidth: 80, letterSpacing: '0.05em' }}
                              >
                                <option value="">— None —</option>
                                {factions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                              </select>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>

          </div>
        )}
      </div>
    </div>
  )
}

/* ── Schedule Builder ─────────────────────────────────── */

export default function AdminScheduleBuilder() {
  const [shows, setShows]               = useState<ScheduledShow[]>([])
  const [roster, setRoster]             = useState<BookerRosterEntry[]>([])
  const [titles, setTitles]             = useState<BookerTitle[]>([])
  const [factions, setFactions]         = useState<BookerFaction[]>([])
  const [loadingShows, setLoadingShows] = useState(true)
  const [selectedShow, setSelectedShow] = useState<ScheduledShow | null>(null)

  const [addingPPV, setAddingPPV]           = useState(false)
  const [ppvDate, setPpvDate]               = useState('')
  const [ppvNameInput, setPpvNameInput]     = useState('')
  const [ppvSaving, setPpvSaving]           = useState(false)
  const [skipSaving, setSkipSaving]         = useState(false)
  const [newShowDate, setNewShowDate] = useState('')

  const [editNames, setEditNames]           = useState<Record<string, string>>({})
  const [editPPVNames, setEditPPVNames]     = useState<Record<string, string>>({})
  const [editingShowId, setEditingShowId]   = useState<string | null>(null)
  const [editStreamUrls, setEditStreamUrls] = useState<Record<string, string>>({})
  const [savingStreamId, setSavingStreamId] = useState<string | null>(null)
  const [savedStreamId, setSavedStreamId]   = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const [showRes, rosterRes, champRes, titleRes, factionRes, memberRes] = await Promise.all([
        supabase.from('shows').select('id, name, show_date, show_type, ppv_name, status, stream_url, matchcard_locked, matches(id)').eq('status', 'committed').order('show_date', { ascending: true }),
        supabase.from('wrestlers').select('id, name, role, injured, brand, gender, division').eq('active', true).order('name'),
        supabase.from('current_champions').select('holder_wrestler_id, title_name'),
        supabase.from('titles').select('id, name').eq('active', true).order('display_order'),
        supabase.from('teams').select('id, name').eq('active', true).order('name'),
        supabase.from('team_memberships').select('team_id, wrestler_id, wrestlers(id, name)'),
      ])

      const champMap = new Map<string, string>()
      ;(champRes.data ?? []).forEach((c: any) => { if (c.holder_wrestler_id) champMap.set(c.holder_wrestler_id, c.title_name) })

      const rosterEntries: BookerRosterEntry[] = (rosterRes.data ?? []).map((w: any) => ({
        id: w.id, name: w.name, isChamp: champMap.has(w.id), champTitle: champMap.get(w.id) ?? null,
        role: w.role, injured: w.injured,
        brand: w.brand ?? null, gender: w.gender ?? null, division: w.division ?? null,
      }))
      rosterEntries.sort((a, b) => { if (a.isChamp !== b.isChamp) return a.isChamp ? -1 : 1; return a.name.localeCompare(b.name) })

      const membersByTeam = new Map<string, { id: string; name: string }[]>()
      ;(memberRes.data ?? []).forEach((m: any) => {
        const wrestler = (Array.isArray(m.wrestlers) ? m.wrestlers[0] : m.wrestlers) as { id: string; name: string } | null
        if (!wrestler) return
        if (!membersByTeam.has(m.team_id)) membersByTeam.set(m.team_id, [])
        membersByTeam.get(m.team_id)!.push({ id: wrestler.id, name: wrestler.name })
      })
      const loadedFactions: BookerFaction[] = ((factionRes.data ?? []) as { id: string; name: string }[])
        .map(t => ({ id: t.id, name: t.name, members: membersByTeam.get(t.id) ?? [] }))
        .filter(f => f.members.length > 0)

      const loadedShows: ScheduledShow[] = (showRes.data ?? []).map((s: any) => ({
        id: s.id, name: s.name, show_date: s.show_date, show_type: s.show_type, ppv_name: s.ppv_name, status: s.status,
        stream_url: s.stream_url ?? null,
        match_count: (s.matches ?? []).length,
        matchcard_locked: s.matchcard_locked ?? false,
      }))

      const nameInit:   Record<string, string> = {}
      const ppvInit:    Record<string, string> = {}
      const streamInit: Record<string, string> = {}
      loadedShows.forEach(s => { nameInit[s.id] = s.name; ppvInit[s.id] = s.ppv_name ?? ''; streamInit[s.id] = s.stream_url ?? '' })

      setShows(loadedShows)
      setEditNames(nameInit)
      setEditPPVNames(ppvInit)
      setEditStreamUrls(streamInit)
      setRoster(rosterEntries)
      setTitles((titleRes.data ?? []) as BookerTitle[])
      setFactions(loadedFactions)
      setLoadingShows(false)
    }
    load()
  }, [])

  function defaultShowDate(): string {
    const lastDate = shows.length > 0 ? shows[shows.length - 1].show_date : toDateStr(new Date())
    return nextFridayAfter(lastDate)
  }
  // Date for the next Weekly / Skip show: the admin's pick, else the next Friday after the last show
  function nextShowDate(): string {
    return newShowDate || defaultShowDate()
  }

  async function addWeekly() {
    const newDate  = nextShowDate()
    setNewShowDate('')
    const d        = new Date(newDate + 'T00:00:00')
    const label    = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    const showName = `DAW Warehouse LIVE — ${label}`
    const { data, error } = await supabase
      .from('shows')
      .insert({ name: showName, show_date: newDate, show_type: 'weekly', ppv_name: null, status: 'committed' })
      .select('id').single()
    if (!error && data) {
      const s: ScheduledShow = { id: data.id, name: showName, show_date: newDate, show_type: 'weekly', ppv_name: null, status: 'committed', match_count: 0, stream_url: null, matchcard_locked: false }
      setShows(prev => [...prev, s].sort((a, b) => a.show_date.localeCompare(b.show_date)))
      setEditNames(prev => ({ ...prev, [data.id]: showName }))
      setEditPPVNames(prev => ({ ...prev, [data.id]: '' }))
      setEditStreamUrls(prev => ({ ...prev, [data.id]: '' }))
    }
  }

  async function addSkipWeek() {
    setSkipSaving(true)
    const newDate  = nextShowDate()
    setNewShowDate('')
    const d        = new Date(newDate + 'T00:00:00')
    const label    = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    const showName = `DAW on Break — ${label}`
    const { data, error } = await supabase
      .from('shows')
      .insert({ name: showName, show_date: newDate, show_type: 'skip', ppv_name: null, status: 'committed' })
      .select('id').single()
    if (!error && data) {
      const s: ScheduledShow = { id: data.id, name: showName, show_date: newDate, show_type: 'skip', ppv_name: null, status: 'committed', match_count: 0, stream_url: null, matchcard_locked: false }
      setShows(prev => [...prev, s].sort((a, b) => a.show_date.localeCompare(b.show_date)))
      setEditNames(prev => ({ ...prev, [data.id]: showName }))
      setEditPPVNames(prev => ({ ...prev, [data.id]: '' }))
      setEditStreamUrls(prev => ({ ...prev, [data.id]: '' }))
    }
    setSkipSaving(false)
  }

  async function createPPV() {
    if (!ppvDate || !ppvNameInput.trim()) return
    setPpvSaving(true)
    const fullName = `DAW ${ppvNameInput.trim()}`
    const { data, error } = await supabase
      .from('shows')
      .insert({ name: fullName, show_date: ppvDate, show_type: 'ppv', ppv_name: ppvNameInput.trim(), status: 'committed' })
      .select('id').single()
    if (!error && data) {
      const s: ScheduledShow = { id: data.id, name: fullName, show_date: ppvDate, show_type: 'ppv', ppv_name: ppvNameInput.trim(), status: 'committed', match_count: 0, stream_url: null, matchcard_locked: false }
      setShows(prev => [...prev, s].sort((a, b) => a.show_date.localeCompare(b.show_date)))
      setEditNames(prev => ({ ...prev, [data.id]: fullName }))
      setEditPPVNames(prev => ({ ...prev, [data.id]: ppvNameInput.trim() }))
      setEditStreamUrls(prev => ({ ...prev, [data.id]: ppvNameInput.trim() }))
      setAddingPPV(false); setPpvDate(''); setPpvNameInput('')
    }
    setPpvSaving(false)
  }

  async function updateDate(showId: string, newDate: string) {
    setShows(prev => prev.map(s => s.id === showId ? { ...s, show_date: newDate } : s).sort((a, b) => a.show_date.localeCompare(b.show_date)))
    await supabase.from('shows').update({ show_date: newDate }).eq('id', showId)
  }

  async function updateName(showId: string) {
    const newName = editNames[showId]?.trim()
    if (!newName) return
    setShows(prev => prev.map(s => s.id === showId ? { ...s, name: newName } : s))
    await supabase.from('shows').update({ name: newName }).eq('id', showId)
  }

  async function updatePPVName(showId: string) {
    const newPPV     = editPPVNames[showId]?.trim() || null
    const newFullName = newPPV ? `DAW ${newPPV}` : (editNames[showId] ?? '')
    setShows(prev => prev.map(s => s.id === showId ? { ...s, ppv_name: newPPV, name: newFullName } : s))
    await supabase.from('shows').update({ ppv_name: newPPV, name: newFullName }).eq('id', showId)
    setEditNames(prev => ({ ...prev, [showId]: newFullName }))
  }

  async function deleteShow(showId: string) {
    if (!confirm('Delete this show and all its matches?')) return
    const { data: matchRows } = await supabase.from('matches').select('id').eq('show_id', showId)
    if (matchRows?.length) {
      const ids = matchRows.map((m: any) => m.id)
      await supabase.from('match_participants').delete().in('match_id', ids)
      await supabase.from('matches').delete().in('id', ids)
    }
    await supabase.from('shows').delete().eq('id', showId)
    setShows(prev => prev.filter(s => s.id !== showId))
  }

  function handleSaved(showId: string, matchCount: number, locked: boolean) {
    setShows(prev => prev.map(s => s.id === showId ? { ...s, match_count: matchCount, matchcard_locked: locked } : s))
  }

  async function saveStreamUrl(showId: string) {
    setSavingStreamId(showId); setSavedStreamId(null)
    const url = editStreamUrls[showId]?.trim() || null
    await supabase.from('shows').update({ stream_url: url }).eq('id', showId)
    setShows(prev => prev.map(s => s.id === showId ? { ...s, stream_url: url } : s))
    setSavingStreamId(null); setSavedStreamId(showId)
    setTimeout(() => setSavedStreamId(null), 3000)
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.75rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1 }}>Show Schedule</h2>
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--text-dim)', letterSpacing: '0.15em', marginTop: '0.3rem' }}>
            Click a show to build or edit its matchcard. Click a date to reschedule.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" value={nextShowDate()} onChange={e => setNewShowDate(e.target.value)} title="Date for the next Weekly or Skip show (defaults to the next Friday)"
            style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: 'var(--text-strong)', background: 'transparent', border: '1px solid var(--border)', padding: '0.5rem 0.6rem' }} />
          <button onClick={addWeekly} className="btn btn-primary" style={{ padding: '0.6rem 1.1rem', fontSize: '0.65rem' }}>+ Weekly Show</button>
          <button onClick={() => setAddingPPV(!addingPPV)} className="btn" style={{ padding: '0.6rem 1.1rem', fontSize: '0.65rem', borderColor: addingPPV ? 'var(--gold)' : undefined, color: addingPPV ? 'var(--gold)' : undefined }}>
            {addingPPV ? '✕ Cancel' : '+ PPV Event'}
          </button>
          <button onClick={addSkipWeek} disabled={skipSaving} className="btn" style={{ padding: '0.6rem 1.1rem', fontSize: '0.65rem', borderColor: 'rgba(255,255,255,0.2)', color: 'var(--text-dim)' }} title="Mark next Friday as a break week (no show)">
            {skipSaving ? '…' : '— Skip DAW'}
          </button>
        </div>
      </div>

      {/* Add PPV inline form */}
      {addingPPV && (
        <div style={{ padding: '1rem 1.25rem', background: 'rgba(255,201,51,0.05)', border: '1px solid rgba(255,201,51,0.3)', marginBottom: '1.25rem', display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--gold)', letterSpacing: '0.15em', marginBottom: '0.3rem' }}>PPV DATE</p>
            <input className="form-input" type="date" value={ppvDate} onChange={e => setPpvDate(e.target.value)} style={{ fontSize: '0.72rem' }} />
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--gold)', letterSpacing: '0.15em', marginBottom: '0.3rem' }}>PPV NAME</p>
            <input className="form-input" placeholder="e.g. Clash of Champions" value={ppvNameInput} onChange={e => setPpvNameInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createPPV() }} style={{ fontSize: '0.72rem' }} />
          </div>
          <button onClick={createPPV} disabled={!ppvDate || !ppvNameInput.trim() || ppvSaving} className="btn btn-primary" style={{ padding: '0.6rem 1.1rem', fontSize: '0.65rem', background: 'var(--gold)', color: '#0a0a0c', opacity: (!ppvDate || !ppvNameInput.trim() || ppvSaving) ? 0.5 : 1 }}>
            {ppvSaving ? 'Creating…' : 'Create PPV'}
          </button>
        </div>
      )}

      {/* Show list */}
      {loadingShows ? (
        <div style={{ padding: '3rem', textAlign: 'center', fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.2em' }}>Loading schedule…</div>
      ) : shows.length === 0 ? (
        <div style={{ padding: '3rem 1.5rem', background: 'var(--surface)', border: '1px solid var(--border)', textAlign: 'center' }}>
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.72rem', color: 'var(--text-dim)', letterSpacing: '0.15em' }}>No upcoming shows scheduled. Add a weekly show or PPV to get started.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {shows.map(show => {
            const isSkip      = show.show_type === 'skip'
            const isPPV       = show.show_type === 'ppv'
            const isLocked    = show.matchcard_locked
            const hasMatchcard = show.match_count > 0
            const slotCount   = isPPV ? 12 : 9
            const pct         = isSkip ? 0 : show.match_count / slotCount
            const isPartial   = !isSkip && pct > 0 && pct < 1
            const isEditing   = editingShowId === show.id

            // Status colors: locked=green, has matchcard=blue, scheduled=purple
            const statusColor  = isLocked ? '#00c864' : hasMatchcard ? '#3b82f6' : 'var(--purple)'
            const statusBorder = isPPV ? 'rgba(255,201,51,0.35)' : isSkip ? 'rgba(255,255,255,0.07)' : isLocked ? 'rgba(0,200,100,0.4)' : hasMatchcard ? 'rgba(59,130,246,0.4)' : 'var(--border)'

            return (
              <div key={show.id} style={{ border: `1px solid ${statusBorder}`, overflow: 'hidden', opacity: isSkip ? 0.65 : 1 }}>
                {/* Main show row */}
                <div style={{ background: isSkip ? 'rgba(255,255,255,0.02)' : 'var(--surface)', padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                  {/* Type badge */}
                  <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.52rem', fontWeight: 700, letterSpacing: '0.15em', padding: '0.18rem 0.5rem', background: isPPV ? 'var(--gold)' : isSkip ? 'rgba(255,255,255,0.07)' : 'rgba(128,0,218,0.15)', color: isPPV ? '#0a0a0c' : isSkip ? 'var(--text-dim)' : 'var(--purple-hot)', border: isPPV ? 'none' : `1px solid ${isSkip ? 'rgba(255,255,255,0.1)' : 'var(--purple)'}`, flexShrink: 0 }}>
                    {isPPV ? '★ PPV' : isSkip ? 'BREAK' : 'WEEKLY'}
                  </span>
                  {/* Status badge */}
                  {!isSkip && (
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.48rem', fontWeight: 700, letterSpacing: '0.15em', padding: '0.15rem 0.45rem', background: isLocked ? 'rgba(0,200,100,0.12)' : hasMatchcard ? 'rgba(59,130,246,0.15)' : 'rgba(128,0,218,0.08)', color: isLocked ? '#00c864' : hasMatchcard ? '#3b82f6' : 'var(--purple-hot)', border: `1px solid ${statusColor}`, flexShrink: 0 }}>
                      {isLocked ? '✓ COMMITTED' : hasMatchcard ? 'MATCHCARD' : 'SCHEDULED'}
                    </span>
                  )}
                  <input type="date" value={show.show_date} onChange={e => updateDate(show.id, e.target.value)}
                    style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: isSkip ? 'var(--text-dim)' : 'var(--text-strong)', background: 'transparent', border: '1px solid var(--border)', padding: '0.3rem 0.5rem', letterSpacing: '0.05em', cursor: 'var(--cursor-pointer)', flexShrink: 0 }} />
                  <input type="text" value={editNames[show.id] ?? show.name}
                    onChange={e => setEditNames(prev => ({ ...prev, [show.id]: e.target.value }))}
                    onBlur={() => updateName(show.id)}
                    style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', color: isSkip ? 'var(--text-dim)' : 'var(--text-muted)', background: 'transparent', border: '1px solid transparent', borderBottom: `1px solid ${isSkip ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.08)'}`, padding: '0.3rem 0.4rem', flex: 1, minWidth: 180, letterSpacing: '0.05em', outline: 'none' }}
                    onFocus={e => { e.currentTarget.style.borderColor = isSkip ? 'rgba(255,255,255,0.15)' : 'var(--purple)' }}
                    onBlurCapture={e => { e.currentTarget.style.borderColor = 'transparent'; e.currentTarget.style.borderBottomColor = isSkip ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.08)' }}
                  />
                  {isPPV && (
                    <input type="text" value={editPPVNames[show.id] ?? ''} placeholder="PPV name…"
                      onChange={e => setEditPPVNames(prev => ({ ...prev, [show.id]: e.target.value }))}
                      onBlur={() => updatePPVName(show.id)}
                      style={{ fontFamily: 'var(--font-meta)', fontSize: '0.68rem', color: 'var(--gold)', background: 'transparent', border: '1px solid transparent', borderBottom: '1px solid rgba(255,201,51,0.25)', padding: '0.3rem 0.4rem', minWidth: 140, letterSpacing: '0.05em', outline: 'none' }}
                      onFocus={e => { e.currentTarget.style.borderColor = 'var(--gold)' }}
                      onBlurCapture={e => { e.currentTarget.style.borderColor = 'transparent'; e.currentTarget.style.borderBottomColor = 'rgba(255,201,51,0.25)' }}
                    />
                  )}
                  {isSkip ? (
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', letterSpacing: '0.1em', color: 'var(--text-dim)', flexShrink: 0, minWidth: 70 }}>no show</span>
                  ) : (
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.58rem', letterSpacing: '0.1em', color: isLocked ? '#00c864' : hasMatchcard ? '#3b82f6' : isPartial ? 'var(--gold)' : 'var(--text-dim)', flexShrink: 0, minWidth: 70 }}>
                      {show.match_count}/{slotCount} matches
                    </span>
                  )}
                  {/* Edit show button */}
                  {!isSkip && (
                    <button onClick={() => setEditingShowId(isEditing ? null : show.id)}
                      style={{ padding: '0.38rem 0.7rem', background: isEditing ? 'rgba(59,130,246,0.15)' : 'transparent', border: `1px solid ${isEditing ? '#3b82f6' : 'var(--border)'}`, color: isEditing ? '#3b82f6' : 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', flexShrink: 0 }}>
                      {isEditing ? '✕ Close' : '✎ Edit'}
                    </button>
                  )}
                  {!isSkip && (
                    <button onClick={() => setSelectedShow(show)} className="btn btn-primary"
                      style={{ padding: '0.45rem 0.9rem', fontSize: '0.62rem', flexShrink: 0, background: isLocked ? 'transparent' : hasMatchcard ? 'transparent' : undefined, border: (isLocked || hasMatchcard) ? `1px solid ${statusColor}` : undefined, color: isLocked ? '#00c864' : hasMatchcard ? '#3b82f6' : undefined }}>
                      {isLocked ? 'View / Edit ▶' : show.match_count === 0 ? 'Build Card ▶' : 'Edit Card ▶'}
                    </button>
                  )}
                  <button onClick={() => deleteShow(show.id)}
                    style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--text-dim)', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'var(--cursor-pointer)', fontSize: '0.75rem', flexShrink: 0 }}
                    onMouseEnter={e => { const el = e.currentTarget; el.style.borderColor = 'var(--accent-red)'; el.style.color = 'var(--accent-red)' }}
                    onMouseLeave={e => { const el = e.currentTarget; el.style.borderColor = 'var(--border)'; el.style.color = 'var(--text-dim)' }}
                    title={isSkip ? 'Remove break week' : 'Delete show'}>✕</button>
                </div>

                {/* Inline edit panel — slides down below the row */}
                {isEditing && (
                  <div style={{ padding: '0.85rem 1rem', background: 'rgba(59,130,246,0.04)', borderTop: `1px solid rgba(59,130,246,0.25)`, display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: '#3b82f6', letterSpacing: '0.18em', fontWeight: 700, flexShrink: 0 }}>▶ STREAM URL</span>
                    <input
                      className="form-input"
                      placeholder="https://www.youtube.com/watch?v=…"
                      value={editStreamUrls[show.id] ?? ''}
                      onChange={e => setEditStreamUrls(prev => ({ ...prev, [show.id]: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') saveStreamUrl(show.id) }}
                      style={{ fontSize: '0.72rem', flex: 1, minWidth: 220 }}
                    />
                    <button
                      onClick={() => saveStreamUrl(show.id)}
                      disabled={savingStreamId === show.id}
                      style={{ padding: '0.4rem 0.85rem', background: savedStreamId === show.id ? 'rgba(0,200,100,0.15)' : 'rgba(59,130,246,0.15)', border: `1px solid ${savedStreamId === show.id ? '#00c864' : '#3b82f6'}`, color: savedStreamId === show.id ? '#00c864' : '#3b82f6', fontFamily: 'var(--font-meta)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', flexShrink: 0 }}>
                      {savingStreamId === show.id ? 'Saving…' : savedStreamId === show.id ? '✓ Saved' : 'Save URL'}
                    </button>
                    {show.stream_url && (
                      <a href={show.stream_url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: 'var(--font-meta)', fontSize: '0.55rem', color: 'var(--accent-red)', letterSpacing: '0.08em', textDecoration: 'none', flexShrink: 0 }}>▶ Preview</a>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Booker modal */}
      {selectedShow && (
        <BookerModal
          show={selectedShow}
          roster={roster}
          titles={titles}
          factions={factions}
          onClose={() => setSelectedShow(null)}
          onSaved={(id, count, locked) => { handleSaved(id, count, locked); if (locked) setSelectedShow(null) }}
        />
      )}
    </div>
  )
}
