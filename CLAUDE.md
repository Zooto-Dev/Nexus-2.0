# Nexus 2.0 — standing rules

## Tables (every list / report screen)
- One row per item/line. A PO with 10 items = 10 rows; BOM with 8 items = 8 rows.
- Every field in its own column. Never stack two values in one cell (no `<br>`, no `·` joins,
  no muted sub-text under a value, no "A · B" combined columns, no rowspan-merged data cells).
- Document-level values (PO No, Date, Vendor, Brand…) repeat on every row of that document.
- First row of each document gets `class="bomfirst"` (separator line; pagination keeps the document together).
- Action buttons (Print / Edit / Cancel) only on the first row of a document.
- Nothing wraps (`.tbl-wrap` tables are nowrap); dates always include the year.

## Screens
- No page titles, subtitles, hint/explanatory text, legends or generic card headers on screens —
  explanations belong in the documentation and flowcharts.
- Dropdowns instead of free text wherever a master list exists.
- Print format = screen format.

## Security
- Never expose the Supabase service_role key or any provider API key in the browser, repo or chat.
- New Supabase views: `security_invoker = true`, select granted to `authenticated` only.

## Tasks (doer / TAT)
- Every task's doer, TAT and conditions are set in ONE place: Task Tracker › Task Setup (tasksetup.js).
- A new auto task must use `autoTask(title, autoDoer('<kind>', fallback), days, { kind: '<kind>', … })`
  and add the kind to `TASK_DEFS` in tasksetup.js. New Nexus activities go in `PA_DEFS`; FMS steps show up on their own.

## New screens / features
- A new screen appears in Users & Access › Access by itself: menu items come from `NAV` (core.js), and any other `VIEWS.<x>` with a `mod` is listed under "Other screens" (give it a name in `AUX_LABEL`). Approval rights without a screen go in `RIGHT_SCREENS`.
- Every new screen or changed flow gets its section in `ai-kb.md` (the Ask Nexus help guide: menu path, who, how to, values & status, effects, problems & fixes, keywords). Run `node tools/kb-check.js` before pushing; it must pass.
