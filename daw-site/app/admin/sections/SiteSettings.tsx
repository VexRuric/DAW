'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

/* ── Site Settings ───────────────────────────────────── */

export function SiteSettings() {
  const [twitchChannel, setTwitchChannel] = useState('')
  const [discordUrl, setDiscordUrl]       = useState('')
  const [twitterUrl, setTwitterUrl]       = useState('')
  const [titleImageUrl, setTitleImageUrl]   = useState('')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [matchcardShowImages, setMatchcardShowImages] = useState(true)
  const [matchcardShowFactionLogos, setMatchcardShowFactionLogos] = useState(true)
  const [suggestionChatEnabled, setSuggestionChatEnabled] = useState(false)
  const [loading, setLoading]   = useState(true)
  const [saving, setSaving]     = useState(false)
  const [saved, setSaved]       = useState(false)
  const [imgFile, setImgFile]   = useState<File | null>(null)
  const [imgPreview, setImgPreview] = useState<string | null>(null)
  const [uploading, setUploading]   = useState(false)
  const [uploadErr, setUploadErr]   = useState<string | null>(null)

  useEffect(() => {
    supabase.from('site_settings').select('key, value').then(({ data }) => {
      const map = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]))
      setTwitchChannel(map.twitch_channel ?? 'daware')
      setDiscordUrl(map.discord_url ?? '')
      setTwitterUrl(map.twitter_url ?? '')
      setTitleImageUrl(map.title_image_url ?? '')
      setImgPreview(map.title_image_url || null)
      setYoutubeUrl(map.youtube_url ?? '')
      setMatchcardShowImages(map.matchcard_show_images !== 'false')
      setMatchcardShowFactionLogos(map.matchcard_show_faction_logos !== 'false')
      setSuggestionChatEnabled(map.suggestion_chat_enabled === 'true')
      setLoading(false)
    })
  }, [])

  async function save() {
    setSaving(true); setSaved(false)
    await Promise.all([
      supabase.from('site_settings').upsert({ key: 'twitch_channel',  value: twitchChannel }),
      supabase.from('site_settings').upsert({ key: 'discord_url',     value: discordUrl }),
      supabase.from('site_settings').upsert({ key: 'twitter_url',     value: twitterUrl }),
      supabase.from('site_settings').upsert({ key: 'title_image_url', value: titleImageUrl }),
      supabase.from('site_settings').upsert({ key: 'youtube_url', value: youtubeUrl }),
      supabase.from('site_settings').upsert({ key: 'matchcard_show_images', value: matchcardShowImages ? 'true' : 'false' }),
      supabase.from('site_settings').upsert({ key: 'matchcard_show_faction_logos', value: matchcardShowFactionLogos ? 'true' : 'false' }),
      supabase.from('site_settings').upsert({ key: 'suggestion_chat_enabled', value: suggestionChatEnabled ? 'true' : 'false' }),
    ])
    setSaving(false); setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  async function uploadImage() {
    if (!imgFile) return
    setUploading(true); setUploadErr(null)
    const fd = new FormData()
    fd.append('file', imgFile)
    const res  = await fetch('/api/admin/upload-site-image', { method: 'POST', body: fd })
    const json = await res.json()
    if (json.publicUrl) {
      setTitleImageUrl(json.publicUrl)
      setImgPreview(json.publicUrl)
      setImgFile(null)
    } else {
      setUploadErr(json.error ?? 'Upload failed')
    }
    setUploading(false)
  }

  const label: React.CSSProperties = { fontFamily: 'var(--font-meta)', fontSize: '0.6rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--text-dim)', display: 'block', marginBottom: '0.35rem' }
  const hint: React.CSSProperties  = { fontFamily: 'var(--font-meta)', fontSize: '0.58rem', color: 'var(--text-dim)', letterSpacing: '0.06em', marginTop: '0.35rem' }

  return (
    <div>
      <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', marginBottom:'1.5rem' }}>Site Settings</h2>
      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading…</p>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:'1.75rem', maxWidth:520 }}>

          {/* Twitch Channel */}
          <div>
            <span style={label}>Twitch Channel</span>
            <input
              className="form-input"
              value={twitchChannel}
              onChange={(e) => setTwitchChannel(e.target.value.trim())}
              placeholder="daware"
            />
            <p style={hint}>Controls the stream embed, Twitch link, and live-status detection in the top bar.</p>
          </div>

          {/* Discord */}
          <div>
            <span style={label}>Discord Invite URL</span>
            <input
              className="form-input"
              value={discordUrl}
              onChange={(e) => setDiscordUrl(e.target.value.trim())}
              placeholder="https://discord.gg/…"
            />
            <p style={hint}>Full invite link shown in the top bar, footer, and community section. Leave blank to hide the Discord link.</p>
          </div>

          {/* Twitter / X */}
          <div>
            <span style={label}>Twitter / X Profile URL</span>
            <input
              className="form-input"
              value={twitterUrl}
              onChange={(e) => setTwitterUrl(e.target.value.trim())}
              placeholder="https://twitter.com/…"
            />
            <p style={hint}>Full profile URL shown in the top bar, footer, and community section. Leave blank to hide the Twitter link.</p>
          </div>

          {/* YouTube Video / Playlist */}
          <div>
            <span style={label}>Homepage YouTube Video / Playlist</span>
            <input
              className="form-input"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value.trim())}
              placeholder="https://www.youtube.com/playlist?list=… or watch?v=…"
            />
            <p style={hint}>Paste any YouTube video or playlist URL. Leave blank to use the default playlist. Supports youtube.com/watch, youtube.com/playlist, and youtu.be links.</p>
          </div>

          {/* Title Image */}
          <div>
            <span style={label}>Title / Hero Image URL</span>
            <input
              className="form-input"
              value={titleImageUrl}
              onChange={(e) => setTitleImageUrl(e.target.value.trim())}
              placeholder="https://…"
              style={{ marginBottom: '0.75rem' }}
            />
            {imgPreview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imgPreview} alt="Title image preview" style={{ display:'block', maxWidth:320, border:'1px solid var(--border)', marginBottom:'0.75rem' }} />
            )}
            <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
              <label style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', color:'var(--purple-hot)', border:'1px solid var(--purple)', padding:'0.45rem 0.9rem', cursor:'var(--cursor-pointer)' }}>
                Choose File
                <input type="file" accept="image/*" style={{ display:'none' }} onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) { setImgFile(f); setImgPreview(URL.createObjectURL(f)) }
                }} />
              </label>
              {imgFile && (
                <button onClick={uploadImage} disabled={uploading} style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.1em', padding:'0.45rem 0.9rem', background:'rgba(168,77,255,0.15)', border:'1px solid var(--purple-hot)', color:'var(--purple-hot)', cursor:'var(--cursor-pointer)' }}>
                  {uploading ? 'Uploading…' : '↑ Upload'}
                </button>
              )}
            </div>
            {uploadErr && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--accent-red)', marginTop:'0.4rem' }}>{uploadErr}</p>}
            <p style={hint}>Displayed on the home page hero area. Upload or paste a direct URL.</p>
          </div>

          {/* Matchcard Images */}
          <div>
            <span style={label}>Matchcard Images</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'var(--cursor-pointer)' }}>
                <input type="checkbox" checked={matchcardShowImages} onChange={e => setMatchcardShowImages(e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--purple-hot)', cursor: 'var(--cursor-pointer)' }} />
                <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-strong)', letterSpacing: '0.04em' }}>Show wrestler &amp; team images</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: matchcardShowImages ? 'pointer' : 'default', opacity: matchcardShowImages ? 1 : 0.4 }}>
                <input type="checkbox" checked={matchcardShowFactionLogos} disabled={!matchcardShowImages} onChange={e => setMatchcardShowFactionLogos(e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--purple-hot)', cursor: matchcardShowImages ? 'pointer' : 'default' }} />
                <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-strong)', letterSpacing: '0.04em' }}>Use faction logos <span style={{ color: 'var(--text-dim)' }}>(off = show first member&apos;s render instead)</span></span>
              </label>
            </div>
            <p style={hint}>Controls images shown on the home page matchcard.</p>
          </div>

          {/* Suggestion Chat */}
          <div>
            <span style={label}>Story Suggestion Chat</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'var(--cursor-pointer)' }}>
              <input type="checkbox" checked={suggestionChatEnabled} onChange={e => setSuggestionChatEnabled(e.target.checked)} style={{ width: 15, height: 15, accentColor: 'var(--purple-hot)', cursor: 'var(--cursor-pointer)' }} />
              <span style={{ fontFamily: 'var(--font-meta)', fontSize: '0.65rem', color: 'var(--text-strong)', letterSpacing: '0.04em' }}>Enable back-and-forth chat on suggestions</span>
            </label>
            <p style={hint}>When enabled, admins can acknowledge a suggestion to open a discussion thread. Fans can reply to refine their idea before it is approved or rejected.</p>
          </div>

          {/* Save */}
          <div>
            <button
              onClick={save}
              disabled={saving}
              style={{ fontFamily:'var(--font-meta)', fontSize:'0.7rem', fontWeight:700, letterSpacing:'0.12em', padding:'0.6rem 1.5rem', background: saved ? 'rgba(0,200,100,0.15)' : 'rgba(168,77,255,0.15)', border:`1px solid ${saved ? '#00c864' : 'var(--purple-hot)'}`, color: saved ? '#00c864' : 'var(--purple-hot)', cursor:'var(--cursor-pointer)', transition:'all 0.2s' }}
            >
              {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Settings'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
