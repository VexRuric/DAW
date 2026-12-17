'use client'

import { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth-context'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { uploadPortalImage } from '@/lib/upload'

/* ── Types ────────────────────────────────────────── */

type StylePill = 'Striker' | 'Technician' | 'Powerhouse' | 'High Flyer'

function parseHeightToInches(h: string): number {
  const m = h.match(/(\d+)ft\s*(\d+)/)
  if (m) return parseInt(m[1]) * 12 + parseInt(m[2])
  const ft = h.match(/(\d+)ft/)
  if (ft) return parseInt(ft[1]) * 12
  return 72
}

function formatHeight(inches: number): string {
  return `${Math.floor(inches / 12)}ft ${inches % 12}in`
}
type WeightClass = 'Lightweight' | 'Cruiserweight' | 'Middleweight' | 'Heavyweight' | 'Super Heavyweight'
type Gender = 'Male' | 'Female' | 'Other'
type Alignment = 'Face' | 'Heel'

interface PersonalityTrait {
  faceA: string
  faceB: string
}

const PERSONALITY_TRAITS: PersonalityTrait[] = [
  { faceA: 'Brave',       faceB: 'Cowardly'    },
  { faceA: 'Humble',      faceB: 'Cocky'       },
  { faceA: 'Serious',     faceB: 'Fun'         },
  { faceA: 'Calculated',  faceB: 'Wild'        },
  { faceA: 'Friendly',    faceB: 'Vicious'     },
  { faceA: 'Respectful',  faceB: 'Dirty'       },
]

/* ── Pill Selector ────────────────────────────────── */

function PillSelector<T extends string>({
  options,
  value,
  onChange,
  multi = false,
}: {
  options: T[]
  value: T | T[] | null
  onChange: (v: T | T[]) => void
  multi?: boolean
}) {
  function isSelected(opt: T) {
    if (multi) return Array.isArray(value) && value.includes(opt)
    return value === opt
  }
  function toggle(opt: T) {
    if (multi && Array.isArray(value)) {
      onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt])
    } else {
      onChange(opt)
    }
  }
  return (
    <div className="style-pills">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          className={`style-pill${isSelected(opt) ? ' selected' : ''}`}
          onClick={() => toggle(opt)}
        >
          {opt}
        </button>
      ))}
    </div>
  )
}

/* ── Color Picker Row ─────────────────────────────── */

function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="form-field">
      <label className="form-label">{label}</label>
      <div className="color-row">
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <div className="color-swatch" style={{ backgroundColor: value }} />
          <input
            type="color"
            className="color-input-native"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ position: 'absolute', top: 0, left: 0, opacity: 0, width: 36, height: 36, cursor: 'var(--cursor-pointer)' }}
          />
        </div>
        <input
          type="text"
          className="form-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={7}
          placeholder="#8000da"
          style={{ fontFamily: 'var(--font-meta)', letterSpacing: '0.08em' }}
        />
      </div>
    </div>
  )
}

/* ── Drop Zone ────────────────────────────────────── */

function DropZone({ preview, onFile }: { preview: string | null; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  return (
    <div
      className={`drop-zone${drag ? ' drag-over' : ''}`}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault(); setDrag(false)
        const file = e.dataTransfer.files?.[0]
        if (file) onFile(file)
      }}
    >
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="preview" style={{ maxHeight: 160, maxWidth: '100%', objectFit: 'contain' }} />
      ) : (
        <>
          <span style={{ fontSize: '2rem' }}>🖼️</span>
          <span>Drop image here or <span style={{ color: 'var(--purple-hot)' }}>browse</span></span>
          <span style={{ fontSize: '0.6875rem', opacity: 0.6 }}>PNG / JPG — Max 4MB</span>
        </>
      )}
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f) }} />
    </div>
  )
}

/* ── Toast ────────────────────────────────────────── */

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 4000); return () => clearTimeout(t) }, [onDone])
  return (
    <div className="toast">
      <span style={{ fontSize: '1.2rem' }}>⏳</span>
      {message}
    </div>
  )
}

/* ── Wrestler Builder Modal ───────────────────────── */

interface WrestlerEditData {
  id: string
  name: string
  status: CreationStatus
  gender: string | null
  role: string | null
  country: string | null
  gimmick: string | null
  bio: string | null
}

interface WrestlerBuilderProps {
  onClose: () => void
  onSubmitted?: () => void
  userId: string
  editData?: WrestlerEditData
}

