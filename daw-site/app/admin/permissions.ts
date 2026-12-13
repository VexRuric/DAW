export type Section = 'approvals' | 'booker' | 'results' | 'schedule' | 'champions' | 'ownership' | 'images' | 'titleimages' | 'edits' | 'factions' | 'story' | 'suggestions' | 'accounts' | 'settings' | 'legends' | 'support' | 'permissions' | 'news' | 'fines' | 'announcer'
export const DEFAULT_CREATIVE_SECTIONS: Section[] = ['approvals', 'support', 'schedule', 'booker', 'results', 'announcer', 'story', 'suggestions']

export const PERMISSION_SECTIONS: { id: Section; label: string; group: string }[] = [
  { id: 'approvals',   label: 'Pending Approvals', group: 'General' },
  { id: 'support',     label: 'Support Tickets',   group: 'General' },
  { id: 'schedule',    label: 'Schedule Editor',    group: 'Show Management' },
  { id: 'booker',      label: 'Show Booker',        group: 'Show Management' },
  { id: 'results',     label: 'Results Entry',      group: 'Show Management' },
  { id: 'announcer',   label: 'Announcer Desk',     group: 'Show Management' },
  { id: 'edits',       label: 'Roster Edits',       group: 'Roster & Factions' },
  { id: 'factions',    label: 'Faction Edits',      group: 'Roster & Factions' },
  { id: 'champions',   label: 'Champions',          group: 'Roster & Factions' },
  { id: 'legends',     label: 'Legends',            group: 'Roster & Factions' },
  { id: 'ownership',   label: 'Assign Ownership',   group: 'Roster & Factions' },
  { id: 'fines',       label: 'Fines',              group: 'Roster & Factions' },
  { id: 'images',      label: 'Roster Images',      group: 'Images' },
  { id: 'titleimages', label: 'Title Images',       group: 'Images' },
  { id: 'story',       label: 'Story Development',  group: 'Creative' },
  { id: 'suggestions', label: 'Fan Suggestions',    group: 'Creative' },
  { id: 'news',        label: 'News Templates',     group: 'Creative' },
]
