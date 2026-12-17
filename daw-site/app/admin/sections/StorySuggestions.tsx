'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'

/* ── Story Suggestions (Admin) ───────────────────────── */

interface SuggestionMessage { id: string; user_id: string; display_name: string; message: string; created_at: string }

interface SuggestionRow { id: string; submitted_by: string | null; wrestler_id: string | null; team_id: string | null; body: string; status: string; created_at: string; image_url?: string | null; submitter_name?: string | null; wrestler_name?: string | null; team_name?: string | null; messages?: SuggestionMessage[] }
const suggMetaStyle: React.CSSProperties = { fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.12em' }
const suggDimStyle: React.CSSProperties  = { ...suggMetaStyle, color: 'var(--text-dim)' }
const ERRSTYLE: React.CSSProperties = { color: 'var(--accent-red)', border: '1px solid rgba(200,0,0,0.4)', background: 'rgba(200,0,0,0.08)', padding: '0.5rem 0.75rem' }

function SuggestionCard({ s, inDumpster, acting, chatEnabled, onApprove, onReject, onRecall, onAcknowledge, onComplete, onReopen, onSendMessage }: {
  s: SuggestionRow
  inDumpster?: boolean
  acting: string | null
  chatEnabled?: boolean
  onApprove: (s: SuggestionRow) => void
  onReject: (s: SuggestionRow) => void
  onRecall: (s: SuggestionRow) => void
  onAcknowledge?: (s: SuggestionRow) => void
  onComplete?: (s: SuggestionRow) => void
  onReopen?: (s: SuggestionRow) => void
  onSendMessage?: (suggId: string, body: string) => Promise<void>
}) {
  const [chatOpen, setChatOpen]   = useState(false)
  const [msgDraft, setMsgDraft]   = useState('')
  const [sendingMsg, setSendingMsg] = useState(false)

  const isApproved     = s.status === 'approved'
  const isRejected     = s.status === 'rejected'
  const isAcknowledged = s.status === 'acknowledged'
  const isCompleted    = s.status === 'completed'
  const isActive       = isApproved && !inDumpster   // an approved story that is still running
  // Chat is live while in discussion or while the approved story runs; a completed story keeps its thread read-only
  const chatLive    = chatEnabled && !inDumpster && (isAcknowledged || isActive)
  const chatHistory = chatEnabled && isCompleted && (s.messages?.length ?? 0) > 0
  const bodyColor  = inDumpster ? (isCompleted ? 'var(--text-dim)' : 'var(--purple-hot)') : 'var(--text-muted)'
  const leftBorder = inDumpster
    ? (isCompleted ? 'var(--gold)' : 'var(--purple)')
    : isActive ? '#00c864' : isAcknowledged ? '#3b82f6' : 'var(--gold)'

  async function handleSend() {
    if (!msgDraft.trim() || sendingMsg) return
    setSendingMsg(true)
    await onSendMessage?.(s.id, msgDraft.trim())
    setMsgDraft('')
    setSendingMsg(false)
  }

  return (
    <div style={{ padding: '1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${leftBorder}`, opacity: inDumpster ? 0.82 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {s.submitter_name && <span style={{ ...suggMetaStyle, color: 'var(--gold)', fontWeight: 700 }}>{s.submitter_name}</span>}
          {s.wrestler_name && <span style={{ ...suggDimStyle, padding: '0.1rem 0.4rem', background: 'rgba(128,0,218,0.1)', border: '1px solid var(--border)' }}>{s.wrestler_name}</span>}
          {s.team_name && <span style={{ ...suggDimStyle, padding: '0.1rem 0.4rem', background: 'rgba(128,0,218,0.1)', border: '1px solid var(--border)' }}>{s.team_name}</span>}
          {isAcknowledged && !inDumpster && (
            <span style={{ ...suggMetaStyle, fontWeight: 700, letterSpacing: '0.15em', color: '#3b82f6', padding: '0.1rem 0.45rem', border: '1px solid #3b82f6', background: 'rgba(59,130,246,0.08)' }}>
              💬 IN DISCUSSION
            </span>
          )}
          {isActive && (
            <span style={{ ...suggMetaStyle, fontWeight: 700, letterSpacing: '0.15em', color: '#00c864', padding: '0.1rem 0.45rem', border: '1px solid #00c864', background: 'rgba(0,200,100,0.08)' }}>
              ✓ APPROVED — IN THE STORY
            </span>
          )}
          {inDumpster && (
            <span style={{ ...suggMetaStyle, fontWeight: 700, letterSpacing: '0.15em', color: isCompleted ? 'var(--gold)' : 'var(--purple-hot)', padding: '0.1rem 0.45rem', border: `1px solid ${isCompleted ? 'var(--gold)' : 'var(--purple)'}`, background: isCompleted ? 'rgba(255,201,51,0.08)' : 'rgba(128,0,218,0.1)' }}>
              {isCompleted ? '★ COMPLETED' : '✕ REJECTED'}
            </span>
          )}
        </div>
        <span style={suggDimStyle}>{new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
      </div>
      <p style={{ fontSize: '0.85rem', color: bodyColor, lineHeight: 1.6, marginBottom: s.image_url ? '0.5rem' : '0.75rem', textDecoration: inDumpster && isRejected ? 'line-through' : 'none' }}>{s.body}</p>
      {s.image_url && (
        <div style={{ marginBottom: '0.75rem' }}>
          <img src={s.image_url} alt="Suggestion attachment" style={{ maxWidth: '100%', maxHeight: 200, objectFit: 'cover', border: '1px solid var(--border)', display: 'block' }} />
        </div>
      )}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {!inDumpster && !isActive && (<>
          <button className="btn btn-primary" style={{ fontSize: '0.65rem', padding: '0.4rem 0.85rem' }} disabled={acting === s.id} onClick={() => onApprove(s)}>Approve → Story Board</button>
          <button className="btn" style={{ fontSize: '0.65rem', padding: '0.4rem 0.85rem', background: 'rgba(200,0,0,0.12)', border: '1px solid rgba(200,0,0,0.4)', color: 'var(--accent-red)' }} disabled={acting === s.id} onClick={() => onReject(s)}>Reject</button>
          {chatEnabled && !isAcknowledged && (
            <button className="btn" style={{ fontSize: '0.65rem', padding: '0.4rem 0.85rem', background: 'rgba(59,130,246,0.1)', border: '1px solid #3b82f6', color: '#3b82f6' }} disabled={acting === s.id} onClick={() => onAcknowledge?.(s)}>
              💬 Open Discussion
            </button>
          )}
        </>)}
        {isActive && (
          <button className="btn btn-primary" style={{ fontSize: '0.65rem', padding: '0.4rem 0.85rem' }} disabled={acting === s.id} onClick={() => onComplete?.(s)}>
            {acting === s.id ? '…' : '★ Mark story completed'}
          </button>
        )}
        {(isActive || (inDumpster && !isCompleted)) && (
          <button className="btn" style={{ fontSize: '0.62rem', padding: '0.35rem 0.75rem', background: 'rgba(128,0,218,0.08)', border: '1px solid var(--border)', color: 'var(--text-dim)' }} disabled={acting === s.id} onClick={() => onRecall(s)}>
            {acting === s.id ? '…' : '↩ Recall to Queue'}
          </button>
        )}
        {inDumpster && isCompleted && (
          <button className="btn" style={{ fontSize: '0.62rem', padding: '0.35rem 0.75rem', background: 'rgba(0,200,100,0.08)', border: '1px solid #00c864', color: '#00c864' }} disabled={acting === s.id} onClick={() => onReopen?.(s)}>
            {acting === s.id ? '…' : '↻ Reopen story'}
          </button>
        )}
        {(chatLive || chatHistory) && (
          <button onClick={() => setChatOpen(v => !v)} style={{ fontSize: '0.62rem', padding: '0.35rem 0.75rem', background: chatOpen ? 'rgba(59,130,246,0.15)' : 'rgba(59,130,246,0.07)', border: '1px solid #3b82f6', color: '#3b82f6', fontFamily: 'var(--font-meta)', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)' }}>
            💬 {chatOpen ? 'Hide Chat' : `Chat${(s.messages?.length ?? 0) > 0 ? ` (${s.messages!.length})` : ''}`}
          </button>
        )}
      </div>

      {/* Chat thread */}
      {(chatLive || chatHistory) && chatOpen && (
        <div style={{ marginTop: '0.85rem', borderTop: '1px solid rgba(59,130,246,0.2)', paddingTop: '0.75rem' }}>
          {(s.messages ?? []).length === 0 ? (
            <p style={{ ...suggDimStyle, marginBottom: '0.65rem' }}>No messages yet{chatLive ? ' — start the discussion below.' : '.'}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.65rem' }}>
              {(s.messages ?? []).map(m => {
                const isAdminMsg = m.user_id !== s.submitted_by
                return (
                  <div key={m.id} style={{ padding: '0.5rem 0.75rem', background: isAdminMsg ? 'rgba(128,0,218,0.08)' : 'rgba(59,130,246,0.07)', border: `1px solid ${isAdminMsg ? 'rgba(128,0,218,0.2)' : 'rgba(59,130,246,0.2)'}`, borderLeft: `3px solid ${isAdminMsg ? 'var(--purple)' : '#3b82f6'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                      <span style={{ ...suggMetaStyle, color: isAdminMsg ? 'var(--purple-hot)' : '#3b82f6', fontWeight: 700 }}>{isAdminMsg ? '★ Creative Team' : m.display_name}</span>
                      <span style={suggDimStyle}>{new Date(m.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>{m.message}</p>
                  </div>
                )
              })}
            </div>
          )}
          {chatLive ? <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              className="form-input"
              placeholder="Reply to fan…"
              value={msgDraft}
              onChange={e => setMsgDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
              style={{ flex: 1, fontSize: '0.72rem' }}
            />
            <button
              onClick={handleSend}
              disabled={!msgDraft.trim() || sendingMsg}
              style={{ padding: '0.4rem 0.85rem', background: 'rgba(128,0,218,0.2)', border: '1px solid var(--purple)', color: 'var(--purple-hot)', fontFamily: 'var(--font-meta)', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', opacity: (!msgDraft.trim() || sendingMsg) ? 0.5 : 1, flexShrink: 0 }}
            >{sendingMsg ? '…' : 'Send'}</button>
          </div> : <p style={suggDimStyle}>Story completed. The discussion is closed.</p>}
        </div>
      )}
    </div>
  )
}

export function StorySuggestions() {
  const [rows, setRows]                 = useState<SuggestionRow[]>([])
  const [loading, setLoading]           = useState(true)
  const [acting, setActing]             = useState<string | null>(null)
  const [showDumpster, setShowDumpster] = useState(false)
  const [chatEnabled, setChatEnabled]   = useState(false)
  const [err, setErr]                   = useState<string | null>(null)
  const pending  = rows.filter(s => s.status === 'pending' || s.status === 'acknowledged')
  const active   = rows.filter(s => s.status === 'approved')
  const dumpster = rows.filter(s => s.status === 'rejected' || s.status === 'completed').reverse()

  const fetchAll = useCallback(async () => {
    setLoading(true)
    const [{ data }, { data: chatSetting }] = await Promise.all([
      supabase.from('story_suggestions').select('*').order('created_at', { ascending: true }),
      supabase.from('site_settings').select('value').eq('key', 'suggestion_chat_enabled').maybeSingle(),
    ])
    if (!data) { setLoading(false); return }

    const chatOn = chatSetting?.value === 'true'
    setChatEnabled(chatOn)

    const submitterIds = [...new Set(data.map((s) => s.submitted_by).filter(Boolean))] as string[]
    const wrestlerIds  = [...new Set(data.map((s) => s.wrestler_id).filter(Boolean))] as string[]
    const teamIds      = [...new Set(data.map((s) => s.team_id).filter(Boolean))] as string[]

    const [pRes, wRes, tRes] = await Promise.all([
      submitterIds.length ? supabase.from('profiles').select('id, display_name').in('id', submitterIds) : Promise.resolve({ data: [] }),
      wrestlerIds.length  ? supabase.from('wrestlers').select('id, name').in('id', wrestlerIds) : Promise.resolve({ data: [] }),
      teamIds.length      ? supabase.from('teams').select('id, name').in('id', teamIds)         : Promise.resolve({ data: [] }),
    ])

    const profileMap: Record<string, string> = {}
    for (const p of pRes.data ?? []) { if (p.display_name) profileMap[p.id] = p.display_name }
    const wrestlerMap: Record<string, string> = {}
    for (const w of wRes.data ?? []) { wrestlerMap[w.id] = w.name }
    const teamMap: Record<string, string> = {}
    for (const t of tRes.data ?? []) { teamMap[t.id] = t.name }

    const enriched = data.map((s) => ({
      ...s,
      submitter_name: s.submitted_by ? (profileMap[s.submitted_by] ?? null) : null,
      wrestler_name:  s.wrestler_id  ? (wrestlerMap[s.wrestler_id]  ?? null) : null,
      team_name:      s.team_id      ? (teamMap[s.team_id]          ?? null) : null,
      messages: [] as SuggestionMessage[],
    }))

    // Load messages for acknowledged suggestions
    if (chatOn) {
      const acknowledgedIds = enriched.filter(s => ['acknowledged', 'approved', 'completed'].includes(s.status)).map(s => s.id)
      if (acknowledgedIds.length > 0) {
        const { data: msgs } = await supabase
          .from('suggestion_messages')
          .select('id, user_id, display_name, message, created_at, suggestion_id')
          .in('suggestion_id', acknowledgedIds)
          .order('created_at', { ascending: true })
        const msgMap: Record<string, SuggestionMessage[]> = {}
        for (const m of msgs ?? []) {
          if (!msgMap[m.suggestion_id]) msgMap[m.suggestion_id] = []
          msgMap[m.suggestion_id].push(m)
        }
        for (const s of enriched) { s.messages = msgMap[s.id] ?? [] }
      }
    }

    setRows(enriched)
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  async function updateSuggestionStatus(id: string, status: string): Promise<boolean> {
    const res = await fetch('/api/admin/update-suggestion', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    return res.ok
  }

  // Change a status, and only update the screen if the server accepted it
  const changeStatus = useCallback(async (s: SuggestionRow, status: string, failMsg: string) => {
    setActing(s.id); setErr(null)
    const ok = await updateSuggestionStatus(s.id, status)
    if (ok) setRows(prev => prev.map(x => x.id === s.id ? { ...x, status } : x))
    else setErr(failMsg)
    setActing(null)
  }, [])
  const acknowledge = (s: SuggestionRow) => changeStatus(s, 'acknowledged', 'Could not open the discussion. Nothing was changed.')
  const reject   = (s: SuggestionRow) => changeStatus(s, 'rejected', 'Could not reject the suggestion. Nothing was changed.')
  const recall   = (s: SuggestionRow) => changeStatus(s, 'pending', 'Could not recall the suggestion. Nothing was changed.')
  const complete = (s: SuggestionRow) => changeStatus(s, 'completed', 'Could not mark the story completed. Nothing was changed. If this keeps happening, the status rule on story_suggestions may not allow "completed" yet.')
  const reopen   = (s: SuggestionRow) => changeStatus(s, 'approved', 'Could not reopen the story. Nothing was changed.')

  const sendAdminMessage = useCallback(async (suggId: string, body: string) => {
    const res = await fetch('/api/suggestion-message', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suggestion_id: suggId, message: body, from_admin: true }),
    })
    if (res.ok) {
      const newMsg: SuggestionMessage = {
        id: `tmp-${Date.now()}`, user_id: 'admin', display_name: 'Creative Team',
        message: body, created_at: new Date().toISOString(),
      }
      setRows(prev => prev.map(s => s.id === suggId ? { ...s, messages: [...(s.messages ?? []), newMsg] } : s))
    }
  }, [])

  const approve = useCallback(async (s: SuggestionRow) => {
    setActing(s.id); setErr(null)
    const subjectName = s.wrestler_name ?? s.team_name ?? 'Unknown'
    // The note carries the fan as its author, so it can be traced after approval
    const note = {
      note_type: 'Owner Suggestion',
      title: `Owner Suggestion — ${subjectName}${s.submitter_name ? ` (from ${s.submitter_name})` : ''}`,
      body: s.body,
      wrestler_ids: s.wrestler_id ? [s.wrestler_id] : [],
      team_ids: s.team_id ? [s.team_id] : [],
      priority: 'normal',
      created_by: s.submitted_by,
    }
    // Recall or a retry must not create a second note for the same idea
    let find = supabase.from('story_notes').select('id').eq('note_type', 'Owner Suggestion').eq('body', s.body)
    find = s.submitted_by ? find.eq('created_by', s.submitted_by) : find.is('created_by', null)
    const { data: existing, error: findErr } = await find.limit(1)
    if (findErr) { setErr(`Could not check Story Development, so the suggestion stays in the queue. ${findErr.message}`); setActing(null); return }
    let noteId = existing?.[0]?.id as string | undefined
    let created = false
    if (!noteId) {
      const { data, error } = await supabase.from('story_notes').insert(note).select('id').single()
      if (error || !data) { setErr(`Could not save the story note, so the suggestion stays in the queue. ${error?.message ?? ''}`); setActing(null); return }
      noteId = data.id; created = true
    }
    const ok = await updateSuggestionStatus(s.id, 'approved')
    if (!ok) {
      if (created) await supabase.from('story_notes').delete().eq('id', noteId)
      setErr('Could not mark the suggestion approved. Nothing was changed.')
      setActing(null); return
    }
    setRows(prev => prev.map(x => x.id === s.id ? { ...x, status: 'approved' } : x))
    setActing(null)
  }, [])

  return (
    <div>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--text-strong)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Fan Story Suggestions</h2>
      <p style={suggDimStyle}>Approved suggestions are added to Story Development as "Owner Suggestion" notes and become active stories. The fan sees the approval and can chat with you until you mark the story completed.</p>

      {err && <p role="alert" style={{ ...suggMetaStyle, ...ERRSTYLE, marginTop: '1rem' }}>{err}</p>}
      {loading ? (
        <p style={{ ...suggDimStyle, marginTop: '1.5rem' }}>Loading…</p>
      ) : (<>
        {/* Pending queue */}
        <div style={{ marginTop: '1.5rem' }}>
          <p style={{ ...suggMetaStyle, color: 'var(--gold)', fontWeight: 700, letterSpacing: '0.2em', marginBottom: '0.75rem' }}>
            PENDING — {pending.length} suggestion{pending.length !== 1 ? 's' : ''}
          </p>
          {pending.length === 0 ? (
            <p style={suggDimStyle}>No pending suggestions.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {pending.map((s) => <SuggestionCard key={s.id} s={s} acting={acting} chatEnabled={chatEnabled} onApprove={approve} onReject={reject} onRecall={recall} onAcknowledge={acknowledge} onSendMessage={sendAdminMessage} />)}
            </div>
          )}
        </div>

        {/* Approved stories that are still running: chat stays open until the creative team completes them */}
        <div style={{ marginTop: '2rem' }}>
          <p style={{ ...suggMetaStyle, color: '#00c864', fontWeight: 700, letterSpacing: '0.2em', marginBottom: '0.75rem' }}>
            ACTIVE STORIES — {active.length}
          </p>
          {active.length === 0 ? (
            <p style={suggDimStyle}>No approved stories running. Approve a suggestion to start one.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {active.map((s) => <SuggestionCard key={s.id} s={s} acting={acting} chatEnabled={chatEnabled} onApprove={approve} onReject={reject} onRecall={recall} onComplete={complete} onAcknowledge={acknowledge} onSendMessage={sendAdminMessage} />)}
            </div>
          )}
        </div>

        {/* Dumpster */}
        {dumpster.length > 0 && (
          <div style={{ marginTop: '2.5rem', borderTop: '1px solid var(--border)', paddingTop: '1.5rem' }}>
            <button
              onClick={() => setShowDumpster((v) => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', background: 'none', border: 'none', cursor: 'var(--cursor-pointer)', padding: 0, marginBottom: showDumpster ? '1rem' : 0 }}
            >
              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.2em', color: 'var(--text-dim)', textTransform: 'uppercase' }}>
                🗑 Dumpster
              </span>
              <span style={{ ...suggDimStyle, padding: '0.1rem 0.45rem', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                {dumpster.length}
              </span>
              <span style={{ ...suggDimStyle, marginLeft: '0.25rem' }}>{showDumpster ? '▲ hide' : '▼ show'}</span>
            </button>

            {showDumpster && (
              <>
                <p style={{ ...suggDimStyle, marginBottom: '1rem' }}>
                  Completed stories shown in gold, with their chat kept read-only · Rejected shown in purple with strikethrough · Recall sends a rejected suggestion back to the pending queue.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {dumpster.map((s) => <SuggestionCard key={s.id} s={s} inDumpster acting={acting} chatEnabled={chatEnabled} onApprove={approve} onReject={reject} onRecall={recall} onReopen={reopen} onAcknowledge={acknowledge} onSendMessage={sendAdminMessage} />)}
                </div>
              </>
            )}
          </div>
        )}
      </>)}
    </div>
  )
}
