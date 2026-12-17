import type { Section } from './permissions'

export type IconName = 'inbox' | 'shows' | 'roster' | 'story' | 'admin'

/* `view` picks an inline screen when two tabs share one permission Section (Match Setup is gated by 'booker').
   `href` is for tabs that open their own page. */
export interface Tab { id: Section; label: string; badge?: 'beta' | 'legacy'; href?: string; view?: 'matchsetup' | 'planner' | 'booker' }
export interface Workspace { id: string; label: string; icon: IconName; tabs: Tab[] }

export const BADGE_HELP: Record<'beta' | 'legacy', string> = {
  beta: 'Beta: new and still being tested. It works on real data.',
  legacy: 'Legacy: an older screen kept until its replacement is ready.',
}

/* The rail. Every Section lives in exactly one workspace; Home is built in. */
export const WORKSPACES: Workspace[] = [
  { id: 'inbox', label: 'Inbox', icon: 'inbox', tabs: [
    { id: 'approvals',   label: 'Pending Approvals' },
    { id: 'support',     label: 'Support Tickets' },
    { id: 'suggestions', label: 'Fan Suggestions' },
  ]},
  { id: 'shows', label: 'Shows', icon: 'shows', tabs: [
    { id: 'booker',    label: 'Classic Booker', badge: 'legacy' },
    { id: 'booker',    label: 'Show Planner', badge: 'beta', view: 'planner' },
    { id: 'booker',    label: 'Show Booker', badge: 'beta', view: 'booker' },
    { id: 'booker',    label: 'Match Setup', badge: 'beta', view: 'matchsetup' },
    { id: 'results',   label: 'Results Entry' },
    { id: 'announcer', label: 'Announcer Desk' },
    { id: 'schedule',  label: 'Schedule Editor' },
  ]},
  { id: 'roster', label: 'Roster', icon: 'roster', tabs: [
    { id: 'edits',       label: 'Roster Edits' },
    { id: 'factions',    label: 'Factions' },
    { id: 'champions',   label: 'Champions' },
    { id: 'legends',     label: 'Legends' },
    { id: 'ownership',   label: 'Ownership' },
    { id: 'fines',       label: 'Fines' },
    { id: 'images',      label: 'Roster Images' },
    { id: 'titleimages', label: 'Title Images' },
  ]},
  { id: 'story', label: 'Story', icon: 'story', tabs: [
    { id: 'story', label: 'Story Development' },
    { id: 'news',  label: 'News Templates' },
  ]},
  { id: 'admin', label: 'Admin', icon: 'admin', tabs: [
    { id: 'accounts',    label: 'Accounts' },
    { id: 'settings',    label: 'Site Settings' },
    { id: 'permissions', label: 'Role Permissions' },
  ]},
]

/* URL-safe tab key, e.g. "Match Setup" -> "match-setup" */
export function tabSlug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
