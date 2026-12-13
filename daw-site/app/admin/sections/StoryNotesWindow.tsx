'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import type { DBStoryNote } from '../types'

/* ── Story Notes Floating Window ────────────────────── */

export function StoryNotesWindow({ onClose }: { onClose: () => void }) {
  const [pos, setPos]           = useState({ x: 40, y: 120 })
  const [dragging, setDragging] = useState(false)
  const offsetRef               = useRef({ x: 0, y: 0 })
  const [notes, setNotes]       = useState<DBStoryNote[]>([])

  useEffect(() => {
    supabase.from('story_notes').select('*').eq('resolved', false).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setNotes(data ?? []))
  }, [])

  useEffect(() => {
    function onMouseMove(e: MouseEvent) { if (!dragging) return; setPos({ x: e.clientX - offsetRef.current.x, y: e.clientY - offsetRef.current.y }) }
    function onMouseUp() { setDragging(false) }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp) }
  }, [dragging])

  function onMouseDown(e: React.MouseEvent) { offsetRef.current = { x: e.clientX - pos.x, y: e.clientY - pos.y }; setDragging(true) }

  return (
    <div className="float-panel" style={{ left: pos.x, top: pos.y }}>
      <div className="float-panel-header" onMouseDown={onMouseDown}>
        <span>📋 Story Notes</span>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'var(--cursor-pointer)', fontSize: '0.9rem' }}>✕</button>
      </div>
      <div className="float-panel-body">
        {notes.length === 0 ? (
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.68rem', color: 'var(--text-dim)', letterSpacing: '0.12em' }}>No active notes.</p>
        ) : notes.map((n) => (
          <div key={n.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.6rem', marginBottom: '0.6rem' }}>
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6rem', color: 'var(--purple-hot)', fontWeight: 700, letterSpacing: '0.12em', marginBottom: '0.2rem' }}>{n.note_type.toUpperCase()}</p>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>{n.body}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
