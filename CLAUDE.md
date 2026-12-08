# Notes for Claude

- Plain JS split into classic scripts sharing globals (no modules, no bundler). Order is `FILES` in `loader.js`;
  `tools/build.mjs` reads the same list and wraps everything in one IIFE for `dist/tavern-lite.html`. Add new files there.
- Element lookup is `byId()` (not `$`). `state` is a global lexical binding.
- Default texts live in `data/prompts.json` (arrays of lines) → `window.TH_DATA.prompts`. Split folders live in `DATA_DIRS` (e.g. `data/scenarios/index.json` + `<id>.json` → `window.TH_DATA.scenarios`). New data file → add to `DATA_FILES` (or `DATA_DIRS`).
- Perchance's HTML-panel pre-scanner breaks on `//` in JS or inlined data: use `/* */` comments, write URLs in JS as `'https:' + '/' + '/...'`, and keep `//` out of `data/*.json` and `data/scenarios/*.json`.
- The image plugin arrives as `window.TH_PLUGINS.t2i` (set by `perchance/panel.html`).
- Storage keys `tl_state` / `tl_key` must not change (existing saves). Save version is `v: 6`; save shape changes go in `migrate()` (`js/core.js`).
- `js/sim.js` adds an opt-in Calendar & AI-Driven Life/Mystery Sim (`state.sim.enabled`, off by default for classic chat): 4 daily periods (`Morning`/`Afternoon`/`Evening`/`Night`), deterministic schedules, once-per-night `helper()` off-screen cast simulation (`runNightSim`), `{{sim}}` prompt block, `<sim>` reply tag with swipe rollback/replay (`prevSim`), time-of-day/location-attire scene hints, and a 1-click AI world/cast builder (`generateSimWorld`). Starter presets: `solstice-isle` and `aether-academy`.
- `js/lantern.js` imports from penchant-lantern (Cloudflare Pages, `penchant-lantern.pages.dev`): split sets `data/guests/` (+ optional `data/characters/`) read via `index.json` and deep-merged like the game's loader (`fetchSet`, falls back to old single files), plus `races.json`, `body.json` for wording. Native scenario overrides (`npcOverrides`, `lanternExclude`, `lanternPin`, `stripBonds`, per-NPC `bonds` / `appearanceReplace` in `data/scenarios/*.json`) rewrite bios, races, bonds, and status for the home setting when importing via a scenario.
  Imported dossiers carry `source: 'lantern:<key>'`.
- Lorebook entries live in `state.lore` (`{title, keys, pinned, enabled, content}`) and fill `{{lore}}` in `systemTemplate` when pinned or matched by whole-word/phrase keywords in the last 8 messages.
- Background jobs (compaction, vault notes, the ✨ image prompt rewrite) call `helper()` (js/gemini.js,
  `state.helperModel`), not `gemini()`; the story and its `<scene>` tag stay on the main model. `systemPrompt(msgs)`
  adds `{{recall}}` (js/memory.js `recallBlock`, appended to `{{summary}}` when a saved template lacks it) only when
  vault notes match. Compaction returns `<note>` (→ `state.vault`) + `<summary>`.
- Content the user wants explicit goes in their own prompt templates or scenario data, not in code.
- After changes: `node tools/build.mjs && node tools/smoke.mjs`.
