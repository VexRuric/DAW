# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences of equal weight:

- **Community members (public site):** fans who follow the streamed shows and check results, rosters and championships. They can also create their own wrestler to join the federation, or make suggestions to the system for characters and storylines.
- **Staff (admin):** the owner, admins, bookers and the creative team, who set up shows, book matches, enter results and shape storylines with community input. Roles in the repo: owner, admin, booker, mod, fan; the live admin gates on `admin` and `creative`.

No specific device split or accessibility requirement has been stated; usage is mixed.

## Product Purpose

DAW Warehouse LIVE is a streamed event series. Every wrestler is played by the AI system, so no one controls a wrestler during a show. The Show Booker sets up the matches and builds storylines with help from the community. The site is the federation's home and record: results, roster, championships, schedule and match archive. It replaces a 177-tab Google Sheet and the Google Form that fed it.

## Positioning

A wrestling federation where the community creates the characters and shapes the stories, but the AI system, not a player, performs every wrestler.

## Operating Context

- Weekly shows plus PPV events, streamed live (a `stream_url` is stored per show); special events also exist.
- Staff book a card per show, commit it (which locks it), then enter results afterward.
- Community submissions (new wrestlers, character edits, story suggestions, support tickets) go to staff for approval before they change anything.
- Fan login uses external auth providers; the admin is secured by that login and must stay gated.
- Data lives in Supabase (Postgres, Auth, Storage); the site is Next.js on Vercel.

## Capabilities and Constraints

- Public: roster, wrestler and team pages, title histories, match archive, schedule, shows.
- Admin (redesigned shell): Home, Inbox, Shows, Roster, Story, Admin workspaces; Show Booker, and the Beta Match Setup (fighter-select style booking).
- Matches range from Singles and Tag Team (up to 4v4) to Battle Royals and Royal Rumbles of 20 to 40 entrants, so any screen showing a match must cope with very large casts.
- Planned, not built yet: Show Planner (calendar, repeating shows) and a new Show Booker.
- Undecided: whether the new Booker replaces the old Show Booker or sits beside it; whether Match Setup folds into it.

## Brand Commitments

- Name: DAW Warehouse LIVE ("DAW" in short form).
- An existing logo and a locked brand palette and display type are recorded in `../architecture.md` and `../logo.png`. Preserve them; they are not restated here.

## Evidence on Hand

- Live data in Supabase: shows, matches, wrestlers, titles, champions and more.
- Wrestler portraits (`render_url`) exist for most but not all wrestlers; screens must handle a missing portrait.
- No testimonials, press or benchmarks are on hand; do not fabricate any.

## Product Principles

- **The community shapes it, the system performs it.** Interfaces for suggestions and creation should make contribution easy and keep staff in control of what goes live.
- **Staff speed over decoration in the admin.** Booking a show is a repeated weekly job; shortcuts, clear status and safe defaults matter more than flourish.
- **Show the show.** Matches, wrestlers and titles are the content; surfaces should feel like wrestling, not generic admin software.
- **Scale from 2 people to 40.** Every match view must stay readable at any entrant count.
- **Nothing publishes by accident.** Locks, commits and approvals are part of the product; the UI should make state and consequences obvious.
