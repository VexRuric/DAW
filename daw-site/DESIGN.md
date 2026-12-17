---
name: DAW Warehouse LIVE
description: A dark, hard-edged fight-card system: condensed headlines, scoreboard labels, purple identity and gold for the title.
colors:
  ink-black: "#000000"
  ink: "#0a0a0c"
  ink-deep: "#141418"
  panel: "#16161b"
  panel-raised: "#1f1f25"
  panel-high: "#27272e"
  edge: "#2a2a33"
  edge-hot: "#3d3d48"
  paper: "#f5f5f7"
  paper-strong: "#ffffff"
  paper-muted: "#b8b8c2"
  paper-dim: "#8e8e99"
  daw-purple: "#8000da"
  daw-purple-hot: "#a84dff"
  daw-purple-deep: "#4a0080"
  belt-gold: "#ffc933"
  live-red: "#ff3355"
typography:
  display:
    fontFamily: "Anton, Bebas Neue, sans-serif"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.01em"
  body:
    fontFamily: "Archivo, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "JetBrains Mono, monospace"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.08em"
rounded:
  none: "0"
  pill: "99px"
components:
  button-primary:
    backgroundColor: "{colors.daw-purple}"
    textColor: "{colors.paper-strong}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0.75rem 1.5rem"
  button-primary-hover:
    backgroundColor: "{colors.daw-purple-hot}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.paper-muted}"
    rounded: "{rounded.none}"
    padding: "0.75rem 1.5rem"
  button-red:
    backgroundColor: "{colors.live-red}"
    textColor: "{colors.paper-strong}"
    rounded: "{rounded.none}"
    padding: "0.75rem 1.5rem"
  pill-purple:
    backgroundColor: "{colors.daw-purple}"
    textColor: "{colors.paper-strong}"
    rounded: "{rounded.none}"
    padding: "0.3rem 0.7rem"
  pill-gold:
    backgroundColor: "{colors.belt-gold}"
    textColor: "{colors.ink-black}"
    rounded: "{rounded.none}"
    padding: "0.3rem 0.7rem"
  card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.paper}"
    rounded: "{rounded.none}"
  modal:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.none}"
    width: "720px"
---

# Design System: DAW Warehouse LIVE

## Overview

**Creative North Star: "The Fight Card"**

Everything is laid out like a card on a poster and read like a broadcast graphic: a condensed headline, a mono scoreboard line under it, hard rectangles, and one loud color per job. The look comes from the incumbent site and the written brand in `architecture.md`; it is a dark stage where the wrestlers and titles are the brightest things.

The system is flat and square. Structure comes from 1px edges and tonal panels, not from shadows or rounding. Light is reserved: purple glow marks selection, gold marks a championship, red marks danger or a live signal. When everything glows, nothing is a main event.

It rejects soft SaaS styling (rounded cards, pastel gradients, drop-shadowed panels) and decorative glow. The admin uses the same palette and corners, but trades the poster voice for density: mixed-case labels at 0.72rem and up, because bookers read it daily and need to scan it.

**Key Characteristics:**
- Near-black stage (`#0a0a0c`) with purple-tinted accents and no light mode.
- Square corners everywhere; the one exception is a 99px pill for dots.
- Condensed uppercase display type over mono uppercase labels.
- One accent per job: purple for identity and actions, gold for titles, red for danger or live.
- Cursor is a custom brand-purple arrow.

## Colors

A near-black stage with a purple identity, a gold belt, and a red alarm.

