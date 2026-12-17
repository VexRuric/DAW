'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import AnnouncerDesk from './sections/AnnouncerDesk'
import { DEFAULT_CREATIVE_SECTIONS } from './permissions'
import type { Section } from './permissions'
import { PendingApprovals } from './sections/PendingApprovals'
import { ShowBooker } from './sections/ShowBooker'
import { ResultsEntry } from './sections/ResultsEntry'
import { ScheduleEditor } from './sections/ScheduleEditor'
import { ChampionsSection } from './sections/ChampionsSection'
import { OwnershipSection } from './sections/OwnershipSection'
import { RosterImages } from './sections/RosterImages'
import { TitleImages } from './sections/TitleImages'
import { RosterEdits } from './sections/RosterEdits'
import { FactionEdits } from './sections/FactionEdits'
import { LegendsSection } from './sections/LegendsSection'
import { FinesSection } from './sections/FinesSection'
import { StoryDevelopment } from './sections/StoryDevelopment'
import { StorySuggestions } from './sections/StorySuggestions'
import { SupportTickets } from './sections/SupportTickets'
import { AccountManagement } from './sections/AccountManagement'
import { SiteSettings } from './sections/SiteSettings'
import { RolePermissions } from './sections/RolePermissions'
import { NewsTemplates } from './sections/NewsTemplates'
import { StoryNotesWindow } from './sections/StoryNotesWindow'

const ADMIN_ONLY_SECTIONS = new Set<Section>(['accounts', 'settings', 'permissions'])

/* ── Admin Page ──────────────────────────────────────── */

