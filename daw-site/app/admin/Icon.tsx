// One authored icon set for the admin: 24px grid, 1.75 stroke, takes the text color.
const PATHS = {
  home:    <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />,
  inbox:   <path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5" />,
  shows:   <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  roster:  <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.5 0 4 2 4 5" /></>,
  story:   <path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" />,
  admin:   <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4" />,
  back:    <path d="M19 12H5M11 6l-6 6 6 6" />,
  forward: <path d="M5 12h14M13 6l6 6-6 6" />,
  prev:    <path d="M15 6l-6 6 6 6" />,
  next:    <path d="M9 6l6 6-6 6" />,
  close:   <path d="M6 6l12 12M18 6L6 18" />,
  search:  <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
}
export type IconKey = keyof typeof PATHS

/** `className="g"` is the rail's block icon; `ico` sits inline next to text. */
export function Icon({ name, size = 22, className = 'g' }: { name: IconKey; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
