'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { DEFAULT_CREATIVE_SECTIONS } from './permissions'
import type { Section } from './permissions'
import { WORKSPACES, BADGE_HELP, tabSlug } from './workspaces'
import type { Tab } from './workspaces'
import { Icon } from './Icon'
import { HomeSection } from './sections/HomeSection'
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
import AnnouncerDesk from './sections/AnnouncerDesk'
import MatchSetup from './match-select/MatchSetup'
import { ShowPlanner } from './sections/ShowPlanner'
import { ShowBookerBeta } from './sections/ShowBookerBeta'
import type { PlannerTarget } from './sections/ShowPlanner'

const ADMIN_ONLY_SECTIONS = new Set<Section>(['accounts', 'settings', 'permissions'])
const COUNT_REFRESH_MS = 60_000

/* ── Quick jump (Ctrl/Cmd+K) ─────────────────────────────────── */

interface Dest { ws: string; tab: string | null; label: string; area: string }

function QuickJump({ dests, onPick, onClose }: { dests: Dest[]; onPick: (d: Dest) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const prev = useRef<Element | null>(null)

  useEffect(() => {
    prev.current = document.activeElement
    inputRef.current?.focus()
    return () => { (prev.current as HTMLElement | null)?.focus?.() }
  }, [])

  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n ? dests.filter(d => `${d.area} ${d.label}`.toLowerCase().includes(n)) : dests
  }, [dests, q])
  const at = Math.min(i, Math.max(list.length - 1, 0))

  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(at + 1, list.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(at - 1, 0)) }
    else if (e.key === 'Enter' && list[at]) { e.preventDefault(); onPick(list[at]) }
  }

  return (
    <div className="shell-qj-back" onClick={onClose}>
      <div className="shell-qj" role="dialog" aria-modal="true" aria-label="Jump to a screen" onClick={e => e.stopPropagation()} onKeyDown={key}>
        <input ref={inputRef} value={q} onChange={e => { setQ(e.target.value); setI(0) }} placeholder="Jump to… (try “fines” or “booker”)"
          aria-label="Search screens" role="combobox" aria-expanded="true" aria-controls="qj-list" aria-activedescendant={list[at] ? `qj-${at}` : undefined} />
        <ul id="qj-list" role="listbox">
          {list.length === 0 && <li className="none">No screen matches “{q}”.</li>}
          {list.map((d, n) => (
            <li key={`${d.ws}/${d.tab}`} id={`qj-${n}`} role="option" aria-selected={n === at}
              className={n === at ? 'on' : ''} onMouseEnter={() => setI(n)} onClick={() => onPick(d)}>
              <span>{d.label}</span><em>{d.area}</em>
            </li>
          ))}
        </ul>
        <p className="foot">↑↓ to move · Enter to open · Esc to close</p>
      </div>
    </div>
  )
}

/* ── Admin shell: icon rail + workspace tabs ─────────── */

