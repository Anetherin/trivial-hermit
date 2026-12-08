# Tavern-lite (trivial-hermit)

A lightweight roleplay chat for Perchance: Gemini (your own API key) writes the story, Perchance's free
text-to-image plugin draws it. The code lives here and is served by GitHub Pages; Perchance only holds a tiny shim.

## Perchance setup
1. GitHub repo **Settings → Pages**: deploy from branch `main`, folder `/ (root)`.
2. Perchance **lists panel**: paste `perchance/lists.txt`.
3. Perchance **HTML panel**: paste `perchance/panel.html` (replaces the old big file). Your saved chats carry over (same storage keys).

No Pages? `node tools/build.mjs` makes `dist/tavern-lite.html`, which you can paste into the HTML panel instead.

## Files
| Path | What |
|---|---|
| `loader.js` | loads CSS, markup, data (`DATA_FILES` + `DATA_DIRS`) and scripts in order |
| `markup.html`, `css/style.css` | page layout and styles |
| `data/prompts.json` | default narration style, scene-prompt rules and system prompt (edit freely) |
| `data/scenarios/` | starter scenario presets, lorebooks, starter NPCs, and native Lantern overrides (`index.json` + per-pack JSON) |
| `js/core.js` | helpers, defaults, save/load, migrations (`v: 6`) |
| `js/gemini.js` | Gemini calls (`helper()` = the cheaper helper model, falls back to the main one) |
| `js/memory.js` | memory vault: filed notes and keyword recall |
| `js/sim.js` | opt-in Calendar & Life/Mystery Sim (schedules, nightly `helper()` drama, social web, clue board, AI world builder) |
| `js/prompt.js` | character lookup, lorebook matching, colors, system prompt, tag rules |
| `js/tags.js` | reading `<npc>`/`<scene>`/`<sim>` tags out of replies |
| `js/images.js` | image prompts and the text-to-image plugin |
| `js/chat.js` | replies, swipes, memory compaction, character generator |
| `js/render.js` | drawing the chat, lorebook entries, and dossiers |
| `js/lantern.js` | import characters from Hollowmere Nights (split folders + native scenario overrides) |
| `js/scenarios.js` | scenario picker, preset application, and pack import helpers |
| `js/main.js` | buttons and startup |

## Scenarios, Lorebook & Importing Hollowmere Nights guests
Setup → **Scenarios** comes seeded with starter worlds (**Wuthering Waves**, **Pokémon — Tension Trainers**, **Fate**, **Persona**, **The Legend of Zelda**, **Fire Emblem**, **Xenoblade**, **Tales of**, **Naruto After (Exam AU)**, **Solstice Isle — 14-Day Resort Mystery**, and **Aldercrest — 30-Day Arcane Academy**). Applying a scenario sets the premise, opening message, user persona, keyword-triggered **Lorebook** (`{{lore}}`), and starter NPCs, plus a one-click button to import the matching cast from Hollowmere Nights using native-world lore overrides.

## Calendar & Life/Mystery Sim (opt-in)
Setup → **Calendar & Life Sim** turns on the Day/Period/Location HUD bar (`Morning`, `Afternoon`, `Evening`, `Night`) and the **World** drawer (`Map`, `Social`, `Board`), or lets you generate an entire small-cast world, locations, schedules, social web, and mystery on the fly via **✨ Generate World & Cast**. Advancing through daytime blocks moves characters deterministically by schedule with zero API calls, while ending the night triggers one cheap `helper()` off-screen drama & rumor tick. Classic freeform Tavern-lite stays completely unchanged when disabled.

## Memory and the helper model
- **Helper model** (Setup → Gemini API, default `gemini-flash-lite-latest`): writes summaries, memory notes and
  ✨ image prompt rewrites, so the main model's free quota goes to the story. Blank = everything on the main model; if the helper fails,
  the main model takes over.
- **Memory vault** (Setup → Memory): each compaction rewrites the running summary *and* files a detailed note of the
  messages it folded away. Every reply, notes sharing uncommon words (names, places, items) with the last few messages
  go back into the prompt as `{{recall}}`. Keyword scoring only: no embeddings, no extra calls. Notes are editable.

## Importing Hollowmere Nights guests
Setup → Characters → *Import from Hollowmere Nights* → **Load**. It reads the guest packs (`data/guests/`) from
`https://penchant-lantern.pages.dev/` (or pack / character files you pick), lists the
ladies by pack, and turns the ones you tick into dossiers: appearance from her design, body and signature outfit,
personality from personality/traits/unique trait, history from backstory and bonds. Importing her again refreshes
the dossier (a locked one gets a suggested update instead).

## Tests
`node tools/smoke.mjs` (Playwright, Gemini and the game's data mocked).