export default function AdminDashboard() {
  const { isAdmin, isCreative, loading } = useAuth()
  const [section, setSection]           = useState<Section>('approvals')
  const [showNotes, setShowNotes]       = useState(false)
  const [approvalCount, setApprovalCount] = useState(0)
  const [creativeSections, setCreativeSections] = useState<Section[]>(DEFAULT_CREATIVE_SECTIONS)

  useEffect(() => {
    supabase.from('site_settings').select('value').eq('key', 'role_permissions').single().then(({ data }) => {
      if (data?.value) {
        try {
          const p = JSON.parse(data.value)
          if (Array.isArray(p.creative_sections)) setCreativeSections(p.creative_sections)
        } catch { /* use defaults */ }
      }
    })
  }, [])

  if (loading) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh' }}>
        <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.75rem', color:'var(--text-dim)', letterSpacing:'0.2em' }}>LOADING…</p>
      </div>
    )
  }

  if (!isAdmin && !isCreative) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh', flexDirection:'column', gap:'1rem' }}>
        <p style={{ fontFamily:'var(--font-display)', fontSize:'2rem', color:'var(--accent-red)', textTransform:'uppercase' }}>Access Denied</p>
        <Link href="/" style={{ fontFamily:'var(--font-meta)', fontSize:'0.72rem', color:'var(--text-dim)', letterSpacing:'0.15em' }}>← Back to Site</Link>
      </div>
    )
  }

  interface NavGroup { label?: string; items: { id: Section; label: string; badge?: number }[] }

  function canAccess(s: Section): boolean {
    if (isAdmin) return true
    if (ADMIN_ONLY_SECTIONS.has(s)) return false
    return creativeSections.includes(s)
  }

  const ALL_NAV: NavGroup[] = [
    { items: [{ id: 'approvals', label: 'Pending Approvals', badge: approvalCount }, { id: 'support', label: 'Support Tickets' }] },
    { label: 'Show Management', items: [
      { id: 'schedule',  label: 'Schedule Editor' },
      { id: 'booker',    label: 'Show Booker' },
      { id: 'results',   label: 'Results Entry' },
      { id: 'announcer', label: 'Announcer Desk' },
    ]},
    { label: 'Roster & Factions', items: [
      { id: 'edits',     label: 'Roster Edits' },
      { id: 'factions',  label: 'Faction Edits' },
      { id: 'champions', label: 'Champions' },
      { id: 'legends',   label: 'Legends' },
      { id: 'ownership', label: 'Assign Ownership' },
    ]},
    { label: 'Images', items: [
      { id: 'images',      label: 'Roster Images' },
      { id: 'titleimages', label: 'Title Images' },
    ]},
    { label: 'Creative', items: [
      { id: 'story',       label: 'Story Development' },
      { id: 'suggestions', label: 'Fan Suggestions' },
      { id: 'news',        label: 'News Templates' },
    ]},
    { label: 'Administration', items: [
      { id: 'accounts',    label: 'Account Management' },
      { id: 'settings',    label: 'Site Settings' },
      { id: 'permissions', label: 'Role Permissions' },
    ]},
  ]

  const NAV_GROUPS: NavGroup[] = ALL_NAV
    .map((g) => ({ ...g, items: g.items.filter((s) => canAccess(s.id)) }))
    .filter((g) => g.items.length > 0)

  return (
    <>
      <div className="admin-layout">
        <aside className="admin-sidebar">
          <div style={{ padding:'1.25rem 1.5rem', borderBottom:'1px solid var(--border)', marginBottom:'0.5rem' }}>
            <p style={{ fontFamily:'var(--font-meta)', fontSize:'0.6rem', color: isAdmin ? 'var(--gold)' : 'var(--purple-hot)', letterSpacing:'0.25em', fontWeight:700 }}>{isAdmin ? 'ADMIN PANEL' : 'CREATIVE TEAM'}</p>
            <p style={{ fontFamily:'var(--font-display)', fontSize:'1.5rem', color:'var(--text-strong)', textTransform:'uppercase', lineHeight:1.1, marginTop:'0.25rem' }}>Dashboard</p>
          </div>
          {NAV_GROUPS.map((group, gi) => (
            <div key={gi}>
              {group.label && (
                <div style={{ padding: gi === 0 ? '0.5rem 1.5rem 0.2rem' : '0.75rem 1.5rem 0.2rem', fontFamily:'var(--font-meta)', fontSize:'0.52rem', color:'var(--text-dim)', letterSpacing:'0.2em', fontWeight:700, borderTop: gi > 0 ? '1px solid var(--border)' : 'none' }}>
                  {group.label}
                </div>
              )}
              {group.label === 'Show Management' && (
                <Link href="/admin/match-select" className="admin-nav-item" style={{ display:'flex', alignItems:'center', gap:'0.4rem' }}>
                  Match Setup <span style={{ fontFamily:'var(--font-meta)', fontSize:'0.5rem', letterSpacing:'0.15em', color:'var(--gold)', border:'1px solid var(--gold)', padding:'0 0.3rem' }}>BETA</span>
                </Link>
              )}
              {group.items.map((s) => (
                <button key={s.id} onClick={() => setSection(s.id)} className={`admin-nav-item${section === s.id ? ' active' : ''}`}>
                  {s.label}
                  {s.badge !== undefined && s.badge > 0 && <span className="admin-badge">{s.badge}</span>}
                </button>
              ))}
            </div>
          ))}
          <div style={{ marginTop:'auto', padding:'1rem 1.5rem', borderTop:'1px solid var(--border)' }}>
            <button onClick={() => setShowNotes(!showNotes)} className="nav-btn" style={{ width:'100%', padding:'0.65rem', background:'rgba(128,0,218,0.15)', border:'1px solid var(--purple)', color:'var(--purple-hot)', fontFamily:'var(--font-meta)', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.12em', cursor:'var(--cursor-pointer)' }}>📋 Story Notes</button>
            <Link href="/" className="admin-nav-item" style={{ marginTop:'0.5rem', display:'flex', borderLeft:'none', color:'var(--text-dim)' }}>← Back to Site</Link>
          </div>
        </aside>
        <main className="admin-content">
          {section === 'approvals'  && canAccess('approvals')  && <PendingApprovals onCountChange={setApprovalCount} />}
          {section === 'booker'      && canAccess('booker')      && <ShowBooker />}
          {section === 'results'     && canAccess('results')     && <ResultsEntry />}
          {section === 'announcer'   && canAccess('announcer')   && <AnnouncerDesk />}
          {section === 'schedule'    && canAccess('schedule')    && <ScheduleEditor />}
          {section === 'champions'   && canAccess('champions')   && <ChampionsSection />}
          {section === 'ownership'   && canAccess('ownership')   && <OwnershipSection />}
          {section === 'images'      && canAccess('images')      && <RosterImages />}
          {section === 'titleimages' && canAccess('titleimages') && <TitleImages />}
          {section === 'edits'       && canAccess('edits')       && <RosterEdits />}
          {section === 'factions'    && canAccess('factions')    && <FactionEdits />}
          {section === 'legends'     && canAccess('legends')     && <LegendsSection />}
          {section === 'fines'       && canAccess('fines')       && <FinesSection />}
          {section === 'story'       && canAccess('story')       && <StoryDevelopment />}
          {section === 'suggestions' && canAccess('suggestions') && <StorySuggestions />}
          {section === 'support'     && canAccess('support')     && <SupportTickets />}
          {section === 'accounts'    && isAdmin && <AccountManagement />}
          {section === 'settings'    && isAdmin && <SiteSettings />}
          {section === 'permissions' && isAdmin && <RolePermissions />}
          {section === 'news'        && canAccess('news') && <NewsTemplates />}
        </main>
      </div>
      {showNotes && <StoryNotesWindow onClose={() => setShowNotes(false)} />}
    </>
  )
}
