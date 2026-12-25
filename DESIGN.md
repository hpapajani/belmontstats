# Design rules for the admin panel

Source of truth for how `/admin` looks and behaves. Comes from `design_plans/ADMIN_PANEL_OVERHAUL_PLAN.md` section 7. The admin is an **operate** surface (an app, not a marketing page): calm, dense, readable, plain words, almost no decoration.

## Page template
Header (title, ONE main action, filters) then one full-width surface. Sections are separated by a heading and a 1px divider. No boxes inside boxes. Cards only for: the crew-code panel, confirmation pop-ups, Undo toasts, banners. Shadows only on pop-ups and menus. Built in `components/admin/page-template.tsx` (`AdminPage`, `AdminSection`).

## Tokens (defined in `app/globals.css`)
Use only: `bg`, `panel`, `raise`, `line`, `fg`, `muted`, `link`, `team`, `win`, `loss`, `danger`, `warning` (and `warning-bg`, `danger-fg`). No raw Tailwind palette colors (`gray-100`, `amber-50`, `red-700`...).
- `team` (maroon): the ONE main action per screen.
- `danger`: destructive buttons only.
- `warning`: banners and nudges.

Radii: panel 18, control 16, tile 12, chip 8 (`rounded-panel`, `rounded-ctl`, `rounded-tile`, `rounded-chip`).

## Type scale (Hanken Grotesk, sentence case)
| Class | Size / line | Use |
|---|---|---|
| `.t-page-title` | 24/28 semibold | one per page |
| `.t-section` | 17/24 semibold | section headings |
| `.t-body` | 15/22 | body text |
| `.t-label` | 13/18 medium, muted | labels |
| `.t-number` | 32/36 tabular | big counts |
| `.t-code` | 40/44 tabular | crew codes |
| `.t-button` | 15 semibold | buttons |
| `.t-th` | 12 uppercase | table column headers (the only capitals) |

## Status
Never color alone: always a word or number. Status words come from `lib/game/labels.ts` (Needs stats, Stats in, Score only, No results yet, Imported). Never show raw values like `field_hockey` or `awaiting_stats`.

## Destructive actions
- Reversible (remove an athlete, ignore a name): happens at once, 6-second **Undo** toast (`components/admin/undo-toast.ts`).
- Permanent (delete game, replace or turn off an issued code, merge into a profile): `ConfirmDialog` that names the exact item and states the consequence.

## Feedback
Field mistakes inline. Finished actions as toasts (with Undo if reversible). Ongoing problems as banners (`Banner`). A row that disappears says why. After a batch, show what worked and what failed; failed items stay visible. Every empty state gives a reason and a next action (`EmptyState`).

## Accessibility floor (every page)
1. Everything works by keyboard, with a visible focus ring (from tokens).
2. Pop-ups are native `<dialog>`s that return focus to the opener.
3. Toasts and Undo are announced (Sonner live region).
4. Status is never color alone.
5. Text at least 4.5:1, UI parts at least 3:1, light and dark.
6. Landmarks (header, nav, main), one `h1` per page.
7. Tables have real column headers.
8. Keyboard shortcuts only act when their list has focus.

## Phone floor
Laptop-first. Still: tap targets at least 44px, rows wrap, edit boxes stack, no sideways scrolling at 375px.

## Public content editors (team heroes, homepage carousel, About page)
Plan: `design_plans/SITE_CONTENT_EDITORS_PLAN.md`.
- **Pencil pattern:** an admin-only pencil in the top-right corner of a public page (`components/edit-pencil-link.tsx`) opens that page's admin editor. Visitors never see it, and public pages show no edit state or inheritance label, even to an admin.
- **Crop shapes:** team heroes and carousel slides use desktop 16:5 (1600x500) and phone 3:2 (1000x667). Athlete banners use 16:5 and 2:1. One shared cropper: `components/admin/banner-cropper.tsx`.
- **Save:** you stay in the editor. The toast says "Saved. View on site" (`components/admin/saved-toast.ts`). The one main action per screen is maroon.
- **Team hero:** one per season; a season without one borrows the nearest other season's. The status line ("Not set. Showing the 2025 background") appears only inside the editor.
- **Carousel:** Move up / Move down buttons (no drag and drop). Remove is at once with a 6-second Undo; the photo file is erased after the Undo window. Description (alt text) is optional; empty means decorative. With zero slides the homepage hero is a plain navy-to-maroon banner.
- **About page markdown** (`lib/markdown/about-model.ts`): every table cell is one card, header row included (a 3-column header-only table is 3 cards in 1 row). `**Bold**` at the start of a cell is the card title. A short or empty cell never makes a blank card; the filled cards share the row equally. Text outside tables is one panel per run of text; a line with only `---` starts a new panel. Raw HTML is never run and images are not allowed. The About editor is desktop only. The community disclaimer is fixed in code below the editable content.

## Glossary
Match names (was Backfill Review) · Update schedules (was Schedule Scan) · Turn off code · Replace code · Needs stats · Score only · No results yet · Imported · Stats in · Add game.