export function WrestlerBuilderModal({ onClose, onSubmitted, userId, editData }: WrestlerBuilderProps) {
  const parsedBio = editData?.bio ? (() => { try { return JSON.parse(editData.bio!) } catch { return {} } })() : {}
  const isEditing = !!editData
  // drafts are saved directly; anything already sent to DAW changes only through an approved edit request
  const isDraft = !editData || editData.status === 'draft'

  const [creationType, setCreationType] = useState<'original' | 'community'>(parsedBio?.creationType ?? 'original')
  const [communityKeyword, setCommunityKeyword] = useState<string>(parsedBio?.communityKeyword ?? '')
  // Fighting style: single pick
  const initStyle: StylePill | null = Array.isArray(parsedBio?.style)
    ? (parsedBio.style[0] ?? null)
    : (parsedBio?.style ?? null)
  const [style, setStyle]       = useState<StylePill | null>(initStyle)
  const [weight, setWeight]     = useState<WeightClass | null>(parsedBio?.weightClass ?? null)
  // Height slider (inches: 48 = 4ft 0in … 95 = 7ft 11in)
  const [heightInches, setHeightInches] = useState<number>(
    parsedBio?.height ? parseHeightToInches(parsedBio.height) : 72
  )
  const [ringName, setRingName] = useState<string>(editData?.name ?? '')
  const [gender, setGender]     = useState<Gender | null>((editData?.gender as Gender) ?? null)
  const [primary, setPrimary]   = useState<string>(parsedBio?.primaryColor ?? '#8000da')
  const [secondary, setSecondary] = useState<string>(parsedBio?.secondaryColor ?? '#ff3355')
  const [homeState, setHomeState] = useState<string>(editData?.country ?? '')
  const [hair, setHair]         = useState<string>(parsedBio?.hair ?? '')
  const [eyes, setEyes]         = useState<string>(parsedBio?.eyes ?? '')
  const [alignment, setAlignment] = useState<Alignment | null>((editData?.role as Alignment) ?? null)
  const [gimmick, setGimmick]   = useState<string>(editData?.gimmick ?? '')
  const [finisher, setFinisher] = useState<string>(parsedBio?.finisher ?? '')
  const [songUrl, setSongUrl]   = useState<string>(parsedBio?.songUrl ?? '')
  const [imgFile, setImgFile]   = useState<File | null>(null)
  const [imgPreview, setImgPreview] = useState<string | null>(null)
  const [sliders, setSliders]   = useState<number[]>(parsedBio?.personalitySliders ?? PERSONALITY_TRAITS.map(() => 50))
  const [toast, setToast]       = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  function handleFile(file: File) {
    setImgFile(file)
    const reader = new FileReader()
    reader.onload = () => setImgPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  async function handleSubmit(apply: boolean) {
    if (!ringName.trim()) { setSubmitError('Ring name is required.'); return }
    if (creationType === 'community' && !communityKeyword.trim()) { setSubmitError('Creation keyword is required.'); return }
    setSubmitting(true)
    setSubmitError(null)

    const heightLabel = formatHeight(heightInches)
    const bioFields = creationType === 'community'
      ? { creationType: 'community', communityKeyword: communityKeyword.trim(), personalitySliders: sliders }
      : { creationType: 'original', style, weightClass: weight, height: heightLabel, primaryColor: primary, secondaryColor: secondary, hair, eyes, finisher, songUrl, personalitySliders: sliders }

    if (editData && !isDraft) {
      // Upload image directly to original's path (image updates bypass text-field approval)
      if (imgFile) {
        const failed = await uploadPortalImage(imgFile, 'wrestlers', editData.id)
        if (failed) alert(`Your details were sent, but the picture was not saved: ${failed}`)
      }
      const editRowName = `__edit_${editData.id.slice(0, 8)}_${Date.now()}`
      const { error } = await supabase.from('wrestlers').insert({
        name: editRowName,
        status: 'pending',
        submitted_by: userId,
        bio: JSON.stringify({
          editOf: editData.id,
          snapshot: {
            name: ringName.trim(),
            gender: gender ?? null,
            ...(alignment !== null ? { role: alignment } : {}),
            country: homeState || null,
            gimmick: gimmick.trim() || null,
            bio: bioFields,
          },
        }),
      })
      setSubmitting(false)
      if (error) { setSubmitError('Edit submission failed — please try again.'); return }
      setToast('Edit submitted! Daware will review your changes shortly.')
      onSubmitted?.()
      return
    }

    const fields = {
      name:    ringName.trim(),
      gender:  gender ?? null,
      role:    alignment ?? null,
      country: homeState || null,
      gimmick: gimmick.trim() || null,
      status:  apply ? 'pending' : 'draft',
      bio:     JSON.stringify(bioFields),
    }
    const write = editData
      ? supabase.from('wrestlers').update(fields).eq('id', editData.id)
      : supabase.from('wrestlers').insert({ ...fields, submitted_by: userId, active: false })
    const { data: newRow, error } = await write.select('id').single()

    if (error || !newRow) {
      setSubmitting(false)
      setSubmitError(
        error?.code === '23505' ? 'That ring name is already taken. Try a different name.' :
        error?.code === '23503' ? 'Your account is not ready to submit yet. Please refresh and try again; contact support if this continues.' :
        error?.code === '42501' ? 'Your submission could not be accepted right now. Please refresh and try again; contact support if this continues.' :
        'Submission failed — please try again.'
      )
      return
    }

    if (imgFile) {
      const failed = await uploadPortalImage(imgFile, 'wrestlers', newRow.id)
      if (failed) alert(`Your details were sent, but the picture was not saved: ${failed}`)
    }

    setSubmitting(false)
    setToast(apply ? 'Application sent! Daware will review your character shortly.' : 'Character saved.')
    onSubmitted?.()
  }

  return (
    <>
      <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        <div className="modal" style={{ maxWidth: 760 }}>
          <div className="modal-header">
            <span className="modal-title">{isEditing ? `Edit: ${editData!.name}` : 'New Wrestler'}</span>
            <button className="modal-close" onClick={onClose}>✕</button>
          </div>

          <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
            {/* Creation type toggle — new creations only */}
            {!isEditing && (
              <div className="form-section">
                <div className="form-section-label">Creation Type</div>
                <div className="style-pills">
                  {(['original', 'community'] as const).map((t) => (
                    <button key={t} type="button" className={`style-pill${creationType === t ? ' selected' : ''}`} onClick={() => setCreationType(t)}>
                      {t === 'original' ? 'New Creation' : 'WWE Community Creation'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Community disclaimer */}
            {creationType === 'community' && (
              <div style={{ margin: '0 0 1.25rem', padding: '0.85rem 1rem', background: 'rgba(255,159,0,0.08)', border: '1px solid rgba(255,159,0,0.4)', borderLeft: '3px solid var(--gold)' }}>
                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', letterSpacing: '0.05em', lineHeight: 1.7, margin: 0 }}>
                  <strong>WWE 2K Community Creation:</strong> Make sure your creation has the keyword <strong>DAWARE</strong> added in the WWE 2K creation tool so it can be found and downloaded for the show.
                </p>
              </div>
            )}

            {creationType === 'community' ? (
              <>
                <div className="form-section">
                  <div className="form-section-label">Identity</div>
                  <div className="form-field">
                    <label className="form-label">Wrestler Name (as announced)</label>
                    <input className="form-input" placeholder="Ring name" value={ringName} onChange={(e) => setRingName(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Creation Keyword <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>(used to find your creation in WWE 2K)</span></label>
                    <input className="form-input" placeholder="e.g. DAWARE_JOHN_DOE" value={communityKeyword} onChange={(e) => setCommunityKeyword(e.target.value)} />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label className="form-label">Gimmick / Character Concept <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>(optional)</span></label>
                    <input className="form-input" placeholder="e.g. The Deadman, The People's Champion, Anti-hero brawler" value={gimmick} onChange={(e) => setGimmick(e.target.value)} />
                  </div>
                </div>
                <div className="form-section" style={{ marginBottom: 0 }}>
                  <div className="form-section-label">Character Image <span style={{ fontWeight: 400, color: 'var(--text-dim)' }}>(optional screenshot)</span></div>
                  <DropZone preview={imgPreview} onFile={handleFile} />
                </div>
              </>
            ) : (
              <>
                {/* Disclaimer */}
                <div style={{ margin: '0 0 1.25rem', padding: '0.75rem 1rem', background: 'rgba(128,0,218,0.07)', border: '1px solid rgba(128,0,218,0.25)', borderLeft: '3px solid var(--purple-hot)' }}>
                  <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.04em', lineHeight: 1.75, margin: 0 }}>
                    <strong style={{ color: 'var(--purple-hot)' }}>Heads up:</strong> Every field below is optional — feel free to leave anything blank and the creative team will fill in the gaps. Or type <strong style={{ color: 'var(--text-strong)' }}>random</strong> in any text field if you want to be surprised!
                  </p>
                </div>
                <div className="form-section">
                  <div className="form-section-label">Fighting Style <span style={{ fontWeight: 400, color: 'var(--text-dim)', fontSize: '0.7em' }}>(pick one)</span></div>
                  <PillSelector<StylePill> options={['Striker','Technician','Powerhouse','High Flyer']} value={style} onChange={(v) => setStyle(v as StylePill)} />
                </div>
                <div className="form-section">
                  <div className="form-section-label">Weight Class</div>
                  <PillSelector<WeightClass> options={['Lightweight','Cruiserweight','Middleweight','Heavyweight','Super Heavyweight']} value={weight} onChange={(v) => setWeight(v as WeightClass)} />
                </div>
                <div className="form-section">
                  <div className="form-section-label">Identity</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-field" style={{ gridColumn: '1 / -1' }}>
                      <label className="form-label">
                        Height — <span style={{ color: 'var(--purple-hot)', fontWeight: 700 }}>{formatHeight(heightInches)}</span>
                      </label>
                      <input
                        type="range" min={48} max={95} value={heightInches}
                        onChange={(e) => setHeightInches(Number(e.target.value))}
                        style={{ width: '100%', accentColor: 'var(--purple)', cursor: 'var(--cursor-pointer)', margin: '0.35rem 0 0.15rem' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>
                        <span>4ft 0in</span>
                        <span>7ft 11in</span>
                      </div>
                    </div>
                    <div className="form-field">
                      <label className="form-label">Announced As</label>
                      <input className="form-input" placeholder="Ring name" value={ringName} onChange={(e) => setRingName(e.target.value)} />
                    </div>
                  </div>
                  <div className="form-field" style={{ marginBottom: '0.75rem' }}>
                    <label className="form-label">Gender</label>
                    <PillSelector<Gender> options={['Male','Female','Other']} value={gender} onChange={(v) => setGender(v as Gender)} />
                  </div>
                </div>
                <div className="form-section">
                  <div className="form-section-label">Brand Colors</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', alignItems: 'start' }}>
                    <ColorPicker label="Primary Color" value={primary} onChange={setPrimary} />
                    <ColorPicker label="Secondary Color" value={secondary} onChange={setSecondary} />
                    <div className="form-field">
                      <label className="form-label">Preview</label>
                      <div style={{ height: 44, background: `linear-gradient(90deg, ${primary} 0%, ${secondary} 100%)`, border: '1px solid var(--border)' }} />
                    </div>
                  </div>
                </div>
                <div className="form-section">
                  <div className="form-section-label">Details</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                    <div className="form-field">
                      <label className="form-label">Home State / Country</label>
                      <input className="form-input" placeholder="e.g. Texas, USA" value={homeState} onChange={(e) => setHomeState(e.target.value)} />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Hair (Color + Style)</label>
                      <input className="form-input" placeholder="e.g. Black, Braids" value={hair} onChange={(e) => setHair(e.target.value)} />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Eye Color</label>
                      <input className="form-input" placeholder="e.g. Brown" value={eyes} onChange={(e) => setEyes(e.target.value)} />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Finishing Move</label>
                      <input className="form-input" placeholder="e.g. The Killswitch" value={finisher} onChange={(e) => setFinisher(e.target.value)} />
                    </div>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Gimmick / Character Concept <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>(optional)</span></label>
                    <input className="form-input" placeholder="e.g. The Deadman, The People's Champion, Anti-hero brawler" value={gimmick} onChange={(e) => setGimmick(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Alignment</label>
                    <PillSelector<Alignment> options={['Face','Heel']} value={alignment} onChange={(v) => setAlignment(v as Alignment)} />
                  </div>
                  <div className="form-field" style={{ marginBottom: 0 }}>
                    <label className="form-label">Entrance Song URL (YouTube / Spotify)</label>
                    <input className="form-input" placeholder="https://youtube.com/..." value={songUrl} onChange={(e) => setSongUrl(e.target.value)} />
                  </div>
                </div>
                <div className="form-section">
                  <div className="form-section-label">Personality Traits</div>
                  {PERSONALITY_TRAITS.map((trait, i) => (
                    <div key={i} className="personality-row">
                      <span className="personality-label" style={{ textAlign: 'right' }}>{trait.faceA}</span>
                      <input type="range" className="personality-slider" min={0} max={100} value={sliders[i]} onChange={(e) => { const next = [...sliders]; next[i] = Number(e.target.value); setSliders(next) }} />
                      <span className="personality-label">{trait.faceB}</span>
                    </div>
                  ))}
                </div>
                <div className="form-section" style={{ marginBottom: 0 }}>
                  <div className="form-section-label">Character Image</div>
                  <DropZone preview={imgPreview} onFile={handleFile} />
                </div>
              </>
            )}
          </div>

          {submitError && (
            <div style={{ padding: '0.75rem 1.5rem', background: 'rgba(255,51,85,0.1)', borderTop: '1px solid var(--accent-red)', color: 'var(--accent-red)', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', letterSpacing: '0.08em' }}>
              ✕ {submitError}
            </div>
          )}

          <div className="modal-footer">
            <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
            {isDraft ? (
              <>
                <button className="btn btn-ghost" onClick={() => handleSubmit(false)} disabled={submitting || !!toast}>Save</button>
                <button className="btn btn-primary" onClick={() => handleSubmit(true)} disabled={submitting || !!toast}>
                  {submitting ? 'Saving…' : 'Apply for DAW'}
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => handleSubmit(false)} disabled={submitting || !!toast}>
                {submitting ? 'Submitting…' : 'Submit Edit for Approval'}
              </button>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <Toast
          message={toast}
          onDone={() => { setToast(null); onClose() }}
        />
      )}
    </>
  )
}

/* ── Faction Builder Modal ────────────────────────── */

interface FactionEditData {
  id: string
  name: string
  status: CreationStatus
  bio: string | null
}

interface FactionBuilderProps {
  onClose: () => void
  onSubmitted?: () => void
  userId: string
  editData?: FactionEditData
}

export function FactionBuilderModal({ onClose, onSubmitted, userId, editData }: FactionBuilderProps) {
  const parsedBio = editData?.bio ? (() => { try { return JSON.parse(editData.bio!) } catch { return {} } })() : {}
  const isEditing = !!editData
  // drafts are saved directly; anything already sent to DAW changes only through an approved edit request
  const isDraft = !editData || editData.status === 'draft'

  const existingMembers: string[] = parsedBio?.members ?? []
  const initMembers = existingMembers.length >= 2 ? existingMembers : [...existingMembers, ...Array(2 - existingMembers.length).fill('')]

  const [name, setName]       = useState(editData?.name ?? '')
  const [color, setColor]     = useState(parsedBio?.color ?? '#8000da')
  const [motion, setMotion]   = useState<'Single' | 'Double' | null>(parsedBio?.motion ?? null)
  const [songUrl, setSongUrl] = useState(parsedBio?.songUrl ?? '')
  const [memberCount, setMemberCount] = useState(Math.max(2, initMembers.length))
  const [members, setMembers] = useState<string[]>(initMembers)
  const [imgFile, setImgFile]   = useState<File | null>(null)
  const [imgPreview, setImgPreview] = useState<string | null>(null)
  const [toast, setToast]     = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  function updateMemberCount(n: number) {
    setMemberCount(n)
    setMembers((prev) => {
      const next = [...prev]
      while (next.length < n) next.push('')
      return next.slice(0, n)
    })
  }

  function handleFile(file: File) {
    setImgFile(file)
    const reader = new FileReader()
    reader.onload = () => setImgPreview(reader.result as string)
    reader.readAsDataURL(file)
  }

  async function handleSubmit(apply: boolean) {
    if (!name.trim()) {
      setSubmitError('Faction name is required.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)

    const bioFields = { color, motion, songUrl, members: members.filter(Boolean) }

    if (editData && !isDraft) {
      if (imgFile) {
        const failed = await uploadPortalImage(imgFile, 'teams', editData.id)
        if (failed) alert(`Your details were sent, but the picture was not saved: ${failed}`)
      }
      const editRowName = `__edit_${editData.id.slice(0, 8)}_${Date.now()}`
      const { error } = await supabase.from('teams').insert({
        name: editRowName,
        status: 'pending',
        submitted_by: userId,
        bio: JSON.stringify({ editOf: editData.id, snapshot: { name: name.trim(), bio: bioFields } }),
      })
      setSubmitting(false)
      if (error) { setSubmitError('Edit submission failed — please try again.'); return }
      setToast('Edit submitted! Daware will review your changes shortly.')
      onSubmitted?.()
      return
    }

    const fields = { name: name.trim(), status: apply ? 'pending' : 'draft', bio: JSON.stringify(bioFields) }
    const write = editData
      ? supabase.from('teams').update(fields).eq('id', editData.id)
      : supabase.from('teams').insert({ ...fields, submitted_by: userId, active: false })
    const { data: newRow, error } = await write.select('id').single()

    setSubmitting(false)

    if (error || !newRow) {
      setSubmitError(error?.code === '23505' ? 'That faction name is already taken.' : 'Submission failed — please try again.')
      return
    }

    if (imgFile) {
      const failed = await uploadPortalImage(imgFile, 'teams', newRow.id)
      if (failed) alert(`Your details were sent, but the picture was not saved: ${failed}`)
    }

    setToast(apply ? 'Application sent! Daware will review your faction shortly.' : 'Faction saved.')
    onSubmitted?.()
  }

  return (
    <>
      <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        <div className="modal" style={{ maxWidth: 560 }}>
          <div className="modal-header">
            <span className="modal-title">{isEditing ? `Edit: ${editData!.name}` : 'New Faction'}</span>
            <button className="modal-close" onClick={onClose}>✕</button>
          </div>

          <div className="modal-body">
            <div className="form-field">
              <label className="form-label">Faction Name</label>
              <input className="form-input" placeholder="e.g. The Syndicate" value={name} onChange={(e) => setName(e.target.value)} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', alignItems: 'start' }}>
              <ColorPicker label="Faction Color" value={color} onChange={setColor} />
              <div className="form-field">
                <label className="form-label">Color Preview</label>
                <div style={{ height: 44, background: color, border: '1px solid var(--border)' }} />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Title Motion</label>
              <div className="style-pills">
                {(['Single','Double'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`style-pill${motion === opt ? ' selected' : ''}`}
                    onClick={() => setMotion(opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Entrance Song (YouTube URL)</label>
              <input className="form-input" placeholder="https://youtube.com/..." value={songUrl} onChange={(e) => setSongUrl(e.target.value)} />
            </div>

            <div className="form-field">
              <label className="form-label">Member Count: {memberCount}</label>
              <input
                type="range" min={2} max={5} value={memberCount}
                onChange={(e) => updateMemberCount(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--purple)', cursor: 'var(--cursor-pointer)' }}
              />
            </div>

            <div className="form-section">
              <div className="form-section-label">Members</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {members.map((m, i) => (
                  <div key={i} className="form-field" style={{ marginBottom: 0 }}>
                    <label className="form-label">Member {i + 1}</label>
                    <input
                      className="form-input"
                      placeholder={`Member ${i + 1} name`}
                      value={m}
                      onChange={(e) => {
                        const next = [...members]
                        next[i] = e.target.value
                        setMembers(next)
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="form-section" style={{ marginBottom: 0 }}>
              <div className="form-section-label">Faction Image</div>
              <DropZone preview={imgPreview} onFile={handleFile} />
            </div>
          </div>

          {submitError && (
            <div style={{ padding: '0.75rem 1.5rem', background: 'rgba(255,51,85,0.1)', borderTop: '1px solid var(--accent-red)', color: 'var(--accent-red)', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', letterSpacing: '0.08em' }}>
              ✕ {submitError}
            </div>
          )}

          <div className="modal-footer">
            <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
            {isDraft ? (
              <>
                <button className="btn btn-ghost" onClick={() => handleSubmit(false)} disabled={submitting || !!toast}>Save</button>
                <button className="btn btn-primary" onClick={() => handleSubmit(true)} disabled={submitting || !!toast}>
                  {submitting ? 'Saving…' : 'Apply for DAW'}
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => handleSubmit(false)} disabled={submitting || !!toast}>
                {submitting ? 'Submitting…' : 'Submit Edit for Approval'}
              </button>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <Toast
          message={toast}
          onDone={() => { setToast(null); onClose() }}
        />
      )}
    </>
  )
}

/* ── Creation Card ────────────────────────────────── */

type CreationStatus = 'draft' | 'pending' | 'hired' | 'rejected'

interface Creation {
  id: string
  name: string
  type: 'wrestler' | 'faction'
  status: CreationStatus
  bio: string | null
  render_url?: string | null
  gender?: string | null
  role?: string | null
  country?: string | null
  gimmick?: string | null
  editPending?: boolean
  twitchLinked?: boolean  // wrestler found via twitch_handle match, not submitted_by
}

const STATUS_CONFIG: Record<CreationStatus, { label: string; color: string; bg: string; icon: string }> = {
  draft:    { label: 'Saved',     color: 'var(--text-dim)', bg: 'rgba(255,255,255,0.06)', icon: '✎' },
  pending:  { label: 'Applied',   color: '#f59e0b', bg: 'rgba(245,158,11,0.12)',  icon: '⏳' },
  hired:    { label: 'Superstar', color: '#00c864', bg: 'rgba(0,200,100,0.12)',   icon: '★' },
  rejected: { label: 'Rejected', color: 'var(--accent-red)', bg: 'rgba(255,51,85,0.12)', icon: '✕' },
}

/* ── Portal Page ──────────────────────────────────── */

// Module-level + memo so typing elsewhere on the page doesn't re-render every card (and its full-size image)
const CreationCard = memo(function CreationCard({ c, deleting, onEdit, onDelete, onApply }: {
  c: Creation; deleting: boolean; onEdit: (c: Creation) => void; onDelete: (id: string, type: 'wrestler' | 'faction') => void
  onApply: (id: string, type: 'wrestler' | 'faction') => void
}) {
  const cfg = STATUS_CONFIG[c.status]
  return (
    <div
    style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    textAlign: 'left',
                    aspectRatio: '3/4',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    position: 'relative',
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      background: 'linear-gradient(135deg, var(--surface-2) 0%, var(--surface-3) 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    {c.render_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.render_url} alt={c.name} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />
                    ) : (
                      <span style={{ fontSize: c.type === 'faction' ? '3rem' : '2rem', opacity: 0.35 }}>
                        {c.type === 'faction' ? '🤝' : '🧍'}
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '0.75rem 0.85rem', borderTop: '1px solid var(--border)' }}>
                    <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: 'var(--text-strong)', textTransform: 'uppercase', lineHeight: 1.1, marginBottom: '0.35rem' }}>
                      {c.name}
                    </p>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                        {c.type}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-meta)',
                          fontSize: '0.6875rem',
                          fontWeight: 700,
                          letterSpacing: '0.1em',
                          padding: '0.2rem 0.5rem',
                          background: cfg.bg,
                          color: cfg.color,
                          border: `1px solid ${cfg.color}`,
                        }}
                      >
                        {cfg.icon} {cfg.label}
                      </span>
                    </div>
                    {c.twitchLinked ? (
                      <div style={{ marginTop: '0.4rem', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--purple-hot)', letterSpacing: '0.1em', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        🔗 Twitch Linked
                      </div>
                    ) : c.editPending ? (
                      <div style={{ marginTop: '0.4rem', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', letterSpacing: '0.1em' }}>
                        ✎ EDIT PENDING
                      </div>
                    ) : c.status === 'draft' ? (
                      <div style={{ marginTop: '0.4rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                        <button className="btn btn-primary" style={{ fontSize: '0.6875rem', padding: '0.2rem 0.5rem' }} onClick={() => onApply(c.id, c.type)}>Apply for DAW</button>
                        <button className="btn btn-ghost" style={{ fontSize: '0.6875rem', padding: '0.2rem 0.5rem' }} onClick={() => onEdit(c)}>Edit</button>
                        <button className="btn btn-ghost" style={{ fontSize: '0.6875rem', padding: '0.2rem 0.5rem' }} onClick={() => onDelete(c.id, c.type)} disabled={deleting} aria-label={`Delete ${c.name}`}>{deleting ? '…' : '✕'}</button>
                      </div>
                    ) : c.status === 'rejected' ? (
                      <button
                        onClick={() => onDelete(c.id, c.type)}
                        disabled={deleting}
                        style={{ marginTop: '0.4rem', background: 'none', border: '1px solid rgba(255,60,60,0.4)', color: '#ff4444', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', letterSpacing: '0.1em', padding: '0.2rem 0.5rem', cursor: 'var(--cursor-pointer)', textTransform: 'uppercase', opacity: deleting ? 0.5 : 1 }}
                      >
                        {deleting ? '…' : '✕ Delete'}
                      </button>
                    ) : (
                      <button
                        onClick={() => onEdit(c)}
                        style={{ marginTop: '0.4rem', background: 'none', border: '1px solid var(--border)', color: 'var(--text-dim)', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', letterSpacing: '0.1em', padding: '0.2rem 0.5rem', cursor: 'var(--cursor-pointer)', textTransform: 'uppercase' }}
                      >
                        ✎ Edit
                      </button>
                    )}
                  </div>
                </div>
  )
})

export default function PortalPage() {
  const { isFan, user, loading } = useAuth()
  const router = useRouter()
  const [openNewWrestler, setOpenNewWrestler] = useState(false)
  const [editingWrestler, setEditingWrestler] = useState<Creation | null>(null)
  const [openNewFaction,  setOpenNewFaction]  = useState(false)
  const [editingFaction,  setEditingFaction]  = useState<Creation | null>(null)
  const [creations, setCreations]             = useState<Creation[]>([])
  const [loadingCreations, setLoadingCreations] = useState(true)
  const [deletingId, setDeletingId]           = useState<string | null>(null)
  const [fanMaxWrestlers, setFanMaxWrestlers] = useState(Infinity)
  const [fanMaxFactions,  setFanMaxFactions]  = useState(Infinity)
  const [subMaxWrestlers, setSubMaxWrestlers] = useState(Infinity)
  const [subMaxFactions,  setSubMaxFactions]  = useState(Infinity)
  const [subscriptionTier, setSubscriptionTier] = useState<'fan' | 'subscriber'>('fan')

  // Story suggestions state
  const [suggestions, setSuggestions]         = useState<{ id: string; body: string; status: string; created_at: string; image_url?: string | null; messages?: { id: string; user_id: string; display_name: string; message: string; created_at: string }[] }[]>([])
  const [suggChatEnabled, setSuggChatEnabled] = useState(false)
  const [openChatId, setOpenChatId]           = useState<string | null>(null)
  const [chatMsg, setChatMsg]                 = useState('')
  const [sendingChatMsg, setSendingChatMsg]   = useState(false)
  const [suggBody, setSuggBody]               = useState('')
  const [suggWrestlerId, setSuggWrestlerId]   = useState('')
  const [suggTeamId, setSuggTeamId]           = useState('')
  const [suggImageFile, setSuggImageFile]     = useState<File | null>(null)
  const [suggDragOver, setSuggDragOver]       = useState(false)
  const [suggSubmitting, setSuggSubmitting]   = useState(false)
  const [suggError, setSuggError]             = useState<string | null>(null)
  const [suggToast, setSuggToast]             = useState(false)
  const suggPreviewUrl = useMemo(() => (suggImageFile ? URL.createObjectURL(suggImageFile) : null), [suggImageFile])
  useEffect(() => () => { if (suggPreviewUrl) URL.revokeObjectURL(suggPreviewUrl) }, [suggPreviewUrl])

  useEffect(() => {
    if (!loading && !isFan) router.push('/login')
  }, [isFan, loading, router])

  const fetchCreations = useCallback(async () => {
    if (!user) return
    setLoadingCreations(true)

    const [wRes, tRes, profileRes] = await Promise.all([
      supabase
        .from('wrestlers')
        .select('id, name, status, bio, render_url, gender, role, country, gimmick')
        .eq('submitted_by', user.id)
        .in('status', ['draft', 'pending', 'hired', 'rejected']),
      supabase
        .from('teams')
        .select('id, name, status, bio, render_url')
        .eq('submitted_by', user.id)
        .in('status', ['draft', 'pending', 'hired', 'rejected']),
      supabase.from('profiles').select('twitch_handle').eq('id', user.id).single(),
    ])

    const allWrestlers = wRes.data ?? []
    const allTeams = tRes.data ?? []
    const twitchHandle: string | null = profileRes.data?.twitch_handle ?? null

    // Separate edit-pending rows (temp names) from real creations
    const wrestlerEdits = allWrestlers.filter((w) => w.name.startsWith('__edit_'))
    const realWrestlers = allWrestlers.filter((w) => !w.name.startsWith('__edit_'))
    const teamEdits = allTeams.filter((t) => t.name.startsWith('__edit_'))
    const realTeams = allTeams.filter((t) => !t.name.startsWith('__edit_'))

    // Build set of original IDs that already have a pending edit
    const editPendingIds = new Set<string>()
    for (const e of [...wrestlerEdits, ...teamEdits]) {
      try { const b = JSON.parse(e.bio ?? '{}'); if (b.editOf) editPendingIds.add(b.editOf) } catch { /* */ }
    }

    const seenIds = new Set(realWrestlers.map((w) => w.id))

    const wrestlers: Creation[] = realWrestlers.map((w) => ({
      id: w.id, name: w.name, type: 'wrestler' as const, status: w.status as CreationStatus,
      bio: w.bio, render_url: w.render_url, gender: w.gender, role: w.role, country: w.country, gimmick: w.gimmick,
      editPending: editPendingIds.has(w.id),
    }))

    // Twitch-linked wrestlers: roster wrestlers owned by this user's Twitch handle
    if (twitchHandle) {
      const { data: linked } = await supabase
        .from('wrestlers')
        .select('id, name, status, bio, render_url, gender, role, country, gimmick')
        .eq('twitch_handle', twitchHandle)
        .eq('status', 'hired')
      for (const w of linked ?? []) {
        if (!seenIds.has(w.id)) {
          wrestlers.push({
            id: w.id, name: w.name, type: 'wrestler' as const, status: 'hired' as CreationStatus,
            bio: w.bio, render_url: w.render_url, gender: w.gender, role: w.role, country: w.country, gimmick: w.gimmick,
            twitchLinked: true,
          })
        }
      }
    }

    const factions: Creation[] = realTeams.map((t) => ({
      id: t.id, name: t.name, type: 'faction' as const, status: t.status as CreationStatus,
      bio: t.bio, render_url: t.render_url, editPending: editPendingIds.has(t.id),
    }))

    setCreations([...wrestlers, ...factions])
    setLoadingCreations(false)
  }, [user])

  useEffect(() => { fetchCreations() }, [fetchCreations])

  const applyForDaw = useCallback(async (id: string, type: 'wrestler' | 'faction') => {
    const { data, error } = await supabase.from(type === 'wrestler' ? 'wrestlers' : 'teams')
      .update({ status: 'pending' }).eq('id', id).eq('status', 'draft').select('id')
    if (error || !data?.length) { alert(`Application not sent: ${error?.message ?? 'refresh the page and try again'}`); return }
    fetchCreations()
  }, [fetchCreations])

  useEffect(() => {
    supabase.from('site_settings').select('value').eq('key', 'role_permissions').single().then(({ data }) => {
      if (data?.value) {
        try {
          const p = JSON.parse(data.value)
          if (p.fan_max_wrestlers != null) setFanMaxWrestlers(p.fan_max_wrestlers)
          if (p.fan_max_factions  != null) setFanMaxFactions(p.fan_max_factions)
          if (p.sub_max_wrestlers != null) setSubMaxWrestlers(p.sub_max_wrestlers)
          if (p.sub_max_factions  != null) setSubMaxFactions(p.sub_max_factions)
        } catch { /* use defaults */ }
      }
    })
  }, [])

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('subscription_tier').eq('id', user.id).single().then(({ data }) => {
      if (data?.subscription_tier === 'subscriber') setSubscriptionTier('subscriber')
    })
  }, [user])

  // Stable references so memoized CreationCards aren't re-rendered by unrelated state changes
  const deleteRef = useRef<(id: string, type: 'wrestler' | 'faction') => void>(() => {})
  const onDeleteCreation = useCallback((id: string, type: 'wrestler' | 'faction') => deleteRef.current(id, type), [])
  const onEditCreation = useCallback((c: Creation) => { if (c.type === 'wrestler') setEditingWrestler(c); else setEditingFaction(c) }, [])

  async function deleteCreation(id: string, type: 'wrestler' | 'faction') {
    if (!confirm('Delete this creation permanently? This cannot be undone, but your slot will reopen.')) return
    setDeletingId(id)
    try {
      const res = await fetch('/api/portal/delete-creation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, type }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        alert(error ?? 'Failed to delete')
        return
      }
      setCreations((prev) => prev.filter((c) => c.id !== id))
    } finally {
      setDeletingId(null)
    }
  }

  const fetchSuggestions = useCallback(async () => {
    if (!user) return
    const [{ data }, { data: chatSetting }] = await Promise.all([
      supabase.from('story_suggestions')
        .select('id, body, status, created_at, image_url')
        .eq('submitted_by', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('site_settings').select('value').eq('key', 'suggestion_chat_enabled').maybeSingle(),
    ])
    const chatOn = chatSetting?.value === 'true'
    setSuggChatEnabled(chatOn)
    const suggs = data ?? []
    if (chatOn && suggs.length > 0) {
      const ackIds = suggs.filter(s => ['acknowledged', 'approved', 'completed'].includes(s.status)).map(s => s.id)
      if (ackIds.length > 0) {
        const { data: msgs } = await supabase
          .from('suggestion_messages')
          .select('id, suggestion_id, user_id, display_name, message, created_at')
          .in('suggestion_id', ackIds)
          .order('created_at', { ascending: true })
        const msgMap: Record<string, any[]> = {}
        for (const m of msgs ?? []) {
          if (!msgMap[m.suggestion_id]) msgMap[m.suggestion_id] = []
          msgMap[m.suggestion_id].push(m)
        }
        setSuggestions(suggs.map(s => ({ ...s, messages: msgMap[s.id] ?? [] })))
        return
      }
    }
    setSuggestions(suggs)
  }, [user])

  useEffect(() => { fetchSuggestions() }, [fetchSuggestions])

  async function submitSuggestion() {
    if (!suggBody.trim()) { setSuggError('Please describe your story idea.'); return }
    if (!suggWrestlerId && !suggTeamId) { setSuggError('Select a wrestler or faction this is about.'); return }
    setSuggSubmitting(true); setSuggError(null)

    let image_url: string | null = null
    if (suggImageFile) {
      const ext = suggImageFile.name.split('.').pop() ?? 'jpg'
      const path = `${user!.id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('suggestion-images').upload(path, suggImageFile, { upsert: false })
      if (upErr) { setSuggSubmitting(false); setSuggError('Image upload failed — please try a smaller file or different format.'); return }
      const { data: urlData } = supabase.storage.from('suggestion-images').getPublicUrl(path)
      image_url = urlData.publicUrl
    }

    const { error } = await supabase.from('story_suggestions').insert({
      submitted_by: user!.id,
      wrestler_id: suggWrestlerId || null,
      team_id: suggTeamId || null,
      body: suggBody.trim(),
      image_url,
    })
    setSuggSubmitting(false)
    if (error) { setSuggError('Submission failed — please try again.'); return }
    setSuggToast(true)
    setTimeout(() => setSuggToast(false), 3000)
    setSuggBody(''); setSuggWrestlerId(''); setSuggTeamId(''); setSuggImageFile(null)
    fetchSuggestions()
  }

  async function sendFanMessage(suggestionId: string) {
    if (!chatMsg.trim() || sendingChatMsg) return
    setSendingChatMsg(true)
    await fetch('/api/suggestion-message', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suggestion_id: suggestionId, message: chatMsg.trim(), from_admin: false }),
    })
    setChatMsg('')
    await fetchSuggestions()
    setSendingChatMsg(false)
  }

  if (loading || !isFan || !user) return null

  deleteRef.current = deleteCreation
  return (
    <>
      <div className="section-sm" style={{ borderTop: 'none' }}>
        <p className="section-label">Fan Portal</p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
          <h1 className="section-title">My Creations</h1>
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em', maxWidth: 400, textAlign: 'right', lineHeight: 1.8 }}>
            Submit wrestlers and factions for Daware to review.<br />
            Approved characters may appear on upcoming shows.
          </p>
        </div>
      </div>

      <div className="section" style={{ paddingTop: '2rem' }}>
        {/* Creations grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '1rem',
            marginBottom: '2rem',
          }}
        >
          {/* Existing creations */}
          {loadingCreations ? (
            <div style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', gridColumn: '1/-1', padding: '1rem 0' }}>
              Loading…
            </div>
          ) : (
            creations.map((c) => (
              <CreationCard key={c.id} c={c} deleting={deletingId === c.id} onEdit={onEditCreation} onDelete={onDeleteCreation} onApply={applyForDaw} />
            ))
          )}

          {/* New Wrestler card — hidden when at limit (staff are never limited) */}
          {(() => {
            const isStaff = user?.role === 'admin' || user?.role === 'creative'
            const effectiveMax = isStaff ? Infinity : subscriptionTier === 'subscriber' ? subMaxWrestlers : fanMaxWrestlers
            const activeWrestlers = creations.filter((c) => c.type === 'wrestler' && c.status !== 'rejected' && !c.twitchLinked).length
            return activeWrestlers < effectiveMax ? (
              <NewCard icon="⚡" label="New Wrestler" sub="Create a character" onClick={() => setOpenNewWrestler(true)} />
            ) : (
              <NewCard icon="⚡" label="New Wrestler" sub={`Slot full (${activeWrestlers}/${effectiveMax})`} onClick={() => {}} disabled />
            )
          })()}

          {/* New Faction card — hidden when at limit (staff are never limited) */}
          {(() => {
            const isStaff = user?.role === 'admin' || user?.role === 'creative'
            const effectiveMax = isStaff ? Infinity : subscriptionTier === 'subscriber' ? subMaxFactions : fanMaxFactions
            const activeFactions = creations.filter((c) => c.type === 'faction' && c.status !== 'rejected').length
            return activeFactions < effectiveMax ? (
              <NewCard icon="🤝" label="New Faction" sub="Build a stable" onClick={() => setOpenNewFaction(true)} />
            ) : (
              <NewCard icon="🤝" label="New Faction" sub={`Slot full (${activeFactions}/${effectiveMax})`} onClick={() => {}} disabled />
            )
          })()}
        </div>

        {/* Status legend */}
        <div
          style={{
            display: 'flex',
            gap: '2rem',
            padding: '1.5rem',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            flexWrap: 'wrap',
          }}
        >
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginRight: '0.5rem', flexShrink: 0 }}>
            STATUS KEY:
          </p>
          {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: cfg.color, fontWeight: 700, letterSpacing: '0.1em' }}>
                {cfg.icon} {cfg.label.toUpperCase()}
              </span>
              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>
                {key === 'draft'    && '— Yours only, not sent to DAW yet'}
                {key === 'pending'  && '— Applied for DAW, awaiting Daware review (usually within 48h)'}
                {key === 'hired'    && '— Approved for Superstar Status and on the roster'}
                {key === 'rejected' && "— Didn't meet guidelines, see notes"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Story Suggestions */}
      <div style={{ marginTop: '3rem', paddingTop: '2rem', borderTop: '1px solid var(--border)' }}>
        <div style={{ maxWidth: 640, marginLeft: 'auto', marginRight: 'auto' }}>
          <p className="section-label" style={{ marginBottom: '0.25rem', textAlign: 'center' }}>Fan Portal</p>
          <h2 className="section-title" style={{ fontSize: '1.8rem', marginBottom: '0.5rem', textAlign: 'center' }}>Story Suggestions</h2>
          <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em', lineHeight: 1.8, marginBottom: '0.75rem', textAlign: 'center' }}>
            Have an idea for a story you want to see your wrestler or faction pursue? Submit it here.<br />
            The creative team reviews all suggestions — if yours gets used, you&apos;ll be surprised on-screen!
          </p>

          {subscriptionTier === 'subscriber' && (
            <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#00c864', letterSpacing: '0.08em', fontWeight: 700, textAlign: 'center', marginBottom: '1.25rem' }}>
              ★ SUBSCRIBER — Enhanced creation limits active
            </p>
          )}

          {/* Submission form */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', padding: '1.5rem', marginBottom: '2rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Wrestler</label>
                <select className="form-input form-select" value={suggWrestlerId} onChange={(e) => { setSuggWrestlerId(e.target.value); if (e.target.value) setSuggTeamId('') }}>
                  <option value="">— select —</option>
                  {creations.filter((c) => c.type === 'wrestler' && c.status === 'hired').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label className="form-label">Faction</label>
                <select className="form-input form-select" value={suggTeamId} onChange={(e) => { setSuggTeamId(e.target.value); if (e.target.value) setSuggWrestlerId('') }}>
                  <option value="">— select —</option>
                  {creations.filter((c) => c.type === 'faction' && c.status === 'hired').map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-field" style={{ marginBottom: '0.75rem' }}>
              <label className="form-label">Your Story Idea</label>
              <textarea className="form-input form-textarea" rows={4} placeholder="Describe what you'd like to see happen…" value={suggBody} onChange={(e) => setSuggBody(e.target.value)} />
            </div>
            <div className="form-field" style={{ marginBottom: '1rem' }}>
              <label className="form-label">Attach Image <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>(optional)</span></label>
              <label
                onDragOver={(e) => { e.preventDefault(); setSuggDragOver(true) }}
                onDragLeave={() => setSuggDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault(); setSuggDragOver(false)
                  const file = e.dataTransfer.files?.[0]
                  if (file && file.type.startsWith('image/')) setSuggImageFile(file)
                }}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  gap: '0.4rem', padding: '1.25rem', cursor: 'var(--cursor-pointer)',
                  border: `2px dashed ${suggDragOver ? 'var(--purple-hot)' : suggImageFile ? '#00c864' : 'var(--border)'}`,
                  background: suggDragOver ? 'rgba(128,0,218,0.06)' : 'transparent',
                  transition: 'border-color 0.15s, background 0.15s',
                }}
              >
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => setSuggImageFile(e.target.files?.[0] ?? null)} />
                {suggImageFile ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <img src={suggPreviewUrl ?? ''} alt="Preview" style={{ maxHeight: 72, maxWidth: 100, objectFit: 'cover', border: '1px solid var(--border)', display: 'block' }} />
                    <div>
                      <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#00c864', letterSpacing: '0.08em', marginBottom: '0.25rem' }}>✓ {suggImageFile.name}</p>
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); setSuggImageFile(null) }}
                        style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', background: 'none', border: 'none', color: 'var(--text-dim)', cursor: 'var(--cursor-pointer)', letterSpacing: '0.08em', padding: 0 }}
                      >✕ remove</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span style={{ fontSize: '1.4rem', opacity: 0.5 }}>🖼</span>
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.1em', textAlign: 'center' }}>
                      Drag & drop an image here, or click to browse
                    </span>
                    <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', opacity: 0.6 }}>PNG, JPG, GIF up to 5 MB</span>
                  </>
                )}
              </label>
            </div>
            {suggError && <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--accent-red)', letterSpacing: '0.1em', marginBottom: '0.75rem' }}>{suggError}</p>}
            {suggToast && <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: '#00c864', letterSpacing: '0.1em', marginBottom: '0.75rem' }}>✓ Suggestion submitted!</p>}
            <button className="btn btn-primary" onClick={submitSuggestion} disabled={suggSubmitting}>{suggSubmitting ? 'Submitting…' : 'Submit Idea'}</button>
          </div>

          {/* Past submissions */}
          {suggestions.length > 0 && (
            <div>
              <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--purple-hot)', letterSpacing: '0.08em', fontWeight: 700, marginBottom: '0.75rem' }}>PAST SUBMISSIONS</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {suggestions.map((s) => {
                  const isAcknowledged = s.status === 'acknowledged'
                  const isApproved  = s.status === 'approved'
                  const isCompleted = s.status === 'completed'
                  const chatOpen = openChatId === s.id
                  // Approved stories turn green, completed ones gold; rejected look like any other submission
                  const tone = isApproved ? '#00c864' : isCompleted ? 'var(--gold)' : isAcknowledged ? '#3b82f6' : 'var(--purple)'
                  const leftBorder = tone
                  return (
                    <div key={s.id} style={{ padding: '0.85rem 1rem', background: isApproved ? 'rgba(0,200,100,0.06)' : isCompleted ? 'rgba(255,201,51,0.05)' : 'var(--surface)', border: '1px solid var(--border)', borderLeft: `3px solid ${leftBorder}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.3rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: isApproved ? '#00c864' : isCompleted ? 'var(--gold)' : isAcknowledged ? '#3b82f6' : 'var(--purple-hot)', fontWeight: 700, letterSpacing: '0.08em' }}>
                            {isApproved ? '✓ APPROVED — IN THE STORY' : isCompleted ? '★ STORY COMPLETED' : isAcknowledged ? '💬 IN DISCUSSION' : 'SUBMITTED'}
                          </span>
                        </div>
                        <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em' }}>{new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                      </div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: s.image_url ? '0.5rem' : 0 }}>{s.body}</p>
                      {s.image_url && (
                        <img src={s.image_url} alt="Attachment" style={{ maxWidth: '100%', maxHeight: 160, objectFit: 'cover', border: '1px solid var(--border)', display: 'block', marginTop: '0.4rem' }} />
                      )}
                      {/* Chat: open while in discussion or an approved story is running; read-only once completed */}
                      {suggChatEnabled && (isAcknowledged || isApproved || isCompleted) && (
                        <div style={{ marginTop: '0.65rem' }}>
                          <button
                            onClick={() => setOpenChatId(chatOpen ? null : s.id)}
                            style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.1em', padding: '0.3rem 0.7rem', background: chatOpen ? 'rgba(59,130,246,0.15)' : 'rgba(59,130,246,0.07)', border: '1px solid #3b82f6', color: '#3b82f6', cursor: 'var(--cursor-pointer)' }}
                          >
                            💬 {chatOpen ? 'Hide' : `View Discussion${(s.messages?.length ?? 0) > 0 ? ` (${s.messages!.length})` : ''}`}
                          </button>
                          {chatOpen && (
                            <div style={{ marginTop: '0.65rem', borderTop: '1px solid rgba(59,130,246,0.2)', paddingTop: '0.65rem' }}>
                              {(s.messages ?? []).length === 0 ? (
                                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>The creative team will reply here. Check back soon!</p>
                              ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.6rem' }}>
                                  {(s.messages ?? []).map(m => {
                                    const isAdminMsg = m.user_id !== user?.id
                                    return (
                                      <div key={m.id} style={{ padding: '0.45rem 0.7rem', background: isAdminMsg ? 'rgba(128,0,218,0.07)' : 'rgba(59,130,246,0.06)', border: `1px solid ${isAdminMsg ? 'rgba(128,0,218,0.2)' : 'rgba(59,130,246,0.18)'}`, borderLeft: `3px solid ${isAdminMsg ? 'var(--purple)' : '#3b82f6'}` }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.15rem' }}>
                                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, color: isAdminMsg ? 'var(--purple-hot)' : '#3b82f6', letterSpacing: '0.1em' }}>
                                            {isAdminMsg ? '★ Creative Team' : 'You'}
                                          </span>
                                          <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>
                                            {new Date(m.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                                          </span>
                                        </div>
                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>{m.message}</p>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                              {isCompleted ? (
                                <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: 'var(--gold)', letterSpacing: '0.08em' }}>The creative team marked this story completed, so the discussion is closed.</p>
                              ) : (
                              <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <input
                                  className="form-input"
                                  placeholder="Add to your idea…"
                                  value={chatMsg}
                                  onChange={e => setChatMsg(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter') sendFanMessage(s.id) }}
                                  style={{ flex: 1, fontSize: '0.72rem' }}
                                />
                                <button
                                  onClick={() => sendFanMessage(s.id)}
                                  disabled={!chatMsg.trim() || sendingChatMsg}
                                  style={{ padding: '0.4rem 0.85rem', background: 'rgba(59,130,246,0.15)', border: '1px solid #3b82f6', color: '#3b82f6', fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'var(--cursor-pointer)', opacity: (!chatMsg.trim() || sendingChatMsg) ? 0.5 : 1, flexShrink: 0 }}
                                >{sendingChatMsg ? '…' : 'Send'}</button>
                              </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {(openNewWrestler || editingWrestler) && (
        <WrestlerBuilderModal
          userId={user.id}
          onClose={() => { setOpenNewWrestler(false); setEditingWrestler(null) }}
          onSubmitted={fetchCreations}
          editData={editingWrestler ? {
            id: editingWrestler.id,
            name: editingWrestler.name,
            status: editingWrestler.status,
            gender: editingWrestler.gender ?? null,
            role: editingWrestler.role ?? null,
            country: editingWrestler.country ?? null,
            gimmick: editingWrestler.gimmick ?? null,
            bio: editingWrestler.bio ?? null,
          } : undefined}
        />
      )}
      {(openNewFaction || editingFaction) && (
        <FactionBuilderModal
          userId={user.id}
          onClose={() => { setOpenNewFaction(false); setEditingFaction(null) }}
          onSubmitted={fetchCreations}
          editData={editingFaction ? {
            id: editingFaction.id,
            name: editingFaction.name,
            status: editingFaction.status,
            bio: editingFaction.bio ?? null,
          } : undefined}
        />
      )}
    </>
  )
}

function NewCard({ icon, label, sub, onClick, disabled }: { icon: string; label: string; sub: string; onClick: () => void; disabled?: boolean }) {
  const [hover, setHover] = useState(false)
  return (
    <button
      onClick={disabled ? undefined : onClick}
      onMouseEnter={() => !disabled && setHover(true)}
      onMouseLeave={() => setHover(false)}
      disabled={disabled}
      style={{
        background: disabled ? 'transparent' : hover ? 'rgba(128,0,218,0.08)' : 'transparent',
        border: `2px dashed ${disabled ? 'rgba(255,255,255,0.08)' : hover ? 'var(--purple-hot)' : 'var(--border-hot)'}`,
        cursor: disabled ? 'default' : 'none',
        aspectRatio: '3/4',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.75rem',
        transition: 'color 0.2s, background-color 0.2s, border-color 0.2s, opacity 0.2s, transform 0.2s, box-shadow 0.2s',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <span style={{ fontSize: '2.5rem', opacity: disabled ? 0.3 : hover ? 1 : 0.4 }}>{icon}</span>
      <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', color: disabled ? 'var(--text-dim)' : hover ? 'var(--purple-hot)' : 'var(--text-dim)', textTransform: 'uppercase', lineHeight: 1 }}>
        {disabled ? label : `+ ${label}`}
      </p>
      <p style={{ fontFamily: 'var(--font-meta)', fontSize: '0.6875rem', color: disabled ? 'var(--accent-red)' : 'var(--text-dim)', letterSpacing: '0.08em' }}>
        {sub}
      </p>
    </button>
  )
}
