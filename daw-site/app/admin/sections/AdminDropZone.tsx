'use client'

import { useState, useRef } from 'react'

/* ── Admin Drop Zone ─────────────────────────────────── */

export function AdminDropZone({ onFile, uploading, accent = 'var(--purple-hot)', border = 'var(--purple)' }: { onFile: (f: File) => void; uploading: boolean; accent?: string; border?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)

  function handleFile(file: File) { setFileName(file.name); onFile(file) }

  return (
    <div
      onClick={() => !uploading && ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f) }}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '0.55rem',
        padding: '0.45rem 0.85rem',
        border: `1px dashed ${drag ? accent : border}`,
        background: drag ? `rgba(128,0,218,0.12)` : 'rgba(128,0,218,0.06)',
        color: uploading ? 'var(--text-dim)' : accent,
        fontFamily: 'var(--font-meta)', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.1em',
        cursor: uploading ? 'default' : 'pointer',
        userSelect: 'none', transition: 'border-color 0.15s, background 0.15s',
      }}
    >
      <span>{uploading ? '⏳ Uploading…' : drag ? '⬇ Drop here' : fileName ? `✓ ${fileName}` : '↑ Upload / Drop'}</span>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
    </div>
  )
}
