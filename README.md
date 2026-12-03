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
| `loader.js` | loads CSS, markup, data and scripts in order |
| `markup.html`, `css/style.css` | page layout and styles |
| `data/prompts.json` | default narration style, scene-prompt rules and system prompt (edit freely) |
| `js/core.js` | helpers, defaults, save/load, migrations |
| `js/gemini.js` | Gemini calls (`helper()` = the cheaper helper model, falls back to the main one) |
| `js/memory.js` | memory vault: filed notes and keyword recall |
| `js/prompt.js` | character lookup, colors, system prompt, tag rules |
| `js/tags.js` | reading `<npc>`/`<scene>` tags out of replies |
| `js/images.js` | image prompts and the text-to-image plugin |
| `js/chat.js` | replies, swipes, memory compaction, character generator |
| `js/render.js` | drawing the chat and dossiers |
| `js/lantern.js` | import characters from Hollowmere Nights |
| `js/main.js` | buttons and startup |

## Memory and the helper model
- **Helper model** (Setup → Gemini API, default `gemini-flash-lite-latest`): writes summaries, memory notes and image
  prompts, so the main model's free quota goes to the story. Blank = everything on the main model; if the helper fails,
  the main model takes over.
- **Memory vault** (Setup → Memory): each compaction rewrites the running summary *and* files a detailed note of the
  messages it folded away. Every reply, notes sharing uncommon words (names, places, items) with the last few messages
  go back into the prompt as `{{recall}}`. Keyword scoring only: no embeddings, no extra calls. Notes are editable.
- **Image prompts per turn**: written by the helper after the reply (default) or by the narrator inside it, every Nth
  reply. The narrator's prompt only carries the scene rules on turns where it writes the picture.

## Importing Hollowmere Nights guests
Setup → Characters → *Import from Hollowmere Nights* → **Load**. It reads the guest packs (`data/guests/`) from
`https://penchant-lantern.pages.dev/` (or pack / character files you pick), lists the
ladies by pack, and turns the ones you tick into dossiers: appearance from her design, body and signature outfit,
personality from personality/traits/unique trait, history from backstory and bonds. Importing her again refreshes
the dossier (a locked one gets a suggested update instead).

## Tests
`node tools/smoke.mjs` (Playwright, Gemini and the game's data mocked).
