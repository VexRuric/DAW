'use client'

import { localToday } from '@/lib/today'
import { useState, useEffect, Fragment } from 'react'
import { supabase } from '@/lib/supabase'
import { MATCH_TYPES, getParticipantsPerSide } from '@/lib/match-format'
import { syncTitleReign } from '../sync-title-reign'

const DEFEAT_TYPES = ['', 'Pin', 'Submission', 'DQ', 'Count Out', 'No Contest', 'TKO']
const RATINGS      = ['', '0.5','1.0','1.5','2.0','2.5','3.0','3.5','4.0','4.5','5.0']
interface BookerTitle { id: string; name: string }
interface ShowStub { id: string; name: string; show_date: string; status: string; stream_url: string | null }
interface Participant { mp_id: string; name: string; result: string | null; wrestler_id: string | null; team_id: string | null }
interface MatchCard { id: string; match_number: number; match_type: string; stipulation: string | null; is_title_match: boolean; is_draw: boolean; defeat_type: string | null; rating: number | null; notes: string | null; winner_image_url: string | null; participants: Participant[] }
interface MatchResultForm { winner_mp_id: string; defeat_type: string; rating: string; notes: string; add_to_story_board: boolean; cash_in_title_id: string }
interface MitBHolder { titleId: string; titleName: string; holderName: string; holderWrestlerId: string | null; holderTeamId: string | null }
interface MatchFine { id?: string; wrestler_id: string | null; team_id: string | null; name: string; amount: string; reason: string }

/* ── Results Entry ───────────────────────────────────── */

type RosterAddEntry = { id: string; name: string; kind: 'wrestler' | 'team' }