export default function AdminShell({ initialWs = 'home', initialTab = '' }: { initialWs?: string; initialTab?: string }) {
  const { user, isAdmin, isCreative, loading } = useAuth()
  const [ws, setWs]             = useState(initialWs)
  const [tabKey, setTabKey]     = useState(initialTab)
  const [showNotes, setShowNotes] = useState(false)
  const [jump, setJump]         = useState(false)
  const [bookShow, setBookShow] = useState<string | null>(null)
  const [approvals, setApprovals] = useState(0)
  const [tickets, setTickets]     = useState(0)
  const [fanIdeas, setFanIdeas]   = useState(0) // fan suggestions waiting for review, plus chats where the fan spoke last
  const [countsErr, setCountsErr] = useState(false)
  const [creativeSections, setCreativeSections] = useState<Section[]>(DEFAULT_CREATIVE_SECTIONS)

  const canAccess = useCallback((s: Section): boolean => {
    if (isAdmin) return true
    if (ADMIN_ONLY_SECTIONS.has(s)) return false
    return creativeSections.includes(s)
  }, [isAdmin, creativeSections])

  useEffect(() => {
    supabase.from('site_settings').select('value').eq('key', 'role_permissions').single().then(({ data }) => {
      if (!data?.value) return
      try {
        const p = JSON.parse(data.value)
        if (Array.isArray(p.creative_sections)) setCreativeSections(p.creative_sections)
      } catch { /* use defaults */ }
    })
  }, [])

  // Inbox badge: refreshed on screen change, when you return to the tab, and every minute
  useEffect(() => {
    if (!isAdmin && !isCreative) return
    let live = true
    async function count() {
      const [w, t, s] = await Promise.all([
        canAccess('approvals') ? supabase.from('wrestlers').select('id', { count: 'exact', head: true }).eq('status', 'pending') : null,
        canAccess('approvals') ? supabase.from('teams').select('id', { count: 'exact', head: true }).eq('status', 'pending') : null,
        canAccess('support')   ? supabase.from('support_tickets').select('id', { count: 'exact', head: true }).eq('status', 'open') : null,
      ])
      if (!live) return
      let ideas = 0, ideasFailed = false
      if (canAccess('suggestions')) {
        const sug = await supabase.from('story_suggestions').select('id, status, submitted_by').in('status', ['pending', 'acknowledged', 'approved'])
        if (sug.error) ideasFailed = true
        else {
          const rows = sug.data ?? []
          ideas = rows.filter(r => r.status === 'pending').length
          const open = rows.filter(r => r.status === 'acknowledged' || r.status === 'approved')
          if (open.length) {
            const msgs = await supabase.from('suggestion_messages').select('suggestion_id, user_id, created_at').in('suggestion_id', open.map(r => r.id)).order('created_at', { ascending: true })
            if (msgs.error) ideasFailed = true
            else {
              const lastFrom = new Map<string, string>()
              for (const m of msgs.data ?? []) lastFrom.set(m.suggestion_id, m.user_id) // ascending, so the last write wins
              ideas += open.filter(r => lastFrom.get(r.id) === r.submitted_by).length
            }
          }
        }
      }
      if (!live) return
      const failed = [w, t, s].some(r => r?.error) || ideasFailed
      setCountsErr(failed)
      if (!failed) {
        setApprovals((w?.count ?? 0) + (t?.count ?? 0))
        setTickets(s?.count ?? 0)
        setFanIdeas(ideas)
      }
    }
    count()
    const timer = setInterval(count, COUNT_REFRESH_MS)
    const onVis = () => { if (document.visibilityState === 'visible') count() }
    document.addEventListener('visibilitychange', onVis)
    return () => { live = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVis) }
  }, [ws, tabKey, isAdmin, isCreative, canAccess])

  // Back/Forward follow the URL
  useEffect(() => {
    function onPop() {
      const p = new URLSearchParams(window.location.search)
      setWs(p.get('ws') || 'home')
      setTabKey(p.get('tab') || '')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Ctrl/Cmd+K opens quick jump
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setJump(v => !v) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visible = useMemo(() => WORKSPACES
    .map(w => ({ ...w, tabs: w.tabs.filter(t => canAccess(t.id)) }))
    .filter(w => w.tabs.length > 0), [canAccess])

  const dests = useMemo<Dest[]>(() => [
    { ws: 'home', tab: null, label: 'Home', area: 'Overview' },
    ...visible.flatMap(w => w.tabs.map(t => ({ ws: w.id, tab: tabSlug(t.label), label: t.label, area: w.label }))),
  ], [visible])

  if (loading) {
    return <div className="shell-center"><p className="shell-dim" role="status">Loading…</p></div>
  }
  if (!isAdmin && !isCreative) {
    return (
      <div className="shell-center">
        <p style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--accent-red)', textTransform: 'uppercase' }}>Access Denied</p>
        <Link href="/" className="shell-dim"><Icon name="back" size={14} className="ico" /> Back to Site</Link>
      </div>
    )
  }

  const current = visible.find(w => w.id === ws) ?? null
  const activeWs = current ? current.id : 'home'
  const tabIdx = current ? Math.max(current.tabs.findIndex(t => tabSlug(t.label) === tabKey), 0) : 0
  const tab: Tab | null = current ? current.tabs[tabIdx] : null
  const inboxCount = (canAccess('approvals') ? approvals : 0) + (canAccess('support') ? tickets : 0) + (canAccess('suggestions') ? fanIdeas : 0)

  function navigate(nextWs: string, nextTab: string | null) {
    setWs(nextWs)
    setTabKey(nextTab ?? '')
    setBookShow(null)
    const url = nextWs === 'home' ? '/admin' : `/admin?ws=${nextWs}${nextTab ? `&tab=${nextTab}` : ''}`
    if (window.location.pathname + window.location.search !== url) window.history.pushState(null, '', url)
  }
  function openWorkspace(id: string) {
    const w = visible.find(x => x.id === id)
    navigate(id, w ? tabSlug(w.tabs[0].label) : null)
  }
  function go(id: string, sectionId?: string) {
    const w = visible.find(x => x.id === id)
    if (!w) return
    const t = (sectionId && w.tabs.find(x => x.id === sectionId && !x.href && !x.view)) || w.tabs[0]
    navigate(id, tabSlug(t.label))
  }
  // From the Show Planner: open a show in the Show Booker (preselected) or the classic booker
  function openFromPlanner(target: PlannerTarget, showId: string) {
    navigate('shows', target === 'booker' ? 'show-booker' : 'classic-booker')
    setBookShow(showId)
  }
  function pick(d: Dest) { setJump(false); navigate(d.ws, d.tab) }

  const section = tab && !tab.href ? tab.id : null
  const who = user?.nickname || user?.name || ''

  return (
    <>
      <div className="shell">
        <nav className="shell-rail" aria-label="Admin areas">
          <button type="button" className={`shell-ri${activeWs === 'home' ? ' on' : ''}`} aria-current={activeWs === 'home' ? 'page' : undefined} onClick={() => navigate('home', null)}>
            <Icon name="home" />Home
          </button>
          {visible.map(w => (
            <button key={w.id} type="button" className={`shell-ri${activeWs === w.id ? ' on' : ''}`} aria-current={activeWs === w.id ? 'page' : undefined} onClick={() => openWorkspace(w.id)}>
              <Icon name={w.icon} />{w.label}
              {w.id === 'inbox' && inboxCount > 0 && <span className="bd" aria-label={`${inboxCount} waiting`}>{inboxCount}</span>}
            </button>
          ))}
          <Link href="/" className="shell-ri shell-site"><Icon name="back" />Site</Link>
        </nav>

        <div className="shell-col">
          <header className="shell-top">
            <p className="shell-crumb">
              {isAdmin ? 'Admin' : 'Creative team'} / <b>{activeWs === 'home' ? 'Home' : current?.label}</b>{tab && activeWs !== 'home' && <> / {tab.label}</>}
            </p>
            {countsErr && <span className="shell-warn" role="status" title="The inbox counts could not be loaded. They retry every minute.">Counts unavailable</span>}
            <button type="button" className="shell-btn gh shell-jumpbtn" onClick={() => setJump(true)} aria-keyshortcuts="Control+K Meta+K">
              <Icon name="search" />Jump to… <kbd>Ctrl K</kbd>
            </button>
            <button type="button" className="shell-btn gh" aria-pressed={showNotes} onClick={() => setShowNotes(v => !v)}>Story notes</button>
            {who && <span className="shell-me">Signed in as <b>{who}</b></span>}
          </header>

          {current && (
            <nav className="shell-tabs" aria-label={`${current.label} screens`}>
              {current.tabs.map((t, i) => t.href ? (
                <Link key={t.label} href={t.href} className="shell-tab">
                  {t.label}{t.badge && <span className={`shell-tag ${t.badge}`} title={BADGE_HELP[t.badge]}>{t.badge}</span>}
                </Link>
              ) : (
                <button key={t.label} type="button" aria-current={i === tabIdx ? 'page' : undefined} className={`shell-tab${i === tabIdx ? ' on' : ''}`}
                  onClick={() => navigate(current.id, tabSlug(t.label))}>
                  {t.label}{t.badge && <span className={`shell-tag ${t.badge}`} title={BADGE_HELP[t.badge]}>{t.badge}</span>}
                </button>
              ))}
            </nav>
          )}

          <main className="shell-main">
            {activeWs === 'home' && (
              <HomeSection approvals={canAccess('approvals') ? approvals : 0}
                tickets={canAccess('support') ? tickets : 0} fanIdeas={canAccess('suggestions') ? fanIdeas : 0} countsErr={countsErr} onGo={go} canBook={canAccess('booker')} />
            )}
            {section === 'approvals'   && <PendingApprovals onCountChange={setApprovals} />}
            {section === 'support'     && <SupportTickets />}
            {section === 'suggestions' && <StorySuggestions />}
            {section === 'booker' && tab?.view === 'matchsetup' && <MatchSetup embedded initialShowId={bookShow ?? undefined} />}
            {section === 'booker' && tab?.view === 'planner' && <ShowPlanner onOpen={openFromPlanner} />}
            {section === 'booker' && tab?.view === 'booker' && <ShowBookerBeta initialShowId={bookShow ?? undefined} onNewShow={() => navigate('shows', 'show-planner')} />}
            {section === 'booker' && !tab?.view && <ShowBooker />}
            {section === 'results'     && <ResultsEntry />}
            {section === 'announcer'   && <AnnouncerDesk />}
            {section === 'schedule'    && <ScheduleEditor />}
            {section === 'edits'       && <RosterEdits />}
            {section === 'factions'    && <FactionEdits />}
            {section === 'champions'   && <ChampionsSection />}
            {section === 'legends'     && <LegendsSection />}
            {section === 'ownership'   && <OwnershipSection />}
            {section === 'fines'       && <FinesSection />}
            {section === 'images'      && <RosterImages />}
            {section === 'titleimages' && <TitleImages />}
            {section === 'story'       && <StoryDevelopment />}
            {section === 'news'        && <NewsTemplates />}
            {section === 'accounts'    && isAdmin && <AccountManagement />}
            {section === 'settings'    && isAdmin && <SiteSettings />}
            {section === 'permissions' && isAdmin && <RolePermissions />}
          </main>
        </div>
      </div>
      {showNotes && <StoryNotesWindow onClose={() => setShowNotes(false)} />}
      {jump && <QuickJump dests={dests} onPick={pick} onClose={() => setJump(false)} />}
    </>
  )
}
