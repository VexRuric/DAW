'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

/* ── Account Management ──────────────────────────────── */

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  creative: 'Creative Team',
  writer: 'Writer',
  fan: 'Fan',
}

const ROLE_COLORS: Record<string, string> = {
  admin: 'var(--gold)',
  creative: 'var(--purple-hot)',
  writer: '#00c864',
  fan: 'var(--text-dim)',
}

interface UserIdentity { identity_id: string; provider: string; identity_data: Record<string, unknown> }
interface AccountRow { id: string; email: string; name: string; role: string; created_at: string; nickname?: string | null; identities: UserIdentity[] }

export function AccountManagement() {
  const [users, setUsers]       = useState<AccountRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState<string | null>(null)
  const [saving, setSaving]         = useState<string | null>(null)
  const [search, setSearch]         = useState('')
  const [filterRole, setFilterRole] = useState('all')
  const [retiring, setRetiring]     = useState<string | null>(null)
  const [combineExpandedId, setCombineExpandedId] = useState<string | null>(null)
  const [combineSearch, setCombineSearch] = useState('')
  const [combining, setCombining]   = useState(false)
  const [acctFeedback, setAcctFeedback] = useState<string | null>(null)
  const [tierMap, setTierMap]       = useState<Record<string, string>>({})
  const [savingTier, setSavingTier] = useState<string | null>(null)
  const [nicknameMap, setNicknameMap]   = useState<Record<string, string | null>>({})
  const [editNicknameId, setEditNicknameId] = useState<string | null>(null)
  const [nicknameInput, setNicknameInput]   = useState('')
  const [savingNickname, setSavingNickname] = useState(false)
  const [providerExpandedId, setProviderExpandedId] = useState<string | null>(null)
  const [unlinkingId, setUnlinkingId]   = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((d) => {
        if (d.error) { setError(d.error); return }
        setUsers(d.users)
      })
      .catch(() => setError('Failed to load users'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (users.length === 0) return
    supabase.from('profiles').select('id, subscription_tier').then(({ data }) => {
      const map: Record<string, string> = {}
      for (const p of data ?? []) map[p.id] = p.subscription_tier ?? 'fan'
      setTierMap(map)
    })
    supabase.from('user_profiles').select('id, nickname').then(({ data }) => {
      const map: Record<string, string | null> = {}
      for (const p of data ?? []) map[p.id] = p.nickname ?? null
      setNicknameMap(map)
    })
  }, [users])

  async function saveNickname(userId: string) {
    setSavingNickname(true)
    const value = nicknameInput.trim() || null
    await supabase.from('user_profiles').upsert({ id: userId, nickname: value, updated_at: new Date().toISOString() }, { onConflict: 'id' })
    setNicknameMap(prev => ({ ...prev, [userId]: value }))
    setEditNicknameId(null)
    setSavingNickname(false)
  }

  async function unlinkIdentity(userId: string, identityId: string, provider: string) {
    if (!confirm(`Remove ${provider} from this account? The user will no longer be able to sign in with ${provider}.`)) return
    setUnlinkingId(identityId)
    const res = await fetch('/api/admin/unlink-identity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, identityId }),
    })
    const data = await res.json()
    if (data.error) {
      alert(`Failed to unlink ${provider}: ${data.error}`)
    } else {
      setUsers(prev => prev.map(u => u.id === userId
        ? { ...u, identities: u.identities.filter(i => i.identity_id !== identityId) }
        : u
      ))
      setAcctFeedback(`${provider} unlinked from account.`)
      setTimeout(() => setAcctFeedback(null), 3000)
    }
    setUnlinkingId(null)
  }

  async function changeTier(userId: string, tier: string) {
    setSavingTier(userId)
    await supabase.from('profiles').update({ subscription_tier: tier }).eq('id', userId)
    setTierMap((prev) => ({ ...prev, [userId]: tier }))
    setSavingTier(null)
  }

  async function changeRole(userId: string, newRole: string) {
    setSaving(userId)
    const res = await fetch('/api/admin/set-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, role: newRole }),
    })
    const data = await res.json()
    if (data.error) {
      alert(data.error)
    } else {
      setUsers((prev) => prev.map((u) => u.id === userId ? { ...u, role: newRole } : u))
    }
    setSaving(null)
  }

  async function retireUser(userId: string, userName: string) {
    if (!confirm(`Retire "${userName}"? Their wrestlers and factions will become unassigned. The account login will be permanently deleted.`)) return
    setRetiring(userId)
    const res = await fetch('/api/admin/retire-account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) })
    const data = await res.json()
    if (data.error) { alert(data.error) }
    else { setUsers(prev => prev.filter(u => u.id !== userId)); setAcctFeedback(`Account "${userName}" retired.`) }
    setRetiring(null)
    setTimeout(() => setAcctFeedback(null), 3500)
  }

  async function combineAccounts(deleteUserId: string, keepUser: AccountRow) {
    if (!confirm(`Merge into "${keepUser.name}" and delete the other account? This cannot be undone.`)) return
    setCombining(true)
    const res = await fetch('/api/admin/combine-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deleteUserId, keepUserId: keepUser.id }) })
    const data = await res.json()
    if (data.error) { alert(data.error) }
    else { setUsers(prev => prev.filter(u => u.id !== deleteUserId)); setAcctFeedback(`Account merged into "${keepUser.name}".`); setCombineExpandedId(null); setCombineSearch('') }
    setCombining(false)
    setTimeout(() => setAcctFeedback(null), 3500)
  }

  const filtered = users.filter((u) => {
    const matchSearch = !search || u.name.toLowerCase().includes(search.toLowerCase()) || (u.email ?? '').toLowerCase().includes(search.toLowerCase())
    const matchRole = filterRole === 'all' || u.role === filterRole
    return matchSearch && matchRole
  })

  return (
    <div>
      <h2 style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--text-strong)', textTransform:'uppercase', marginBottom:'0.5rem' }}>Account Management</h2>
      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.65rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginBottom:'1.5rem' }}>
        Change user roles. Creative Team can access the admin panel but cannot edit accounts. Writers can edit news.
      </p>

      {error && (
        <div style={{ padding:'0.75rem 1rem', background:'rgba(255,51,85,0.1)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>
          ✕ {error}{error.includes('SERVICE_ROLE_KEY') ? ' — add SUPABASE_SERVICE_ROLE_KEY to your Vercel environment variables.' : ''}
        </div>
      )}
      {acctFeedback && (
        <div style={{ padding:'0.65rem 1rem', background:'rgba(0,200,100,0.12)', border:'1px solid #00c864', color:'#00c864', fontFamily:'var(--font-meta)', fontSize:'0.68rem', letterSpacing:'0.08em', marginBottom:'1rem' }}>✓ {acctFeedback}</div>
      )}

      <div style={{ display:'flex', gap:'0.75rem', marginBottom:'1.25rem', flexWrap:'wrap' }}>
        <input
          className="form-input"
          placeholder="Search by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex:1, minWidth:200, fontSize:'0.75rem' }}
        />
        <select
          className="form-input form-select"
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          style={{ width:'auto', fontSize:'0.72rem' }}
        >
          <option value="all">All Roles</option>
          {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {loading ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>Loading users…</p>
      ) : filtered.length === 0 ? (
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>No users found.</p>
      ) : (
        <div style={{ background:'var(--surface)', border:'1px solid var(--border)', overflow:'hidden' }}>
          {/* Header */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 180px 160px 160px 170px', gap:'0.75rem', padding:'0.6rem 1.25rem', background:'var(--surface-2)', borderBottom:'1px solid var(--border)' }}>
            {['User', 'Email', 'Joined', 'Role', ''].map((h) => (
              <span key={h} style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', fontWeight:700, letterSpacing:'0.15em', color:'var(--text-dim)' }}>{h}</span>
            ))}
          </div>
          {filtered.map((u) => (
            <div key={u.id}>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 180px 160px 160px 170px', gap:'0.75rem', padding:'0.75rem 1.25rem', borderBottom: combineExpandedId === u.id ? 'none' : '1px solid rgba(42,42,51,0.5)', alignItems:'center', opacity: (saving === u.id || retiring === u.id) ? 0.5 : 1, transition:'opacity 0.15s' }}>
                <div style={{ display:'flex', alignItems:'center', gap:'0.75rem' }}>
                  <div style={{ width:32, height:32, borderRadius:'50%', background: `${ROLE_COLORS[u.role] ?? 'var(--surface-2)'}22`, border:`1px solid ${ROLE_COLORS[u.role] ?? 'var(--border)'}`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                    <span style={{ fontFamily:'var(--font-display)', fontSize:'0.8rem', color: ROLE_COLORS[u.role] ?? 'var(--text-dim)', textTransform:'uppercase' }}>{u.name.charAt(0)}</span>
                  </div>
                  <div>
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-strong)', fontWeight:700, letterSpacing:'0.05em' }}>{u.name}</p>
                    {nicknameMap[u.id] ? (
                      <div style={{ display:'flex', alignItems:'center', gap:'0.35rem', marginTop:'0.15rem' }}>
                        <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--purple-hot)', letterSpacing:'0.06em' }}>"{nicknameMap[u.id]}"</span>
                        <button onClick={() => { setEditNicknameId(u.id); setNicknameInput(nicknameMap[u.id] ?? '') }} style={{ background:'none', border:'none', color:'var(--text-dim)', fontSize:'0.6rem', cursor:'var(--cursor-pointer)', padding:0, lineHeight:1 }} title="Edit nickname">✎</button>
                      </div>
                    ) : (
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.55rem', color:'var(--text-dim)', letterSpacing:'0.05em', marginTop:'0.1rem' }}>ID: {u.id.slice(0, 8)}…</p>
                    )}
                  </div>
                </div>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-muted)', letterSpacing:'0.04em', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.email ?? '—'}</span>
                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.06em' }}>
                  {new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
                <select
                  className="form-input form-select"
                  value={u.role}
                  onChange={(e) => changeRole(u.id, e.target.value)}
                  disabled={saving === u.id}
                  style={{ fontSize:'0.65rem', padding:'0.3rem 2rem 0.3rem 0.6rem', color: ROLE_COLORS[u.role] ?? 'var(--text-muted)', fontWeight:700 }}
                >
                  {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <div style={{ display:'flex', gap:'0.35rem', flexWrap:'wrap' }}>
                  {u.role === 'fan' && (() => {
                    const tier = tierMap[u.id] ?? 'fan'
                    const isSub = tier === 'subscriber'
                    return (
                      <button
                        onClick={() => changeTier(u.id, isSub ? 'fan' : 'subscriber')}
                        disabled={savingTier === u.id}
                        style={{ padding:'0.3rem 0.55rem', background: isSub ? 'rgba(0,200,100,0.15)' : 'rgba(0,0,0,0.15)', border:`1px solid ${isSub ? '#00c864' : 'var(--border)'}`, color: isSub ? '#00c864' : 'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.52rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)', opacity: savingTier === u.id ? 0.5 : 1, whiteSpace:'nowrap' }}
                        title={isSub ? 'Click to remove subscriber status' : 'Click to grant subscriber perks'}
                      >
                        {isSub ? '★ Sub' : '☆ Fan'}
                      </button>
                    )
                  })()}
                  <button onClick={() => { setEditNicknameId(editNicknameId === u.id ? null : u.id); setNicknameInput(nicknameMap[u.id] ?? '') }} style={{ padding:'0.3rem 0.55rem', background: editNicknameId === u.id ? 'rgba(168,77,255,0.2)' : 'rgba(168,77,255,0.08)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.56rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>✎ Nickname</button>
                  <button onClick={() => { setProviderExpandedId(providerExpandedId === u.id ? null : u.id); setCombineExpandedId(null) }} style={{ padding:'0.3rem 0.55rem', background: providerExpandedId === u.id ? 'rgba(88,101,242,0.25)' : 'rgba(88,101,242,0.08)', border:'1px solid rgba(88,101,242,0.5)', color:'#8b9cff', fontFamily:'var(--font-meta)', fontSize:'0.56rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>⊕ Providers</button>
                  <button onClick={() => { setCombineExpandedId(combineExpandedId === u.id ? null : u.id); setCombineSearch(''); setProviderExpandedId(null) }} style={{ padding:'0.3rem 0.55rem', background: combineExpandedId === u.id ? 'rgba(255,159,0,0.2)' : 'rgba(255,159,0,0.08)', border:'1px solid rgba(255,159,0,0.5)', color:'var(--gold)', fontFamily:'var(--font-meta)', fontSize:'0.56rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)' }}>⇄ Merge</button>
                  <button onClick={() => retireUser(u.id, u.name)} disabled={retiring === u.id} style={{ padding:'0.3rem 0.55rem', background:'rgba(255,51,85,0.08)', border:'1px solid var(--accent-red)', color:'var(--accent-red)', fontFamily:'var(--font-meta)', fontSize:'0.56rem', fontWeight:700, letterSpacing:'0.08em', cursor:'var(--cursor-pointer)', opacity: retiring === u.id ? 0.4 : 1 }}>Retire</button>
                </div>
              </div>
              {editNicknameId === u.id && (
                <div style={{ padding:'0.85rem 1.25rem', background:'rgba(168,77,255,0.05)', borderBottom:'1px solid var(--border)', borderLeft:'3px solid var(--purple)', display:'flex', alignItems:'center', gap:'0.75rem', flexWrap:'wrap' }}>
                  <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--purple-hot)', letterSpacing:'0.15em', fontWeight:700, whiteSpace:'nowrap' }}>NICKNAME — {u.name.toUpperCase()}</span>
                  <input
                    className="form-input"
                    placeholder="Enter nickname (leave blank to clear)"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveNickname(u.id); if (e.key === 'Escape') setEditNicknameId(null) }}
                    autoFocus
                    style={{ fontSize:'0.72rem', maxWidth:280, flex:1, minWidth:160 }}
                  />
                  <button onClick={() => saveNickname(u.id)} disabled={savingNickname} style={{ padding:'0.4rem 0.9rem', background:'var(--purple)', border:'none', color:'white', fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, letterSpacing:'0.1em', cursor:'var(--cursor-pointer)', opacity: savingNickname ? 0.6 : 1, whiteSpace:'nowrap' }}>{savingNickname ? 'Saving…' : nicknameInput.trim() ? 'Save' : 'Clear'}</button>
                  <button onClick={() => setEditNicknameId(null)} style={{ padding:'0.4rem 0.75rem', background:'transparent', border:'1px solid var(--border)', color:'var(--text-dim)', fontFamily:'var(--font-meta)', fontSize:'0.62rem', cursor:'var(--cursor-pointer)' }}>Cancel</button>
                </div>
              )}
              {providerExpandedId === u.id && (() => {
                const PROVIDER_META: Record<string, { label: string; color: string; bg: string }> = {
                  discord: { label: 'Discord', color: '#8b9cff', bg: 'rgba(88,101,242,0.12)' },
                  twitch:  { label: 'Twitch',  color: '#bf8fff', bg: 'rgba(145,70,255,0.12)' },
                  google:  { label: 'Google',  color: '#ff8b8b', bg: 'rgba(234,67,53,0.12)'  },
                  email:   { label: 'Email',   color: 'var(--text-muted)', bg: 'rgba(255,255,255,0.05)' },
                }
                const linked = u.identities ?? []
                return (
                  <div style={{ padding:'1rem 1.25rem', background:'rgba(88,101,242,0.04)', borderBottom:'1px solid var(--border)', borderLeft:'3px solid #5865f2' }}>
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'#8b9cff', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.75rem' }}>LINKED PROVIDERS — {u.name.toUpperCase()}</p>
                    {linked.length === 0 ? (
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.06em' }}>No linked providers found.</p>
                    ) : (
                      <div style={{ display:'flex', flexWrap:'wrap', gap:'0.6rem', marginBottom:'0.75rem' }}>
                        {linked.map(identity => {
                          const meta = PROVIDER_META[identity.provider] ?? { label: identity.provider, color: 'var(--text-muted)', bg: 'rgba(255,255,255,0.05)' }
                          const subLabel = (identity.identity_data?.email as string) || (identity.identity_data?.name as string) || (identity.identity_data?.full_name as string) || ''
                          return (
                            <div key={identity.identity_id} style={{ display:'flex', alignItems:'center', gap:'0.5rem', padding:'0.4rem 0.75rem', background: meta.bg, border:`1px solid ${meta.color}55`, minWidth:120 }}>
                              <div style={{ flex:1 }}>
                                <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', fontWeight:700, color: meta.color, letterSpacing:'0.08em' }}>{meta.label}</span>
                                {subLabel && <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.52rem', color:'var(--text-dim)', letterSpacing:'0.04em', marginTop:'0.1rem' }}>{subLabel}</p>}
                              </div>
                              {identity.provider !== 'email' && (
                                <button
                                  onClick={() => unlinkIdentity(u.id, identity.identity_id, meta.label)}
                                  disabled={unlinkingId === identity.identity_id}
                                  title={`Remove ${meta.label}`}
                                  style={{ background:'transparent', border:'none', color:'var(--text-dim)', cursor:'var(--cursor-pointer)', fontSize:'0.7rem', lineHeight:1, padding:'0.15rem', flexShrink:0, opacity: unlinkingId === identity.identity_id ? 0.4 : 1 }}
                                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = 'var(--accent-red)'}
                                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-dim)'}
                                >✕</button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.56rem', color:'var(--text-dim)', letterSpacing:'0.05em', lineHeight:1.6 }}>
                      To add a provider, the user must sign in via that provider in a standard browser — OAuth flows cannot be initiated from the admin panel.
                    </p>
                  </div>
                )
              })()}
              {combineExpandedId === u.id && (
                <div style={{ padding:'1rem 1rem 1rem 2rem', background:'rgba(255,159,0,0.04)', borderBottom:'1px solid var(--border)', borderLeft:'3px solid var(--gold)' }}>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--gold)', letterSpacing:'0.2em', fontWeight:700, marginBottom:'0.5rem' }}>MERGE — {u.name.toUpperCase()}</p>
                  <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-muted)', letterSpacing:'0.05em', marginBottom:'0.75rem', lineHeight:1.6 }}>
                    All wrestlers and factions owned by <strong style={{ color:'var(--text-strong)' }}>{u.name}</strong> will transfer to the selected account. {u.name}&apos;s login will then be permanently deleted.
                  </p>
                  <input className="form-input" placeholder="Search account to keep…" value={combineSearch} onChange={(e) => setCombineSearch(e.target.value)} style={{ fontSize:'0.72rem', maxWidth:360, marginBottom:'0.5rem' }} autoFocus />
                  {combineSearch.trim() && (() => {
                    const q = combineSearch.toLowerCase()
                    const matches = users.filter(other => other.id !== u.id && (other.name.toLowerCase().includes(q) || (other.email ?? '').toLowerCase().includes(q))).slice(0, 6)
                    return matches.length === 0 ? (
                      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.62rem', color:'var(--text-dim)', letterSpacing:'0.1em' }}>No accounts found.</p>
                    ) : (
                      <div style={{ display:'flex', flexDirection:'column', gap:'0.35rem', maxWidth:400 }}>
                        {matches.map(target => (
                          <button key={target.id} onClick={() => combineAccounts(u.id, target)} disabled={combining} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0.55rem 0.9rem', background:'var(--surface)', border:'1px solid var(--border)', textAlign:'left', cursor:'var(--cursor-pointer)' }}
                            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--gold)' }}
                            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)' }}
                          >
                            <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-strong)', letterSpacing:'0.05em' }}>{target.name}</span>
                            <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color:'var(--text-dim)', letterSpacing:'0.06em' }}>{target.email ?? ''}</span>
                          </button>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.58rem', color:'var(--text-dim)', letterSpacing:'0.1em', marginTop:'1rem' }}>
        {filtered.length} of {users.length} user{users.length !== 1 ? 's' : ''}
      </p>
    </div>
  )
}