export function ResultsEntry() {
  const [shows, setShows]               = useState<ShowStub[]>([])
  const [loadingShows, setLoadingShows] = useState(true)
  const [yearFilter, setYearFilter]     = useState('all')
  const [showSearch, setShowSearch]     = useState('')
  const [selectedShow, setSelectedShow] = useState<ShowStub | null>(null)
  const [matches, setMatches]           = useState<MatchCard[]>([])
  const [loadingMatches, setLoadingMatches] = useState(false)
  const [forms, setForms]               = useState<Record<string, MatchResultForm>>({})
  const [submitting, setSubmitting]     = useState(false)
  const [submitDone, setSubmitDone]     = useState(false)
  const [submitError, setSubmitError]   = useState<string | null>(null)
  const [savingMatch, setSavingMatch]   = useState<string | null>(null)
  const [matchFines, setMatchFines]     = useState<Record<string, MatchFine[]>>({})
  const [addingFine, setAddingFine]     = useState<string | null>(null)
  const [newFine, setNewFine]           = useState({ participant_key: '', amount: '', reason: '' })
  const [savedMatch, setSavedMatch]     = useState<string | null>(null)
  const [streamUrl, setStreamUrl]       = useState('')
  const [savingStream, setSavingStream] = useState(false)
  const [streamSaved, setStreamSaved]   = useState(false)
  const [rosterEntries, setRosterEntries]   = useState<RosterAddEntry[]>([])
  const [teamMemberships, setTeamMemberships] = useState<{ teamId: string; wrestlerId: string }[]>([])
  const [mitbTitles, setMitbTitles]         = useState<MitBHolder[]>([])
  const [quickMatchOpen, setQuickMatchOpen] = useState(false)
  const [qmDate, setQmDate]               = useState(localToday())
  const [qmType, setQmType]               = useState('Singles')
  const [qmSide1, setQmSide1]             = useState<RosterAddEntry[]>([])
  const [qmSide2, setQmSide2]             = useState<RosterAddEntry[]>([])
  const [qmWinner, setQmWinner]           = useState<1 | 2 | 0 | null>(null)
  const [qmSearch1, setQmSearch1]         = useState('')
  const [qmSearch2, setQmSearch2]         = useState('')
  const [qmSaving, setQmSaving]           = useState(false)
  const [qmDone, setQmDone]               = useState(false)
  const [qmError, setQmError]             = useState<string | null>(null)
  const [qmTitleChange, setQmTitleChange] = useState(false)
  const [qmTitleId, setQmTitleId]         = useState('')
  const [qmAvailTitles, setQmAvailTitles] = useState<BookerTitle[]>([])
  const [qmCashInTitleId, setQmCashInTitleId] = useState('')
  const [matchWinnerImages, setMatchWinnerImages] = useState<Record<string, string | null>>({})
  const [uploadingMatchImage, setUploadingMatchImage] = useState<string | null>(null)
  const [matchImageError, setMatchImageError] = useState<string | null>(null)
  const [addingTo, setAddingTo]           = useState<string | null>(null)
  const [addSearch, setAddSearch]         = useState('')
  const [addWriteIn, setAddWriteIn]       = useState('')
  const [addingEntry, setAddingEntry]     = useState(false)
  const [editingMatch, setEditingMatch]   = useState<string | null>(null)
  const [searchMode, setSearchMode]       = useState<'show' | 'roster'>('show')
  const [rosterSearch, setRosterSearch]   = useState('')
  const [selectedRoster, setSelectedRoster] = useState<RosterAddEntry | null>(null)
  const [rosterShows, setRosterShows]     = useState<ShowStub[]>([])
  const [loadingRosterShows, setLoadingRosterShows] = useState(false)

  useEffect(() => {
    async function loadShows() {
      const { data } = await supabase.from('shows').select('id, name, show_date, status, stream_url').in('status', ['committed', 'completed']).order('show_date', { ascending: false }).limit(500)
      setShows(data ?? [])
      setLoadingShows(false)
    }
    loadShows()
  }, [])

  useEffect(() => {
    async function loadRoster() {
      const [wRes, tRes, mRes, titlesRes, champsRes] = await Promise.all([
        supabase.from('wrestlers').select('id, name').eq('active', true).order('name'),
        supabase.from('teams').select('id, name').eq('active', true).order('name'),
        supabase.from('team_memberships').select('team_id, wrestler_id'),
        supabase.from('titles').select('id, name, category').eq('active', true).order('display_order'),
        supabase.from('current_champions').select('title_id, title_name, holder_name, holder_wrestler_id, holder_team_id'),
      ])
      const wrestlers = (wRes.data ?? []).map((w: any) => ({ id: w.id, name: w.name, kind: 'wrestler' as const }))
      const teams     = (tRes.data ?? []).map((t: any) => ({ id: t.id, name: t.name, kind: 'team' as const }))
      setRosterEntries([...wrestlers, ...teams])
      setTeamMemberships((mRes.data ?? []).map((m: any) => ({ teamId: m.team_id, wrestlerId: m.wrestler_id })))
      setQmAvailTitles((titlesRes.data ?? []) as BookerTitle[])
      const mitbIds = new Set((titlesRes.data ?? []).filter((t: any) => t.category === 'MitB').map((t: any) => t.id))
      setMitbTitles((champsRes.data ?? []).filter((c: any) => mitbIds.has(c.title_id)).map((c: any) => ({ titleId: c.title_id, titleName: c.title_name, holderName: c.holder_name, holderWrestlerId: c.holder_wrestler_id, holderTeamId: c.holder_team_id })))
    }
    loadRoster()
  }, [])

  async function addParticipant(matchId: string, entry: RosterAddEntry | null, writeInName?: string) {
    if (!entry && !writeInName) return
    setAddingEntry(true)
    const payload: Record<string, unknown> = { match_id: matchId, result: 'loser' }
    if (entry) {
      if (entry.kind === 'wrestler') payload.wrestler_id = entry.id
      else payload.team_id = entry.id
    } else {
      payload.write_in_name = writeInName
    }
    const { data, error } = await supabase.from('match_participants').insert(payload).select('id').single()
    setAddingEntry(false)
    if (error || !data) return
    const newP: Participant = { mp_id: data.id, name: entry?.name ?? writeInName ?? 'Unknown', result: 'loser', wrestler_id: entry?.kind === 'wrestler' ? entry.id : null, team_id: entry?.kind === 'team' ? entry.id : null }
    setMatches(prev => prev.map(m => m.id === matchId ? { ...m, participants: [...m.participants, newP] } : m))
    setAddingTo(null); setAddSearch(''); setAddWriteIn('')
  }

  async function removeParticipant(matchId: string, mpId: string) {
    await supabase.from('match_participants').delete().eq('id', mpId)
    setMatches(prev => prev.map(m => m.id === matchId ? { ...m, participants: m.participants.filter(p => p.mp_id !== mpId) } : m))
    setForms(prev => {
      const form = prev[matchId]
      if (!form) return prev
      return { ...prev, [matchId]: { ...form, winner_mp_id: form.winner_mp_id === mpId ? '' : form.winner_mp_id } }
    })
  }

  async function updateMatchType(matchId: string, newType: string) {
    await supabase.from('matches').update({ match_type: newType }).eq('id', matchId)
    setMatches(prev => prev.map(m => m.id === matchId ? { ...m, match_type: newType } : m))
  }

  async function saveStreamUrl() {
    if (!selectedShow) return
    setSavingStream(true)
    await supabase.from('shows').update({ stream_url: streamUrl.trim() || null }).eq('id', selectedShow.id)
    setStreamSaved(true); setSavingStream(false)
    setTimeout(() => setStreamSaved(false), 3000)
  }

  async function loadShowsForRoster(entry: RosterAddEntry) {
    setSelectedRoster(entry); setRosterShows([]); setLoadingRosterShows(true)
    const col = entry.kind === 'wrestler' ? 'wrestler_id' : 'team_id'
    const { data } = await supabase
      .from('match_participants')
      .select('matches!inner(shows!inner(id, name, show_date, status, stream_url))')
      .eq(col, entry.id)
    const showMap = new Map<string, ShowStub>()
    for (const row of (data ?? []) as unknown as { matches: { shows: ShowStub } }[]) {
      const s = row.matches?.shows
      if (s && (s.status === 'committed' || s.status === 'completed') && !showMap.has(s.id))
        showMap.set(s.id, s)
    }
    setRosterShows([...showMap.values()].sort((a, b) => b.show_date.localeCompare(a.show_date)))
    setLoadingRosterShows(false)
  }

  async function selectShow(show: ShowStub) {
    setSelectedShow(show); setStreamUrl(show.stream_url ?? ''); setStreamSaved(false); setLoadingMatches(true); setSubmitDone(false); setSubmitError(null)
    const { data } = await supabase.from('matches').select('id, match_number, match_type, stipulation, is_title_match, is_draw, defeat_type, rating, notes, winner_image_url, match_participants(id, wrestler_id, team_id, write_in_name, result, wrestlers(name), teams(name))').eq('show_id', show.id).order('match_number')
    const cards: MatchCard[] = (data ?? []).map((m: any) => ({ id: m.id, match_number: m.match_number, match_type: m.match_type, stipulation: m.stipulation, is_title_match: m.is_title_match, is_draw: m.is_draw, defeat_type: m.defeat_type, rating: m.rating, notes: m.notes, winner_image_url: m.winner_image_url ?? null, participants: (m.match_participants ?? []).map((mp: any) => ({ mp_id: mp.id, name: mp.write_in_name ?? mp.wrestlers?.name ?? mp.teams?.name ?? 'Unknown', result: mp.result, wrestler_id: mp.wrestler_id ?? null, team_id: mp.team_id ?? null })) }))
    setMatches(cards)
    const initial: Record<string, MatchResultForm> = {}
    for (const c of cards) {
      const existingWinner = c.participants.find((p) => p.result === 'winner' && !p.team_id) ?? c.participants.find((p) => p.result === 'winner')
      initial[c.id] = { winner_mp_id: existingWinner?.mp_id ?? '', defeat_type: c.defeat_type ?? '', rating: c.rating != null ? String(c.rating) : '', notes: c.notes ?? '', add_to_story_board: false, cash_in_title_id: '' }
    }
    setForms(initial)
    const imageMap: Record<string, string | null> = {}
    for (const c of cards) { imageMap[c.id] = c.winner_image_url ?? null }
    setMatchWinnerImages(imageMap)
    // Load existing fines for this show's matches
    const matchIds = cards.map(c => c.id)
    if (matchIds.length > 0) {
      const { data: finesData } = await supabase.from('fines').select('id, wrestler_id, team_id, match_id, amount, reason, wrestlers(name), teams(name)').in('match_id', matchIds)
      const byMatch: Record<string, MatchFine[]> = {}
      for (const f of finesData ?? []) {
        const mid = (f as any).match_id
        if (!mid) continue
        if (!byMatch[mid]) byMatch[mid] = []
        byMatch[mid].push({ id: (f as any).id, wrestler_id: (f as any).wrestler_id, team_id: (f as any).team_id, name: (f as any).wrestlers?.name ?? (f as any).teams?.name ?? '?', amount: String((f as any).amount), reason: (f as any).reason })
      }
      setMatchFines(byMatch)
    }
    setLoadingMatches(false)
  }

  function updateForm(matchId: string, patch: Partial<MatchResultForm>) {
    setForms((prev) => ({ ...prev, [matchId]: { ...prev[matchId], ...patch } }))
    setSavedMatch(null)
  }

  async function uploadMatchImage(matchId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingMatchImage(matchId)
    setMatchImageError(null)
    const fd = new FormData()
    fd.append('file', file)
    fd.append('matchId', matchId)
    const res = await fetch('/api/admin/upload-match-image', { method: 'POST', body: fd })
    const json = await res.json()
    if (!res.ok) {
      setMatchImageError(json.error ?? 'Upload failed')
    } else {
      setMatchWinnerImages(prev => ({ ...prev, [matchId]: json.publicUrl + `?t=${Date.now()}` }))
    }
    setUploadingMatchImage(null)
  }

  async function saveMatch(matchId: string) {
    const match = matches.find((m) => m.id === matchId)
    const form  = forms[matchId]
    if (!match || !form) return
    setSavingMatch(matchId); setSavedMatch(null)
    try {
      const wrestlerParts = match.participants.filter(p => !p.team_id)
      const factionParts  = match.participants.filter(p => !!p.team_id)
      const winnerFaction = factionParts.find(fp => fp.mp_id === form.winner_mp_id)
      if (winnerFaction) {
        // Faction selected directly as winner
        const memberIds = new Set(teamMemberships.filter(m => m.teamId === winnerFaction.team_id).map(m => m.wrestlerId))
        for (const p of wrestlerParts) {
          const newResult = (p.wrestler_id && memberIds.has(p.wrestler_id)) ? 'winner' : 'loser'
          await supabase.from('match_participants').update({ result: newResult }).eq('id', p.mp_id)
        }
        for (const fp of factionParts) {
          const newResult = fp.mp_id === form.winner_mp_id ? 'winner' : 'loser'
          await supabase.from('match_participants').update({ result: newResult }).eq('id', fp.mp_id)
        }
      } else {
        // Wrestler-selected winner or draw: side-based logic
        const perSide = getParticipantsPerSide(match.match_type, wrestlerParts.length)
        const winnerIdx = form.winner_mp_id ? wrestlerParts.findIndex(p => p.mp_id === form.winner_mp_id) : -1
        let winningSide = -1
        if (winnerIdx >= 0) {
          let cum = 0
          for (let s = 0; s < perSide.length; s++) { cum += perSide[s]; if (winnerIdx < cum) { winningSide = s; break } }
        }
        let sideStart = 0
        for (let s = 0; s < perSide.length; s++) {
          for (const p of wrestlerParts.slice(sideStart, sideStart + perSide[s])) {
            const newResult = form.winner_mp_id === '' ? 'draw' : (winningSide >= 0 && s === winningSide) ? 'winner' : 'loser'
            await supabase.from('match_participants').update({ result: newResult }).eq('id', p.mp_id)
          }
          sideStart += perSide[s]
        }
        if (factionParts.length > 0) {
          for (const fp of factionParts) {
            const memberIds = new Set(teamMemberships.filter(m => m.teamId === fp.team_id).map(m => m.wrestlerId))
            let factionSide = -1; let wIdx = 0
            for (let s = 0; s < perSide.length; s++) {
              if (wrestlerParts.slice(wIdx, wIdx + perSide[s]).some(p => p.wrestler_id && memberIds.has(p.wrestler_id))) { factionSide = s; break }
              wIdx += perSide[s]
            }
            const newResult = form.winner_mp_id === '' ? 'draw' : (factionSide >= 0 && factionSide === winningSide) ? 'winner' : 'loser'
            await supabase.from('match_participants').update({ result: newResult }).eq('id', fp.mp_id)
          }
        }
      }
      await supabase.from('matches').update({ defeat_type: form.defeat_type || null, rating: form.rating ? parseFloat(form.rating) : null, notes: form.notes || null, is_draw: form.winner_mp_id === '', mitb_cashin: !!form.cash_in_title_id }).eq('id', matchId)
      // Cash In: end the briefcase reign
      if (form.cash_in_title_id) {
        await supabase.from('title_reigns').update({ lost_date: selectedShow!.show_date, cashed_in: true }).eq('title_id', form.cash_in_title_id).is('lost_date', null)
        setMitbTitles(prev => prev.filter(t => t.titleId !== form.cash_in_title_id))
      }
      // Save fines
      const currentFines = matchFines[matchId] ?? []
      for (const fine of currentFines) {
        if (!fine.id && fine.wrestler_id || !fine.id && fine.team_id) {
          await supabase.from('fines').insert({ wrestler_id: fine.wrestler_id, team_id: fine.team_id, match_id: matchId, show_id: selectedShow!.id, amount: parseInt(fine.amount) || 0, reason: fine.reason, issued_date: selectedShow!.show_date })
        }
      }
      if (match.is_title_match) await syncTitleReign(matchId, selectedShow!.show_date)
      setSavedMatch(matchId)
      setTimeout(() => setSavedMatch(null), 3000)
    } catch (e: any) {
      setSubmitError(e?.message ?? 'Save failed — please try again.')
    } finally {
      setSavingMatch(null)
    }
  }

  function openQuickMatch() {
    setQmDate(localToday())
    setQmType('Singles'); setQmSide1([]); setQmSide2([])
    setQmWinner(null); setQmSearch1(''); setQmSearch2('')
    setQmDone(false); setQmError(null)
    setQmTitleChange(false); setQmTitleId('')
    setQmCashInTitleId('')
    setQuickMatchOpen(true)
  }

  async function createQuickMatch() {
    if (qmSide1.length === 0 || qmSide2.length === 0) { setQmError('Add at least one participant to each side.'); return }
    if (qmWinner === null) { setQmError('Select a winner (or Draw).'); return }
    setQmSaving(true); setQmError(null)
    try {
      const showName = `Twitch Showcase — ${qmDate}`
      const { data: existingShows } = await supabase.from('shows').select('id').eq('name', showName).limit(1)
      let showId: string
      if (existingShows && existingShows.length > 0) {
        showId = existingShows[0].id
      } else {
        const { data: newShow, error: showErr } = await supabase.from('shows').insert({ name: showName, show_date: qmDate, show_type: 'twitch', status: 'completed' }).select('id').single()
        if (showErr || !newShow) throw showErr ?? new Error('Could not create show')
        showId = newShow.id
      }
      const { count: matchCount } = await supabase.from('matches').select('*', { count: 'exact', head: true }).eq('show_id', showId)
      const matchNumber = (matchCount ?? 0) + 1
      const { data: match, error: matchErr } = await supabase.from('matches').insert({ show_id: showId, match_number: matchNumber, match_type: qmType, scheme: 'Match', is_title_match: qmTitleChange && !!qmTitleId, title_id: qmTitleChange && qmTitleId ? qmTitleId : null, mitb_cashin: !!qmCashInTitleId }).select('id').single()
      if (matchErr || !match) throw matchErr ?? new Error('Could not create match')
      const participants = [
        ...qmSide1.map(p => ({ ...p, side: 1 as const })),
        ...qmSide2.map(p => ({ ...p, side: 2 as const })),
      ]
      for (const p of participants) {
        const result = qmWinner === 0 ? 'draw' : p.side === qmWinner ? 'winner' : 'loser'
        await supabase.from('match_participants').insert({
          match_id: match.id,
          wrestler_id: p.kind === 'wrestler' ? p.id : null,
          team_id:     p.kind === 'team'     ? p.id : null,
          result,
        })
      }
      if (qmCashInTitleId) {
        await supabase.from('title_reigns').update({ lost_date: qmDate, cashed_in: true }).eq('title_id', qmCashInTitleId).is('lost_date', null)
        setMitbTitles(prev => prev.filter(t => t.titleId !== qmCashInTitleId))
      }
      if (qmTitleChange && qmTitleId) await syncTitleReign(match.id, qmDate)
      setQmDone(true)
    } catch (e: any) {
      setQmError(e?.message ?? 'Failed to record match.')
    } finally {
      setQmSaving(false)
    }
  }

  async function submitResults() {
    if (!selectedShow) return
    setSubmitting(true); setSubmitError(null)
    try {
      for (const match of matches) {
        const form = forms[match.id]
        if (!form) continue
        const wrestlerParts = match.participants.filter(p => !p.team_id)
        const factionParts  = match.participants.filter(p => !!p.team_id)
        const winnerFaction = factionParts.find(fp => fp.mp_id === form.winner_mp_id)
        if (winnerFaction) {
          const memberIds = new Set(teamMemberships.filter(m => m.teamId === winnerFaction.team_id).map(m => m.wrestlerId))
          for (const p of wrestlerParts) {
            const newResult = (p.wrestler_id && memberIds.has(p.wrestler_id)) ? 'winner' : 'loser'
            const { error } = await supabase.from('match_participants').update({ result: newResult }).eq('id', p.mp_id)
            if (error) throw error
          }
          for (const fp of factionParts) {
            const newResult = fp.mp_id === form.winner_mp_id ? 'winner' : 'loser'
            const { error } = await supabase.from('match_participants').update({ result: newResult }).eq('id', fp.mp_id)
            if (error) throw error
          }
        } else {
          const perSide = getParticipantsPerSide(match.match_type, wrestlerParts.length)
          const winnerIdx = form.winner_mp_id ? wrestlerParts.findIndex(p => p.mp_id === form.winner_mp_id) : -1
          let winningSide = -1
          if (winnerIdx >= 0) {
            let cum = 0
            for (let s = 0; s < perSide.length; s++) { cum += perSide[s]; if (winnerIdx < cum) { winningSide = s; break } }
          }
          let sideStart = 0
          for (let s = 0; s < perSide.length; s++) {
            for (const p of wrestlerParts.slice(sideStart, sideStart + perSide[s])) {
              const newResult = form.winner_mp_id === '' ? 'draw' : (winningSide >= 0 && s === winningSide) ? 'winner' : 'loser'
              const { error } = await supabase.from('match_participants').update({ result: newResult }).eq('id', p.mp_id)
              if (error) throw error
            }
            sideStart += perSide[s]
          }
          if (factionParts.length > 0) {
            for (const fp of factionParts) {
              const memberIds = new Set(teamMemberships.filter(m => m.teamId === fp.team_id).map(m => m.wrestlerId))
              let factionSide = -1; let wIdx = 0
              for (let s = 0; s < perSide.length; s++) {
                if (wrestlerParts.slice(wIdx, wIdx + perSide[s]).some(p => p.wrestler_id && memberIds.has(p.wrestler_id))) { factionSide = s; break }
                wIdx += perSide[s]
              }
              const newResult = form.winner_mp_id === '' ? 'draw' : (factionSide >= 0 && factionSide === winningSide) ? 'winner' : 'loser'
              const { error } = await supabase.from('match_participants').update({ result: newResult }).eq('id', fp.mp_id)
              if (error) throw error
            }
          }
        }
        const { error: matchErr } = await supabase.from('matches').update({ defeat_type: form.defeat_type || null, rating: form.rating ? parseFloat(form.rating) : null, notes: form.notes || null, is_draw: form.winner_mp_id === '', mitb_cashin: !!form.cash_in_title_id }).eq('id', match.id)
        if (matchErr) throw matchErr
        if (form.cash_in_title_id) {
          await supabase.from('title_reigns').update({ lost_date: selectedShow.show_date, cashed_in: true }).eq('title_id', form.cash_in_title_id).is('lost_date', null)
        }
        if (match.is_title_match) await syncTitleReign(match.id, selectedShow.show_date)
        if (form.add_to_story_board && form.notes.trim()) {
          await supabase.from('story_notes').insert({ note_type: 'angle', title: `${selectedShow.name} — Match ${match.match_number}`, body: form.notes.trim(), show_id: selectedShow.id })
        }
      }
      const { error: showErr } = await supabase.from('shows').update({ status: 'completed' }).eq('id', selectedShow.id)
      if (showErr) throw showErr
      setShows((prev) => prev.map((s) => s.id === selectedShow.id ? { ...s, status: 'completed' } : s))
      setSelectedShow((prev) => prev ? { ...prev, status: 'completed' } : prev)
      setSubmitDone(true)
    } catch (e: any) {
      setSubmitError(e?.message ?? 'Submit failed — please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const qmMaxPerSide = qmType === 'Tag Team' ? 2 : 1
  const qmRosterFiltered1 = rosterEntries.filter(e => !qmSearch1 || e.name.toLowerCase().includes(qmSearch1.toLowerCase())).filter(e => !qmSide1.find(s => s.id === e.id) && !qmSide2.find(s => s.id === e.id)).slice(0, 8)
  const qmRosterFiltered2 = rosterEntries.filter(e => !qmSearch2 || e.name.toLowerCase().includes(qmSearch2.toLowerCase())).filter(e => !qmSide1.find(s => s.id === e.id) && !qmSide2.find(s => s.id === e.id)).slice(0, 8)

  const quickMatchModal = quickMatchOpen ? (
    <div onClick={() => { if (!qmSaving) setQuickMatchOpen(false) }} style={{ position:'fixed', inset:0, zIndex:9999, background:'rgba(0,0,0,0.92)', display:'flex', alignItems:'center', justifyContent:'center', padding:'1.5rem' }}>
      <div onClick={e => e.stopPropagation()} style={{ background:'var(--surface)', border:'1px solid var(--purple)', width:'100%', maxWidth:600, display:'flex', flexDirection:'column', maxHeight:'90vh', overflowY:'auto' }}>
        {/* Header */}
        <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center', flexShrink:0 }}>
          <div>
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.56rem', color:'var(--purple-hot)', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.15rem' }}>TWITCH SHOWCASE</p>
            <h3 style={{ fontFamily:'var(--font-display)', fontSize:'1.25rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>⚡ Quick Match</h3>
          </div>
          <button onClick={() => setQuickMatchOpen(false)} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'1.1rem', lineHeight:1, padding:0 }}>✕</button>
        </div>

        <div style={{ padding:'1.25rem', display:'flex', flexDirection:'column', gap:'1.25rem' }}>
          {/* Date + Type */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0.75rem' }}>
            <div className="form-field" style={{ marginBottom:0 }}>
              <label className="form-label">Date</label>
              <input type="date" className="form-input" value={qmDate} onChange={e => setQmDate(e.target.value)} style={{ fontSize:'0.72rem' }} />
            </div>
            <div className="form-field" style={{ marginBottom:0 }}>
              <label className="form-label">Match Type</label>
              <select className="form-input form-select" value={qmType} onChange={e => { setQmType(e.target.value); setQmSide1([]); setQmSide2([]) }} style={{ fontSize:'0.72rem' }}>
                {['Singles','Tag Team','Triple Threat','Handicap'].map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
          </div>

          {/* Sides */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr auto 1fr', gap:'0.75rem', alignItems:'start' }}>
            {/* Side 1 */}
            <div style={{ background:'var(--surface-2)', border:'1px solid var(--border)', padding:'0.85rem' }}>
              <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--purple-hot)', marginBottom:'0.6rem' }}>SIDE 1</p>
              <div style={{ display:'flex', flexDirection:'column', gap:'0.3rem', marginBottom:'0.6rem', minHeight:32 }}>
                {qmSide1.map(p => (
                  <div key={p.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0.3rem 0.5rem', background:'rgba(128,0,218,0.12)', border:'1px solid rgba(128,0,218,0.3)' }}>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-strong)' }}>{p.name}</span>
                    <button onClick={() => setQmSide1(prev => prev.filter(x => x.id !== p.id))} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'0.8rem', padding:'0 0.2rem' }}>✕</button>
                  </div>
                ))}
              </div>
              {qmSide1.length < qmMaxPerSide && (
                <div style={{ position:'relative' }}>
                  <input className="form-input" placeholder="Search…" value={qmSearch1} onChange={e => setQmSearch1(e.target.value)} style={{ fontSize:'0.68rem', width:'100%', boxSizing:'border-box' }} />
                  {qmSearch1 && qmRosterFiltered1.length > 0 && (
                    <div style={{ position:'absolute', top:'100%', left:0, right:0, zIndex:10, background:'var(--surface)', border:'1px solid var(--border)', maxHeight:160, overflowY:'auto' }}>
                      {qmRosterFiltered1.map(e => (
                        <button key={e.id} onClick={() => { setQmSide1(prev => [...prev, e]); setQmSearch1('') }} style={{ display:'block', width:'100%', textAlign:'left', padding:'0.45rem 0.75rem', background:'transparent', border:'none', borderBottom:'1px solid var(--border)', color:'var(--text-strong)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', cursor:'var(--cursor-pointer)' }}>
                          {e.name} <span style={{ color:'var(--text-dim)', fontSize:'0.58rem' }}>{e.kind}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ fontFamily:'var(--font-display)', fontSize:'1.1rem', color:'var(--text-dim)', textAlign:'center', paddingTop:'1.5rem', letterSpacing:'0.1em' }}>VS</div>

            {/* Side 2 */}
            <div style={{ background:'var(--surface-2)', border:'1px solid var(--border)', padding:'0.85rem' }}>
              <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--accent-red)', marginBottom:'0.6rem' }}>SIDE 2</p>
              <div style={{ display:'flex', flexDirection:'column', gap:'0.3rem', marginBottom:'0.6rem', minHeight:32 }}>
                {qmSide2.map(p => (
                  <div key={p.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0.3rem 0.5rem', background:'rgba(255,51,85,0.1)', border:'1px solid rgba(255,51,85,0.3)' }}>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-strong)' }}>{p.name}</span>
                    <button onClick={() => setQmSide2(prev => prev.filter(x => x.id !== p.id))} style={{ background:'none', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'0.8rem', padding:'0 0.2rem' }}>✕</button>
                  </div>
                ))}
              </div>
              {qmSide2.length < qmMaxPerSide && (
                <div style={{ position:'relative' }}>
                  <input className="form-input" placeholder="Search…" value={qmSearch2} onChange={e => setQmSearch2(e.target.value)} style={{ fontSize:'0.68rem', width:'100%', boxSizing:'border-box' }} />
                  {qmSearch2 && qmRosterFiltered2.length > 0 && (
                    <div style={{ position:'absolute', top:'100%', left:0, right:0, zIndex:10, background:'var(--surface)', border:'1px solid var(--border)', maxHeight:160, overflowY:'auto' }}>
                      {qmRosterFiltered2.map(e => (
                        <button key={e.id} onClick={() => { setQmSide2(prev => [...prev, e]); setQmSearch2('') }} style={{ display:'block', width:'100%', textAlign:'left', padding:'0.45rem 0.75rem', background:'transparent', border:'none', borderBottom:'1px solid var(--border)', color:'var(--text-strong)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', cursor:'var(--cursor-pointer)' }}>
                          {e.name} <span style={{ color:'var(--text-dim)', fontSize:'0.58rem' }}>{e.kind}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Winner */}
          <div>
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)', marginBottom:'0.6rem' }}>RESULT</p>
            <div style={{ display:'flex', gap:'0.5rem', flexWrap:'wrap' }}>
              {([
                { val: 1, label: qmSide1.length ? qmSide1.map(p => p.name).join(' & ') + ' Win' : 'Side 1 Wins', color: 'var(--purple)', bg: 'rgba(128,0,218,0.15)' },
                { val: 0, label: 'Draw',                                                                              color: 'var(--gold)',   bg: 'rgba(255,201,51,0.12)' },
                { val: 2, label: qmSide2.length ? qmSide2.map(p => p.name).join(' & ') + ' Win' : 'Side 2 Wins', color: 'var(--accent-red)', bg: 'rgba(255,51,85,0.12)' },
              ] as const).map(({ val, label, color, bg }) => (
                <button key={val} onClick={() => setQmWinner(val)}
                  style={{ flex:1, minWidth:100, padding:'0.6rem 0.75rem', background: qmWinner === val ? bg : 'transparent', border:`1px solid ${qmWinner === val ? color : 'var(--border)'}`, color: qmWinner === val ? color : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)', textAlign:'center', transition:'all 0.15s', wordBreak:'break-word', lineHeight:1.3 }}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Title Match + Cash In */}
          <div style={{ borderTop:'1px solid var(--border)', paddingTop:'1rem', display:'flex', flexDirection:'column', gap:'0.85rem' }}>
            <div style={{ display:'flex', flexDirection:'column', gap:'0.6rem' }}>
              <label style={{ display:'flex', alignItems:'center', gap:'0.6rem', cursor:'var(--cursor-pointer)', userSelect:'none' }}>
                <input type="checkbox" checked={qmTitleChange} onChange={e => { setQmTitleChange(e.target.checked); setQmTitleId('') }} style={{ accentColor:'var(--gold)', width:15, height:15, flexShrink:0 }} />
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.15em', color: qmTitleChange ? 'var(--gold)' : 'var(--text-dim)' }}>🏆 TITLE MATCH</span>
              </label>
              {qmTitleChange && (
                <select className="form-input form-select" value={qmTitleId} onChange={e => setQmTitleId(e.target.value)} style={{ fontSize:'0.72rem' }}>
                  <option value=''>— Select Title —</option>
                  {qmAvailTitles.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </div>
            {mitbTitles.length > 0 && (
              <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.15em', color: qmCashInTitleId ? 'var(--gold)' : 'var(--text-dim)', flexShrink:0 }}>💼 CASH IN</span>
                <select className="form-input form-select" value={qmCashInTitleId} onChange={e => setQmCashInTitleId(e.target.value)} style={{ fontSize:'0.72rem', flex:1, minWidth:180 }}>
                  <option value=''>— No Cash In —</option>
                  {mitbTitles.map(t => <option key={t.titleId} value={t.titleId}>{t.titleName} ({t.holderName})</option>)}
                </select>
                {qmCashInTitleId && <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--gold)', letterSpacing:'0.08em' }}>Briefcase will be vacated</span>}
              </div>
            )}
          </div>

          {qmError && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--accent-red)', letterSpacing:'0.08em' }}>{qmError}</p>}

          {qmDone ? (
            <div style={{ padding:'1rem', background:'rgba(0,200,100,0.1)', border:'1px solid #00c864', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'#00c864', fontWeight:700, letterSpacing:'0.1em' }}>✓ Match Recorded!</span>
              <button onClick={openQuickMatch} style={{ padding:'0.4rem 0.9rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>+ Another Match</button>
            </div>
          ) : (
            <div style={{ display:'flex', justifyContent:'flex-end', gap:'0.5rem' }}>
              <button onClick={() => setQuickMatchOpen(false)} style={{ padding:'0.5rem 1.1rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Cancel</button>
              <button onClick={createQuickMatch} disabled={qmSaving} style={{ padding:'0.5rem 1.5rem', background:'rgba(128,0,218,0.2)', border:'1px solid var(--purple-hot)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', opacity: qmSaving ? 0.6 : 1 }}>{qmSaving ? 'Recording…' : 'Record Match'}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  ) : null

  if (!selectedShow) {
    const allYears  = [...new Set(shows.map(s => s.show_date.slice(0, 4)))].sort().reverse()
    const filteredShows = shows.filter(s => {
      const matchesYear   = yearFilter === 'all' || s.show_date.startsWith(yearFilter)
      const matchesSearch = !showSearch || s.name.toLowerCase().includes(showSearch.toLowerCase())
      return matchesYear && matchesSearch
    })
    const filteredRoster = rosterEntries.filter(e =>
      !rosterSearch || e.name.toLowerCase().includes(rosterSearch.toLowerCase())
    ).slice(0, 30)

    function ShowButton({ s }: { s: ShowStub }) {
      return (
        <button onClick={() => selectShow(s)} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'1rem 1.25rem', background:'var(--surface)', border:'1px solid var(--border)', textAlign:'left', cursor:'var(--cursor-pointer)', width:'100%' }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--purple)' }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)' }}
        >
          <div>
            <p style={{ fontFamily:'var(--font-display)', fontSize:'1.1rem', color:'var(--text-strong)', textTransform:'uppercase', lineHeight:1.1 }}>{s.name}</p>
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginTop:'0.2rem' }}>{new Date(s.show_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
          </div>
          <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.12em', padding:'0.2rem 0.6rem', background: s.status === 'committed' ? 'rgba(128,0,218,0.15)' : 'rgba(0,200,100,0.12)', color: s.status === 'committed' ? 'var(--purple-hot)' : '#00c864', border: `1px solid ${s.status === 'committed' ? 'var(--purple)' : '#00c864'}` }}>{s.status.toUpperCase()}</span>
        </button>
      )
    }

    return (
      <div>
        {quickMatchModal}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.25rem', flexWrap:'wrap', gap:'0.75rem' }}>
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', margin:0 }}>Results Entry</h2>
          <button onClick={openQuickMatch} style={{ padding:'0.5rem 1.1rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}>⚡ Quick Match</button>
        </div>

        {/* Search mode tabs */}
        <div style={{ display:'flex', gap:'0.25rem', borderBottom:'1px solid var(--border)', marginBottom:'1.25rem' }}>
          {(['show', 'roster'] as const).map((mode) => (
            <button key={mode} onClick={() => { setSearchMode(mode); setSelectedRoster(null); setRosterShows([]) }}
              style={{ padding:'0.55rem 1rem', background:'transparent', border:'none', borderBottom:`2px solid ${searchMode === mode ? 'var(--purple-hot)' : 'transparent'}`, color: searchMode === mode ? 'var(--purple-hot)' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.7rem', fontWeight:700, letterSpacing:'0.12em', textTransform:'uppercase', cursor:'var(--cursor-pointer)' }}>
              {mode === 'show' ? 'By Show' : 'By Wrestler / Faction'}
            </button>
          ))}
        </div>

        {loadingShows ? (
          <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
        ) : searchMode === 'show' ? (
          shows.length === 0 ? (
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>No committed shows found. Book and commit a show first.</p>
          ) : (
            <>
              <div style={{ display:'flex', gap:'0.75rem', marginBottom:'1rem', flexWrap:'wrap', alignItems:'center' }}>
                <div style={{ display:'flex', gap:'0.35rem', flexWrap:'wrap' }}>
                  {['all', ...allYears].map(y => (
                    <button key={y} onClick={() => setYearFilter(y)}
                      style={{ padding:'0.3rem 0.75rem', background: yearFilter === y ? 'rgba(128,0,218,0.2)' : 'transparent', border:`1px solid ${yearFilter === y ? 'var(--purple)' : 'var(--border)'}`, color: yearFilter === y ? 'var(--purple-hot)' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>
                      {y === 'all' ? 'All' : y}
                    </button>
                  ))}
                </div>
                <input className="form-input" placeholder="Search shows…" value={showSearch} onChange={e => setShowSearch(e.target.value)}
                  style={{ fontSize:'0.7rem', flex:1, minWidth:160, maxWidth:280 }} />
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
                {filteredShows.map((s) => <Fragment key={s.id}>{ShowButton({ s })}</Fragment>)}
                {filteredShows.length === 0 && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No shows match your filters.</p>}
              </div>
            </>
          )
        ) : (
          /* By Wrestler / Faction mode */
          <div style={{ display:'grid', gridTemplateColumns:'280px 1fr', gap:'1.5rem', alignItems:'start' }}>
            {/* Left: roster picker */}
            <div>
              <input className="form-input" placeholder="Search wrestlers / factions…" value={rosterSearch} onChange={e => setRosterSearch(e.target.value)}
                style={{ fontSize:'0.7rem', marginBottom:'0.65rem' }} />
              <div style={{ display:'flex', flexDirection:'column', gap:'0.35rem', maxHeight:480, overflowY:'auto' }}>
                {filteredRoster.map((entry) => (
                  <button key={entry.id} onClick={() => loadShowsForRoster(entry)}
                    style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0.6rem 0.85rem', background: selectedRoster?.id === entry.id ? 'rgba(128,0,218,0.15)' : 'var(--surface)', border:`1px solid ${selectedRoster?.id === entry.id ? 'var(--purple)' : 'var(--border)'}`, textAlign:'left', cursor:'var(--cursor-pointer)' }}>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.7rem', color: selectedRoster?.id === entry.id ? 'var(--purple-hot)' : 'var(--text)', letterSpacing:'0.06em' }}>{entry.name}</span>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.52rem', color:'var(--text-dim)', letterSpacing:'0.12em', textTransform:'uppercase' }}>{entry.kind === 'team' ? 'Faction' : 'Wrestler'}</span>
                  </button>
                ))}
                {filteredRoster.length === 0 && rosterSearch && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.7rem', color:'var(--text-dim)', letterSpacing:'0.1em' }}>No matches.</p>}
                {!rosterSearch && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.1em', padding:'0.35rem' }}>Start typing to search…</p>}
              </div>
            </div>

            {/* Right: shows for selected entry */}
            <div>
              {!selectedRoster && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>Select a wrestler or faction to see their shows.</p>}
              {selectedRoster && (
                <>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--purple-hot)', letterSpacing:'0.15em', fontWeight:700, textTransform:'uppercase', marginBottom:'0.75rem' }}>
                    Shows — {selectedRoster.name}
                  </p>
                  {loadingRosterShows ? (
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>Loading…</p>
                  ) : rosterShows.length === 0 ? (
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>No committed or completed shows found for this person.</p>
                  ) : (
                    <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem' }}>
                      {rosterShows.map((s) => <Fragment key={s.id}>{ShowButton({ s })}</Fragment>)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      {quickMatchModal}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div>
          <button onClick={() => { setSelectedShow(null); setMatches([]) }} style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.12em', background:'none', border:'none', cursor:'var(--cursor-pointer)', padding:0, marginBottom:'0.5rem' }}>← All Shows</button>
          <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', lineHeight:1 }}>{selectedShow.name}</h2>
          <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginTop:'0.25rem' }}>{new Date(selectedShow.show_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>
        <div style={{ display:'flex', gap:'0.5rem', flexWrap:'wrap' }}>
          <button onClick={openQuickMatch} style={{ padding:'0.5rem 1rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)', whiteSpace:'nowrap' }}>⚡ Quick Match</button>
          <button className="btn btn-primary" onClick={submitResults} disabled={submitting || submitDone} style={{ padding:'0.65rem 1.5rem' }}>{submitting ? 'Saving…' : submitDone ? '✓ Results Saved' : 'Submit All Results'}</button>
        </div>
      </div>

      <div style={{ display:'flex', gap:'0.75rem', alignItems:'center', marginBottom:'1.25rem', padding:'1rem', background:'var(--surface)', border:'1px solid var(--border)', flexWrap:'wrap' }}>
        <div style={{ flex:1, minWidth:240 }}>
          <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.15em', marginBottom:'0.3rem' }}>▶ YOUTUBE STREAM URL</p>
          <input className="form-input" placeholder="https://www.youtube.com/watch?v=..." value={streamUrl} onChange={(e) => { setStreamUrl(e.target.value); setStreamSaved(false) }} style={{ fontSize:'0.72rem' }} />
        </div>
        <button onClick={saveStreamUrl} disabled={savingStream} style={{ padding:'0.5rem 1rem', background: streamSaved ? 'rgba(0,200,100,0.15)' : 'rgba(128,0,218,0.15)', border:`1px solid ${streamSaved ? '#00c864' : 'var(--purple)'}`, color: streamSaved ? '#00c864' : 'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', flexShrink:0 }}>{savingStream ? 'Saving…' : streamSaved ? '✓ Saved' : 'Save URL'}</button>
      </div>

      {submitError && <div style={{ padding:'0.75rem 1rem', background:'rgba(255,51,85,0.1)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>✕ {submitError}</div>}

      {loadingMatches ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading matchcard…</p>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem' }}>
          {matches.map((match, idx) => {
            const form = forms[match.id] ?? { winner_mp_id:'', defeat_type:'', rating:'', notes:'', add_to_story_board:false }
            const isMainEvent = idx === matches.length - 1
            return (
              <div key={match.id} style={{ background:'var(--surface)', border:`2px solid ${isMainEvent ? 'var(--gold)' : 'var(--border)'}`, padding:'1.25rem' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', flexWrap:'wrap', gap:'0.5rem' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
                    <span style={{ fontFamily:'var(--font-display)', fontSize:'1rem', color: isMainEvent ? 'var(--gold)' : 'var(--text-dim)', textTransform:'uppercase' }}>{isMainEvent ? '★ Main Event' : `Match ${match.match_number}`}</span>
                    {editingMatch === match.id ? (
                      <select className="form-input form-select" value={match.match_type} onChange={e => updateMatchType(match.id, e.target.value)} style={{ padding:'0.25rem 1.8rem 0.25rem 0.5rem', fontSize:'0.62rem', width:'auto' }}>
                        {MATCH_TYPES.map(t => <option key={t}>{t}</option>)}
                      </select>
                    ) : (
                      <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--purple-hot)', letterSpacing:'0.12em' }}>{match.match_type}{match.stipulation ? ` · ${match.stipulation}` : ''}{match.is_title_match ? ' · 🏆 Title' : ''}</span>
                    )}
                    <button onClick={() => setEditingMatch(editingMatch === match.id ? null : match.id)}
                      style={{ padding:'0.2rem 0.6rem', background: editingMatch === match.id ? 'rgba(255,201,51,0.15)' : 'transparent', border:`1px solid ${editingMatch === match.id ? 'var(--gold)' : 'var(--border)'}`, color: editingMatch === match.id ? 'var(--gold)' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.54rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>
                      {editingMatch === match.id ? 'Done' : 'Edit'}
                    </button>
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.12em' }}>RATING</span>
                    <select className="form-input form-select" value={form.rating} onChange={(e) => updateForm(match.id, { rating: e.target.value })} style={{ padding:'0.3rem 2rem 0.3rem 0.6rem', fontSize:'0.65rem', width:'auto' }}>{RATINGS.map((r) => <option key={r} value={r}>{r || '—'}</option>)}</select>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)' }}>/ 5.0</span>
                  </div>
                </div>
                <div style={{ marginBottom:'1rem' }}>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.15em', marginBottom:'0.5rem' }}>WINNER</p>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:'0.5rem' }}>
                    {match.participants.filter(p => !p.team_id).map((p, _i, wrestlerParts) => {
                      // Highlight everyone who will be saved as a winner: the whole winning side
                      // (e.g. both tag partners), or all members of a faction picked directly.
                      const winnerFaction = match.participants.find(fp => fp.team_id && fp.mp_id === form.winner_mp_id)
                      let selected = form.winner_mp_id === p.mp_id
                      if (winnerFaction) {
                        selected = !!p.wrestler_id && teamMemberships.some(m => m.teamId === winnerFaction.team_id && m.wrestlerId === p.wrestler_id)
                      } else if (form.winner_mp_id) {
                        const perSide = getParticipantsPerSide(match.match_type, wrestlerParts.length)
                        const winnerIdx = wrestlerParts.findIndex(w => w.mp_id === form.winner_mp_id)
                        const myIdx = wrestlerParts.indexOf(p)
                        let start = 0
                        for (const n of perSide) {
                          if (winnerIdx >= start && winnerIdx < start + n) { selected = myIdx >= start && myIdx < start + n; break }
                          start += n
                        }
                      }
                      return editingMatch === match.id ? (
                        <div key={p.mp_id} style={{ display:'flex', alignItems:'center', gap:'0.25rem', padding:'0.35rem 0.75rem', background:'var(--surface-2)', border:'1px solid var(--border)' }}>
                          <span style={{ fontFamily:'var(--font-display)', fontSize:'0.82rem', color:'var(--text-muted)', textTransform:'uppercase' }}>{p.name}</span>
                          <button type="button" onClick={() => removeParticipant(match.id, p.mp_id)}
                            style={{ background:'none', border:'none', color:'var(--accent-red)', fontSize:'0.75rem', cursor:'var(--cursor-pointer)', padding:'0 2px', lineHeight:1, flexShrink:0 }}
                            title="Remove participant">✕</button>
                        </div>
                      ) : (
                        <button key={p.mp_id} type="button" onClick={() => updateForm(match.id, { winner_mp_id: p.mp_id })} style={{ padding:'0.5rem 1rem', background: selected ? 'rgba(0,200,100,0.15)' : 'var(--surface-2)', border:`1px solid ${selected ? '#00c864' : 'var(--border)'}`, color: selected ? '#00c864' : 'var(--text-muted)', fontFamily:'var(--font-display)', fontSize:'0.85rem', textTransform:'uppercase', cursor:'var(--cursor-pointer)' }}>{selected && '✓ '}{p.name}</button>
                      )
                    })}
                    {editingMatch !== match.id && (
                      <button type="button" onClick={() => updateForm(match.id, { winner_mp_id: '' })} style={{ padding:'0.5rem 1rem', background: form.winner_mp_id === '' ? 'rgba(245,158,11,0.15)' : 'var(--surface-2)', border:`1px solid ${form.winner_mp_id === '' ? '#f59e0b' : 'var(--border)'}`, color: form.winner_mp_id === '' ? '#f59e0b' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>Draw / No Contest</button>
                    )}
                  </div>
                  {(() => {
                    const factionParts = match.participants.filter(p => !!p.team_id)
                    if (factionParts.length === 0) return null
                    const wrestlerParts = match.participants.filter(p => !p.team_id)
                    const perSide = getParticipantsPerSide(match.match_type, wrestlerParts.length)
                    const winnerIdx = form.winner_mp_id ? wrestlerParts.findIndex(p => p.mp_id === form.winner_mp_id) : -1
                    let winningSide = -1
                    if (winnerIdx >= 0) {
                      let cum = 0
                      for (let s = 0; s < perSide.length; s++) { cum += perSide[s]; if (winnerIdx < cum) { winningSide = s; break } }
                    }
                    return (
                      <div style={{ display:'flex', flexWrap:'wrap', gap:'0.5rem', marginTop:'0.5rem', alignItems:'center' }}>
                        <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>FACTION</span>
                        {factionParts.map(fp => {
                          const memberIds = new Set(teamMemberships.filter(m => m.teamId === fp.team_id).map(m => m.wrestlerId))
                          let factionSide = -1; let wIdx = 0
                          for (let s = 0; s < perSide.length; s++) {
                            if (wrestlerParts.slice(wIdx, wIdx + perSide[s]).some(p => p.wrestler_id && memberIds.has(p.wrestler_id))) { factionSide = s; break }
                            wIdx += perSide[s]
                          }
                          const directSelected = form.winner_mp_id === fp.mp_id
                          const computedResult = form.winner_mp_id === '' ? 'draw' : (directSelected || (factionSide >= 0 && factionSide === winningSide)) ? 'winner' : 'loser'
                          const isWin = computedResult === 'winner'; const isDraw = computedResult === 'draw'
                          return (
                            <button key={fp.mp_id} type="button" onClick={() => updateForm(match.id, { winner_mp_id: fp.mp_id })} style={{ padding:'0.35rem 0.75rem', background: isWin ? 'rgba(0,200,100,0.1)' : isDraw ? 'rgba(245,158,11,0.1)' : 'var(--surface-2)', border:`1px solid ${isWin ? '#00c864' : isDraw ? '#f59e0b' : 'var(--border)'}`, display:'flex', alignItems:'center', gap:'0.4rem', cursor:'var(--cursor-pointer)' }}>
                              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.45rem', fontWeight:700, letterSpacing:'0.08em', padding:'1px 4px', background:'rgba(128,0,218,0.2)', color:'var(--purple-hot)' }}>FACTION</span>
                              <span style={{ fontFamily:'var(--font-display)', fontSize:'0.82rem', color: isWin ? '#00c864' : isDraw ? '#f59e0b' : 'var(--text-muted)', textTransform:'uppercase' }}>{isWin ? '✓ ' : ''}{fp.name}</span>
                            </button>
                          )
                        })}
                      </div>
                    )
                  })()}
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'160px 1fr', gap:'1rem', alignItems:'start' }}>
                  <div>
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.15em', marginBottom:'0.35rem' }}>FINISH</p>
                    <select className="form-input form-select" value={form.defeat_type} onChange={(e) => updateForm(match.id, { defeat_type: e.target.value })} style={{ padding:'0.35rem 2rem 0.35rem 0.6rem', fontSize:'0.68rem', width:'100%' }}>{DEFEAT_TYPES.map((d) => <option key={d} value={d}>{d || '— Select —'}</option>)}</select>
                  </div>
                  <div>
                    <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.35rem' }}>
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>MATCH NOTES</p>
                      <label style={{ display:'flex', alignItems:'center', gap:'0.4rem', cursor:'var(--cursor-pointer)' }}>
                        <input type="checkbox" checked={form.add_to_story_board} onChange={(e) => updateForm(match.id, { add_to_story_board: e.target.checked })} style={{ accentColor:'var(--purple-hot)' }} />
                        <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color: form.add_to_story_board ? 'var(--purple-hot)' : 'var(--text-dim)', letterSpacing:'0.1em' }}>Add to Story Board</span>
                      </label>
                    </div>
                    <textarea className="form-input form-textarea" placeholder="Key moments, angles, post-match happenings…" value={form.notes} onChange={(e) => updateForm(match.id, { notes: e.target.value })} style={{ fontSize:'0.72rem', minHeight:64, resize:'vertical' }} />
                  </div>
                </div>
                {/* Fines panel */}
                {(() => {
                  const fines = matchFines[match.id] ?? []
                  const allParts = match.participants.filter(p => !p.team_id)
                  const factionParts = match.participants.filter(p => !!p.team_id)
                  return (
                    <div style={{ marginTop:'0.75rem', padding:'0.75rem', background:'rgba(255,51,85,0.04)', border:'1px solid rgba(255,51,85,0.2)' }}>
                      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom: fines.length > 0 || addingFine === match.id ? '0.5rem' : 0 }}>
                        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'rgba(255,51,85,0.8)', letterSpacing:'0.15em', fontWeight:700 }}>FINES{fines.length > 0 ? ` (${fines.length})` : ''}</p>
                        {addingFine !== match.id && (
                          <button onClick={() => { setAddingFine(match.id); setNewFine({ participant_key: '', amount: '', reason: '' }) }} style={{ padding:'0.2rem 0.6rem', background:'transparent', border:'1px solid rgba(255,51,85,0.4)', color:'rgba(255,51,85,0.8)', fontFamily:'var(--font-meta)', fontSize:'0.54rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}>+ Add Fine</button>
                        )}
                      </div>
                      {fines.length > 0 && (
                        <div style={{ display:'flex', flexDirection:'column', gap:'0.3rem', marginBottom: addingFine === match.id ? '0.5rem' : 0 }}>
                          {fines.map((f, i) => (
                            <div key={i} style={{ display:'flex', alignItems:'center', gap:'0.5rem', padding:'0.3rem 0.5rem', background:'rgba(0,0,0,0.2)', border:'1px solid rgba(255,51,85,0.15)' }}>
                              <span style={{ fontFamily:'var(--font-display)', fontSize:'0.78rem', color:'var(--accent-red)', textTransform:'uppercase', flexShrink:0 }}>${f.amount}</span>
                              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.68rem', color:'var(--text-strong)', fontWeight:700, flexShrink:0 }}>{f.name}</span>
                              <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{f.reason}</span>
                              {!f.id && (
                                <button onClick={() => setMatchFines(prev => ({ ...prev, [match.id]: (prev[match.id] ?? []).filter((_, j) => j !== i) }))} style={{ background:'none', border:'none', color:'var(--text-dim)', fontSize:'0.75rem', cursor:'var(--cursor-pointer)', flexShrink:0, lineHeight:1 }}>×</button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {addingFine === match.id && (
                        <div style={{ display:'flex', gap:'0.4rem', alignItems:'center', flexWrap:'wrap' }}>
                          <select className="form-input form-select" value={newFine.participant_key} onChange={e => setNewFine(p => ({ ...p, participant_key: e.target.value }))} style={{ padding:'0.3rem 1.8rem 0.3rem 0.5rem', fontSize:'0.65rem', flex:'0 0 auto', minWidth:120 }}>
                            <option value="">— Person —</option>
                            {allParts.map(p => <option key={p.mp_id} value={`w:${p.wrestler_id}:${p.name}`}>{p.name}</option>)}
                            {factionParts.map(p => <option key={p.mp_id} value={`t:${p.team_id}:${p.name}`}>{p.name} (Faction)</option>)}
                          </select>
                          <div style={{ display:'flex', alignItems:'center', gap:'0.15rem', flexShrink:0 }}>
                            <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--text-dim)' }}>$</span>
                            <input className="form-input" type="number" min="0" placeholder="Amount" value={newFine.amount} onChange={e => setNewFine(p => ({ ...p, amount: e.target.value }))} style={{ fontSize:'0.65rem', width:70 }} />
                          </div>
                          <input className="form-input" placeholder="Reason…" value={newFine.reason} onChange={e => setNewFine(p => ({ ...p, reason: e.target.value }))} style={{ fontSize:'0.65rem', flex:1, minWidth:120 }} />
                          <button onClick={() => {
                            if (!newFine.participant_key || !newFine.amount) return
                            const [kind, id, name] = newFine.participant_key.split(':')
                            const fine: MatchFine = { wrestler_id: kind === 'w' ? id : null, team_id: kind === 't' ? id : null, name, amount: newFine.amount, reason: newFine.reason }
                            setMatchFines(prev => ({ ...prev, [match.id]: [...(prev[match.id] ?? []), fine] }))
                            setNewFine({ participant_key: '', amount: '', reason: '' }); setAddingFine(null)
                          }} style={{ padding:'0.3rem 0.65rem', background:'rgba(255,51,85,0.15)', border:'1px solid rgba(255,51,85,0.4)', color:'rgba(255,51,85,0.9)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, cursor:'var(--cursor-pointer)', flexShrink:0 }}>Add</button>
                          <button onClick={() => setAddingFine(null)} style={{ padding:'0.3rem 0.65rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', cursor:'var(--cursor-pointer)', flexShrink:0 }}>Cancel</button>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* Cash In panel */}
                {mitbTitles.length > 0 && (
                  <div style={{ marginTop:'0.75rem', padding:'0.65rem 0.85rem', background:'rgba(245,158,11,0.05)', border:'1px solid rgba(245,158,11,0.25)', display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
                    <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--gold)', flexShrink:0 }}>💼 CASH IN</span>
                    <select
                      className="form-input form-select"
                      value={form.cash_in_title_id}
                      onChange={e => updateForm(match.id, { cash_in_title_id: e.target.value })}
                      style={{ fontSize:'0.68rem', flex:1, minWidth:180, padding:'0.3rem 2rem 0.3rem 0.6rem' }}
                    >
                      <option value=''>— No Cash In —</option>
                      {mitbTitles.map(t => <option key={t.titleId} value={t.titleId}>{t.titleName} ({t.holderName})</option>)}
                    </select>
                    {form.cash_in_title_id && <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--gold)', letterSpacing:'0.08em' }}>Briefcase will be vacated on save</span>}
                  </div>
                )}

                {/* Winner Image Upload */}
                <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', marginTop:'0.75rem', flexWrap:'wrap', padding:'0.5rem 0.85rem', background:'rgba(128,0,218,0.04)', border:'1px solid rgba(128,0,218,0.18)' }}>
                  {matchWinnerImages[match.id] && (
                    <img src={matchWinnerImages[match.id]!} alt="winner" style={{ width:48, height:48, objectFit:'cover', objectPosition:'top', border:'1px solid var(--border)', flexShrink:0 }} />
                  )}
                  <label style={{ display:'flex', alignItems:'center', gap:'0.5rem', cursor:'var(--cursor-pointer)', flexShrink:0 }}>
                    <input type="file" accept="image/*" style={{ display:'none' }} onChange={e => uploadMatchImage(match.id, e)} disabled={uploadingMatchImage === match.id} />
                    <span style={{ padding:'0.3rem 0.75rem', background:'rgba(128,0,218,0.1)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', opacity: uploadingMatchImage === match.id ? 0.6 : 1 }}>
                      {uploadingMatchImage === match.id ? 'Uploading…' : matchWinnerImages[match.id] ? 'Change Winner Image' : 'Upload Winner Image'}
                    </span>
                  </label>
                  <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.08em' }}>Overrides wrestler render in news</span>
                  {matchImageError && <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--accent-red)', letterSpacing:'0.05em' }}>{matchImageError}</span>}
                </div>

                {/* Add Participant panel */}
                {addingTo === match.id ? (
                  <div style={{ marginTop:'0.75rem', padding:'0.75rem', background:'rgba(128,0,218,0.06)', border:'1px solid var(--purple)' }}>
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--purple-hot)', letterSpacing:'0.15em', fontWeight:700, marginBottom:'0.5rem' }}>ADD PARTICIPANT — RUN IN / CASH IN</p>
                    <div style={{ display:'flex', gap:'0.5rem', marginBottom:'0.5rem', flexWrap:'wrap' }}>
                      <input className="form-input" placeholder="Search roster…" value={addSearch} onChange={e => setAddSearch(e.target.value)} style={{ flex:1, minWidth:180, fontSize:'0.72rem' }} autoFocus />
                      <button onClick={() => { setAddingTo(null); setAddSearch(''); setAddWriteIn('') }} style={{ padding:'0.35rem 0.75rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                    </div>
                    <div style={{ maxHeight:160, overflowY:'auto', display:'flex', flexDirection:'column', gap:'0.25rem', marginBottom:'0.5rem' }}>
                      {rosterEntries.filter(e => !addSearch || e.name.toLowerCase().includes(addSearch.toLowerCase())).map(entry => (
                        <button key={entry.id} onClick={() => addParticipant(match.id, entry)} disabled={addingEntry} style={{ textAlign:'left', padding:'0.35rem 0.75rem', background:'var(--surface)', border:'1px solid var(--border)', color:'var(--text-muted)', fontFamily:'var(--font-meta)', fontSize:'0.7rem', cursor:'var(--cursor-pointer)', display:'flex', justifyContent:'space-between', alignItems:'center' }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--purple)' }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)' }}
                        >
                          <span>{entry.name}</span>
                          <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.52rem', color:'var(--text-dim)', letterSpacing:'0.08em' }}>{entry.kind === 'team' ? 'FACTION' : 'WRESTLER'}</span>
                        </button>
                      ))}
                    </div>
                    <div style={{ display:'flex', gap:'0.5rem', alignItems:'center' }}>
                      <input className="form-input" placeholder="Write-in name (mystery entrant)…" value={addWriteIn} onChange={e => setAddWriteIn(e.target.value)} style={{ flex:1, fontSize:'0.68rem' }} />
                      <button onClick={() => addWriteIn.trim() && addParticipant(match.id, null, addWriteIn.trim())} disabled={addingEntry || !addWriteIn.trim()} style={{ padding:'0.35rem 0.75rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, cursor:'var(--cursor-pointer)' }}>Add Write-In</button>
                    </div>
                  </div>
                ) : (
                  <button onClick={() => { setAddingTo(match.id); setAddSearch('') }} style={{ marginTop:'0.75rem', padding:'0.35rem 0.85rem', background:'transparent', border:'1px dashed rgba(128,0,218,0.4)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', width:'100%' }}>
                    + Add Participant (Run In / Cash In)
                  </button>
                )}

                <div style={{ display:'flex', justifyContent:'flex-end', marginTop:'0.75rem' }}>
                  <button
                    onClick={() => saveMatch(match.id)}
                    disabled={savingMatch === match.id}
                    style={{ padding:'0.4rem 1rem', background: savedMatch === match.id ? 'rgba(0,200,100,0.15)' : 'rgba(128,0,218,0.12)', border:`1px solid ${savedMatch === match.id ? '#00c864' : 'var(--purple)'}`, color: savedMatch === match.id ? '#00c864' : 'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.6rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)' }}
                  >
                    {savingMatch === match.id ? '…' : savedMatch === match.id ? '✓ Saved' : 'Save Match'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