### Primary
- **DAW Purple** (#8000da): brand fill. Primary buttons, purple pills, the fill behind selected rail items (at 18% opacity).
- **DAW Purple Hot** (#a84dff): hover and highlight, links, active borders, the cursor and glow color.
- **DAW Purple Deep** (#4a0080): quiet borders and backgrounds that still read as brand.

### Secondary
- **Belt Gold** (#ffc933): championships and the single highlight on a screen: champion borders, title pills, the active tab underline, the main call-to-action in the admin.

### Tertiary
- **Live Red** (#ff3355): danger, errors, destructive actions, the unread badge.

### Neutral
- **Ink Black / Ink / Ink Deep** (#000000, #0a0a0c, #141418): page background scale, top to bottom.
- **Panel / Panel Raised / Panel High** (#16161b, #1f1f25, #27272e): cards and inputs, raised in that order.
- **Edge / Edge Hot** (#2a2a33, #3d3d48): 1px borders; Edge Hot for modals and hover structure.
- **Paper, Paper Strong, Paper Muted, Paper Dim** (#f5f5f7, #ffffff, #b8b8c2, #8e8e99): body, headings, secondary and tertiary text.

### Named Rules
**The Gold Is The Belt Rule.** Gold means a title, a champion or the one thing to do next. Never use it for decoration.
**The One Loud Color Rule.** A screen has at most one filled accent doing the shouting; the rest stay panel and edge.
**The Dark Only Rule.** There is no light theme; surfaces never go lighter than Panel High, except white pills used as inverted labels.

## Typography

**Display Font:** Anton (Bebas Neue as fallback), condensed and uppercase.
**Body Font:** Archivo, variable weight.
**Label Font:** JetBrains Mono, 400 and 700.

**Character:** Poster headline on top, scoreboard read-out underneath, plain readable body between. Display and labels are always uppercase on the public site.

### Hierarchy
- **Display** (Anton 400, clamp-scaled per page, line-height 1, tracking 0.01em): page titles and hero names; uppercase.
- **Body** (Archivo, 1rem, line-height 1.55): paragraphs and descriptions; keep to about 65ch.
- **Label** (JetBrains Mono 700, 0.75rem, tracking 0.08em, uppercase): metadata, pills, buttons, table heads.
- **Admin label** (JetBrains Mono 700, 0.72–0.78rem, tracking 0.04–0.06em, mixed case): the admin shell's rail, tabs and panel titles. Smaller or wider-tracked than this fails readability.

### Named Rules
**The Scoreboard Label Rule.** Anything that is data about the thing (date, record, type, status) is mono, small and uppercase on the public site; names and titles are display.

## Layout

Full-width sections separated by a 1px top border, with fluid padding (`clamp(1.75rem, 5vw, 4rem)` vertical, `clamp(1.25rem, 4vw, 3rem)` horizontal; a tighter `section-sm` also exists). The admin shell is a 96px icon rail plus a content column, with a top bar, a tab strip and `clamp(1rem, 3vw, 2rem)` page padding. Breakpoints observed: 1024px, 768px and, for the admin shell, 900px, where the rail turns into a horizontal strip. Rhythm is tight inside groups and generous between sections; grids are content-driven, not fixed-column.

## Elevation & Depth

Flat by default. Depth is tonal (Ink → Panel → Panel Raised) plus 1px edges. Shadows exist only on overlays and as earned emphasis.

**Shadow Vocabulary:**
- **Overlay lift** (`0 18px 48px rgba(0,0,0,0.55)`): popovers and the quick-jump box.
- **Purple glow** (`0 0 12px var(--purple-glow)`): hover or selected state on a card or tile.
- **Gold glow** (`0 0 12px rgba(255,201,51,0.4)`): champion emphasis.
- **Offset block** (`3px 3px 0 #fff`): the primary button's hover only.

### Named Rules
**The Glow Is Earned Rule.** A glow marks selection, hover on an interactive tile, or a champion. It is never ambient decoration.

## Shapes

Square. Corners are `0`; borders are 1px (`Edge`), 2px for championship gold. The only round shape is a 99px pill used for status dots. Photos and render portraits are rectangles; missing portraits fall back to initials in a square tile.

## Components

### Buttons
Hard-edged, mono uppercase.
- **Primary:** DAW Purple fill, white text, `0.75rem 1.5rem`, 0.8rem mono 700. Hover: Purple Hot fill, lifts `translate(-2px,-2px)` with a `3px 3px 0 #fff` offset block.
- **Ghost:** transparent, 1px Edge border, Paper Muted text; hover turns the border purple and the text strong.
- **Red:** Live Red fill, white text; hover lifts 1px. Use only for destructive or alarm actions.
- Admin variant (`shell-btn`): same colors at 0.74rem, mixed case, with a gold fill for the one main action.

### Pills and tags
Mono 0.7rem uppercase, `0.3rem 0.7rem`, square. Purple, red, gold (black text) and white (black text) fills, plus a ghost with a purple border. Admin tags (Beta, Legacy) are 0.62rem outlined, with a tooltip explaining them.

### Cards
Panel fill, 1px Edge border, no radius, `overflow: hidden`. Hover turns the border Purple Hot; the lifting variant also rises 4px.

### Modals
Ink fill, 1px Edge Hot border, max 720px, centered over an 82% black overlay with a 6px blur; fades in over 0.2s and slides up over 0.25s.

### Navigation
The public nav uses muted text links with a 2px transparent bottom border that turns purple on active. The admin shell uses a 96px icon rail (22px stroke icons, 1.75 weight, labels at 0.72rem), a 3px purple left bar on the active item, and a tab strip whose active tab has a 2px gold underline. Every control has a 2px gold `:focus-visible` outline.

### Signature Component: Fighter Select (Match Setup)
Two team-colored halves with a VS badge, large portrait slots with name plates, and a roster band underneath. Colors per side: red, cyan, purple, gold, green, orange. Past 8 entrants it becomes a compact `[image] name` list. Missing portraits use an initials tile.

## Do's and Don'ts

### Do:
- **Do** use `0` radius on every box, button, pill and card.
- **Do** use gold only for championships and the one primary action on a screen.
- **Do** put data labels in JetBrains Mono, uppercase on the public site; keep admin labels at 0.72rem or larger.
- **Do** use 1px `Edge` borders for structure and tonal panels for depth.
- **Do** give every interactive element a visible `:focus-visible` outline (2px gold on the admin shell).
- **Do** handle missing wrestler images with an initials tile, not an empty box.

### Don't:
- **Don't** add rounded corners, soft shadows or gradient fills to panels or buttons.
- **Don't** use glows as ambient decoration; reserve them for selection, hover and champions.
- **Don't** use more than one filled accent color on a screen.
- **Don't** introduce a light theme or pastel surfaces.
- **Don't** set text below 0.7rem or track uppercase labels wider than 0.08em.
- **Don't** use emoji or text symbols as icons; use the authored SVG set (24px grid, 1.75 stroke).
