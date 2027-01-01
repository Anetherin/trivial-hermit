/* Headless smoke test for Tavern-lite. Usage: node tools/smoke.mjs  (needs global Playwright + Chromium) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANTERN = [process.env.LANTERN, process.env.LANTERN_DATA, path.join(root, '..', 'penchant-lantern', 'data'), '/home/claude/anetherin/penchant-lantern/data'].find(p => p && fs.existsSync(p));
if (!LANTERN) throw new Error('Cannot find penchant-lantern/data');
const require = createRequire(import.meta.url);
let pw;
for (const m of ['playwright', process.env.PLAYWRIGHT_PATH, '/opt/npm-tools/node_modules/playwright', '/opt/node-tools/node_modules/playwright', path.resolve(process.execPath, '../../lib/node_modules/playwright')]) {
  if (!m) continue;
  try { pw = require(m); break; } catch {}
}
if (!pw) throw new Error('Cannot find module playwright');
const { chromium } = pw;

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -- ' + detail : ''}`); };
const guard = async (name, fn) => { try { await fn(); } catch (e) { check(name, false, 'exception: ' + String(e.message).split('\n')[0]); } };

const REPLY = 'The tavern hums.\n<say who="Mara">"Hello."</say>\n<npc name="Mara" color="#88ccff">appearance: tall\npersonality: wry</npc>\n<scene>Mara at the bar</scene>';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/__dist.html') {
    const frag = fs.readFileSync(path.join(root, 'dist/tavern-lite.html'), 'utf8');
    res.setHeader('content-type', 'text/html');
    return res.end(`<!DOCTYPE html><html><head><meta charset=utf-8></head><body>${frag}</body></html>`);
  }
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('nf'); }
  res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream');
  res.end(fs.readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext();
await ctx.addInitScript(() => { try { if (!localStorage.getItem('tl_key')) localStorage.setItem('tl_key', 'fake'); } catch (e) {} });
const CALLS = []; /* every Gemini request: { model, system } */
let SIM_CHAT_COUNT = 0;
await ctx.route('https://generativelanguage.googleapis.com/**', r => {
  const model = (r.request().url().match(/models\/([^:?]+)/) || [])[1] || '';
  const postRaw = r.request().postData() || '{}';
  let system = '';
  try { system = JSON.parse(postRaw).systemInstruction.parts[0].text; } catch (e) {}
  CALLS.push({ model, system });
  let text = system.includes('<scene>') ? REPLY : REPLY.replace(/<scene>[\s\S]*?<\/scene>/, ''); /* like the model: a scene tag only when asked */
  if (system.includes('<note>')) {
    text = '<note>Corvin the smuggler offered passage to Eldmoor for the silver key.</note>\n<summary>MOCK SUMMARY</summary>';
  } else if (system.startsWith('Turn the latest moment')) {
    text = 'Mara at the bar, lantern light';
  } else if (system.startsWith('You simulate off-screen cast activity')) {
    text = JSON.stringify({
      beats: [{ text: 'Tamsin and Nadia traded hushed warnings near the dive pier.', involved: ['Tamsin Vance', 'Nadia Thorne'] }],
      bonds: [{ a: 'Tamsin Vance', b: 'Nadia Thorne', kind: 'alliance', delta: 8, note: 'Shared lighthouse findings' }],
      rels: [{ name: 'Seraphina Vale', mood: 'anxious', affinityDelta: 2, trustDelta: 0, tensionDelta: 6 }],
      overrides: [{ name: 'Tamsin Vance', period: 'Morning', loc: 'courtyard' }],
      clue: { title: 'Wax Candle Stub', status: 'lead', suspect: 'Ione Sterling', detail: 'Found near the study latch' },
      goalProgress: 'Overnight sightings point toward the cliff path.'
    });
  } else if (system.startsWith('You design a complete Calendar')) {
    const keepMode = /existing characters/i.test(postRaw);
    text = JSON.stringify({
      title: keepMode ? 'Mock Keep World' : 'Mock Frost Lodge',
      narratorName: keepMode ? 'Mock Keep World' : 'Frost Lodge',
      userName: 'You',
      userDesc: 'Visiting investigator.',
      userLook: 'coat and scarf',
      style: 'Second person present tense.',
      imageStyle: 'anime illustration',
      scenario: 'Snowbound alpine lodge.',
      greeting: 'Snow falls softly across the lodge lobby. <say who="' + (keepMode ? 'Elena Frost' : 'Elena Frost') + '">"Welcome inside."</say>',
      goalTitle: 'Find the missing cipher',
      goalProgress: 'Day 1 arrival.',
      locations: [
        { id: 'lobby', name: 'Timber Lobby', desc: 'Crackling hearth', dress: 'wool sweaters', openPeriods: [0, 1, 2, 3] },
        { id: 'sauna', name: 'Cedar Sauna', desc: 'Warm steam', dress: 'towels', openPeriods: [0, 1, 2, 3] }
      ],
      lore: [{ title: 'Alpine Storm', keys: ['storm'], pinned: true, content: 'Roads are snowed in.' }],
      npcs: keepMode
        ? [{ name: 'Elena Frost', mood: 'curious', secret: 'Keep-mode secret', schedule: ['sauna', 'lobby', 'sauna', 'lobby'] }]
        : [
            { name: 'Elena Frost', aliases: ['Elena'], color: '#88ccff', appearance: 'tall, silver hair, usually wears a tailored wool coat', personality: 'poised', history: 'lodge keeper', status: 'by the hearth', mood: 'composed', secret: 'Elena hides the spare key', schedule: ['lobby', 'lobby', 'sauna', 'lobby'] },
            { name: 'Rhea Solis', aliases: ['Rhea'], color: '#ff9ebb', appearance: 'warm eyes, auburn hair, usually wears a knit sweater', personality: 'playful', history: 'courier', status: 'resting', mood: 'restless', secret: 'Rhea burned the decoy envelope', schedule: ['sauna', 'lobby', 'lobby', 'sauna'] }
          ],
      bonds: keepMode ? [] : [{ a: 'Elena Frost', b: 'Rhea Solis', kind: 'suspicion', score: -15, note: 'Both eye the mailbag' }],
      clues: [{ title: 'Torn Seal', status: 'lead', suspect: '', detail: 'Blue wax near the door' }]
    });
  } else if (system.includes('<sim>')) {
    SIM_CHAT_COUNT++;
    if (SIM_CHAT_COUNT === 2) {
      text = 'A second version unfolds.\n<say who="Seraphina Vale">"Wait a moment."</say>\n<scene>Seraphina Vale by the fountain</scene>\n<sim>\nrel: Seraphina Vale | affinity:+12 | trust:+2 | tension:+4 | mood:flustered\nclue: Second Lead | status:lead | suspect:Ione Sterling | detail:Scented ink note\n</sim>';
    } else {
      text = 'The courtyard breeze shifts.\n<say who="Seraphina Vale">"Interesting."</say>\n<scene>Seraphina Vale beside the fountain</scene>\n<sim>\nrel: Seraphina Vale | affinity:+5 | trust:+4 | tension:+8 | mood:intrigued\nbond: Seraphina Vale | Nadia Thorne | kind:alliance | delta:+10 | note:Aligned on the courtyard lead\nclue: Saltwater Footprint | status:confirmed | suspect:Tamsin Vance | detail:Wet boot print by the fountain\ngoal: Leads narrowed to the pier and study wing.\nmove: Tamsin Vance | Stone Courtyard\n</sim>';
    }
  }
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
});
await ctx.route(/^https:\/\/(?:penchant-lantern\.pages\.dev|anetherin\.github\.io\/penchant-lantern)\/data\/([\w\/-]+)\.json/, r => {
  const name = r.request().url().match(/data\/([\w\/-]+)\.json/)[1];
  const f = path.join(LANTERN, name + '.json');
  if (!f.startsWith(LANTERN) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' });
  r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(f) });
});

const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', e => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  page.on('dialog', d => d.accept());
};

const page = await ctx.newPage();
watch(page, 'dev');
const st = () => page.evaluate(() => state);

await guard('1 load', async () => {
  await page.goto(base + '/index.html');
  await page.waitForSelector('#app', { timeout: 10000 });
  const has = await page.evaluate(() => ({ app: !!document.getElementById('app'), drawer: !!document.getElementById('drawer'), npc: !!document.getElementById('npcList'), prompts: !!(window.TH_DATA && window.TH_DATA.prompts), tpl: (document.querySelector('[data-bind="systemTemplate"]') || {}).value || '' }));
  check('1 index.html loads, #app/#drawer/#npcList/TH_DATA.prompts present', has.app && has.drawer && has.npc && has.prompts, JSON.stringify({ ...has, tpl: undefined }));
  check('1 system prompt textarea non-empty and has {{tagRules}}', has.tpl.length > 0 && has.tpl.includes('{{tagRules}}'), `len=${has.tpl.length}`);
});

await guard('2 chat', async () => {
  await page.fill('#input', 'Hi there');
  await page.click('#send');
  await page.waitForSelector('.msg:has-text("Hello.")', { timeout: 10000 });
  const log = await page.locator('#log').innerText();
  const leaked = /appearance: tall|wry|Mara at the bar|<npc|<scene/.test(log);
  const s = await st();
  const mara = s.npcs.find(n => n.name === 'Mara');
  check('2 reply shown with "Hello."', true);
  check('2 npc/scene tag text hidden from log', !leaked, leaked ? log : '');
  check('2 state.npcs has Mara (tall / wry)', !!mara && mara.appearance === 'tall' && mara.personality === 'wry', JSON.stringify(mara));
});

let hinata;
await guard('3 import', async () => {
  await page.click('#openSettings');
  await page.click('#lanternLoad');
  await page.waitForSelector('#lanternPick', { state: 'visible', timeout: 10000 });
  await page.waitForSelector('[data-lk]', { state: 'attached', timeout: 10000 });
  const keys = await page.$$eval('[data-lk]', els => els.map(e => e.dataset.lk));
  const packs = await page.$$eval('#lanternList details', d => d.length);
  check('3 many guests listed from several packs', keys.length > 20 && packs >= 5, `${keys.length} chars, ${packs} packs`);
  await page.evaluate(() => document.querySelectorAll('#lanternList details').forEach(d => d.open = true));
  await page.check('[data-lk="hinata"]');
  await page.check('[data-lk="sakura"]');
  await page.click('#lanternImport');
  const s = await st();
  hinata = s.npcs.find(n => n.source === 'lantern:hinata');
  check('3 sakura imported too', s.npcs.some(n => n.source === 'lantern:sakura'));
  check('3 hinata imported with source', !!hinata);
  if (hinata) {
    check('3 name Hinata Hyuga, alias Hinata', hinata.name === 'Hinata Hyuga' && hinata.aliases.includes('Hinata'), JSON.stringify(hinata.aliases));
    check('3 appearance mentions indigo + lavender kimono', /indigo/i.test(hinata.appearance) && /lavender.*kimono/i.test(hinata.appearance), hinata.appearance);
    check('3 personality contains Shy', /Shy/.test(hinata.personality));
    check('3 history has backstory + Knows: line', /Heir to a proud clan/.test(hinata.history) && /^Knows: /m.test(hinata.history));
    check('3 color is #rrggbb', /^#[0-9a-f]{6}$/i.test(hinata.color), hinata.color);
    console.log('\n--- Hinata dossier ---');
    for (const k of ['name', 'aliases', 'color', 'source', 'pinned', 'locked', 'appearance', 'personality', 'history', 'status']) console.log(`${k}: ${Array.isArray(hinata[k]) ? hinata[k].join(', ') : hinata[k]}`);
    console.log('--- end ---\n');
  }
});

await guard('4 reimport', async () => {
  const before = (await st()).npcs.length;
  await page.evaluate(() => document.querySelectorAll('#lanternList details').forEach(d => d.open = true)); /* list re-renders collapsed after import */
  await page.check('[data-lk="hinata"]');
  await page.click('#lanternImport');
  const mid = await st();
  check('4 re-import: no duplicate', mid.npcs.length === before, `${before} -> ${mid.npcs.length}`);
  check('4 only one hinata', mid.npcs.filter(n => n.name === 'Hinata Hyuga').length === 1);
  await page.evaluate(() => { const n = state.npcs.find(x => x.source === 'lantern:hinata'); n.locked = true; n.appearance = 'CHANGED BY USER'; save(); });
  await page.evaluate(() => document.querySelectorAll('#lanternList details').forEach(d => d.open = true));
  await page.check('[data-lk="hinata"]');
  await page.click('#lanternImport');
  const n = (await st()).npcs.find(x => x.source === 'lantern:hinata');
  check('4 locked: appearance unchanged, pending.appearance set', n.appearance === 'CHANGED BY USER' && !!(n.pending && n.pending.appearance) && /indigo/i.test(n.pending.appearance), JSON.stringify(n.pending && Object.keys(n.pending)));
});

await guard('5 filter', async () => {
  await page.fill('#lanternFilter', 'zelda');
  const d = await page.$$eval('#lanternList details', ds => ds.map(x => x.querySelector('summary').textContent));
  check('5 filter zelda -> one pack', d.length === 1 && /zelda/i.test(d[0]), JSON.stringify(d));
  await page.fill('#lanternFilter', '');
});

await guard('6 residents', async () => {
  await page.check('[data-bind="cfg.lanternResidents"]');
  await page.click('#lanternLoad');
  await page.waitForFunction(() => /Hollowmere residents/.test(document.getElementById('lanternList').textContent), null, { timeout: 10000 });
  check('6 "Hollowmere residents" group appears', true);
});

await guard('7 persistence', async () => {
  await page.reload();
  await page.waitForSelector('#app');
  await page.waitForFunction(() => typeof state !== 'undefined');
  const s = await st();
  const h = s.npcs.find(n => n.source === 'lantern:hinata');
  check('7 npcs persist after reload (incl. Mara, sakura)', s.npcs.some(n => n.name === 'Mara') && s.npcs.some(n => n.source === 'lantern:sakura'), s.npcs.map(n => n.name).join(', '));
  check('7 source field survives; hinata data intact', !!h && h.name === 'Hinata Hyuga' && h.locked === true);
});

await guard('9 image', async () => {
  const before = errors.length;
  // a message with a scene so the 🎨 button exists
  await page.fill('#input', 'again');
  await page.click('#send');
  await page.waitForSelector('[data-pic]', { timeout: 10000 });
  await page.click('[data-pic]');
  const s1 = await page.locator('#status').innerText();
  await page.evaluate(() => { document.getElementById('imgPrompt').value = 'a tavern'; document.getElementById('imgGen').click(); });
  const s2 = await page.locator('#status').innerText();
  check('9 image buttons: status mentions Perchance, no exception', /Perchance/i.test(s1) && /Perchance/i.test(s2) && errors.length === before, `"${s1}" / "${s2}"`);
});

await guard('10 helper, vault, recall', async () => {
  CALLS.length = 0;
  await page.fill('#input', 'Hello again');
  await page.click('#send');
  await page.waitForFunction(() => !document.getElementById('send').disabled && state.messages.length && state.messages[state.messages.length - 1].role === 'model', null, { timeout: 10000 });
  check('10 one call per reply: the narrator (main model) writes the scene', CALLS.length === 1 && CALLS[0].model === 'gemini-flash-latest' && CALLS[0].system.includes('End every reply with <scene>'), JSON.stringify(CALLS.map(c => c.model)));
  await page.evaluate(() => { state.lastScene = ''; });
  CALLS.length = 0;
  await page.evaluate(() => rewriteScenePrompt());
  check('10 ✨ rewrite uses the helper model', CALLS.length === 1 && CALLS[0].model === 'gemini-flash-lite-latest' && /lantern light/.test(await page.evaluate(() => state.lastScene)), JSON.stringify(CALLS.map(c => c.model)));

  await page.evaluate(() => { state.cfg.keepRecent = 2; save(); });
  CALLS.length = 0;
  await page.evaluate(() => compact(true));
  const s3 = await st();
  check('10 compaction: helper model, summary + vault note', CALLS[0] && CALLS[0].model === 'gemini-flash-lite-latest' && s3.summary === 'MOCK SUMMARY' && s3.vault.length === 1 && /Corvin/.test(s3.vault[0].text), JSON.stringify({ model: CALLS[0] && CALLS[0].model, vault: s3.vault.length }));

  const recalled = await page.evaluate(() => systemPrompt([{ role: 'user', text: 'Is Corvin still waiting at the docks?' }]));
  const quiet = await page.evaluate(() => systemPrompt([{ role: 'user', text: 'I order another drink.' }]));
  check('10 recall: matching note injected, nothing when unrelated', /Recalled from earlier[\s\S]*Corvin/.test(recalled) && !/Recalled from earlier/.test(quiet));
  await page.evaluate(() => { state.systemTemplate = state.systemTemplate.replace('{{recall}}', ''); });
  const fallback = await page.evaluate(() => systemPrompt([{ role: 'user', text: 'Is Corvin still waiting at the docks?' }]));
  check('10 recall still added after the summary for templates without {{recall}}', /MOCK SUMMARY\s+## Recalled from earlier/.test(fallback));

  await page.evaluate(() => { state.helperModel = 'no-such-model'; });
  const errBefore = errors.length;
  await page.route(/models\/no-such-model/, r => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { message: 'models/no-such-model is not found' } }) }));
  CALLS.length = 0;
  const out = await page.evaluate(() => helper('Turn the latest moment into a prompt.', ask('x')).then(t => t, e => 'ERR ' + e.message));
  check('10 bad helper model falls back to the main model', out === 'Mara at the bar, lantern light' && CALLS.some(c => c.model === 'gemini-flash-latest'), out);
  errors.splice(errBefore); /* the 404 above is on purpose */
  await page.evaluate(() => { state.helperModel = 'gemini-flash-lite-latest'; save(); });
});

await guard('11 wuthering-waves', async () => {
  const scIds = await page.evaluate(() => (window.TH_DATA?.scenarios || []).map(s => s.id));
  check('11 TH_DATA.scenarios has all 12 scenarios', scIds.length === 12 && scIds.includes('wuthering-waves') && scIds.includes('pokemon') && scIds.includes('solstice-isle') && scIds.includes('aether-academy') && scIds.includes('danganronpa'), JSON.stringify(scIds));
  await page.click('#openSettings');
  await page.selectOption('#scenarioSelect', 'wuthering-waves');
  await page.click('#scenarioApply');
  const s = await st();
  const log = await page.locator('#log').innerText();
  const promptBase = await page.evaluate(() => systemPrompt());
  const promptRin = await page.evaluate(() => systemPrompt([{ role: 'user', text: 'Tell me about Rinascita.' }]));
  check('11 WuWa scenario sets Rover, greeting, 7 lore, 3 starter NPCs',
    s.userName === 'Rover' && s.lore.length === 7 && s.npcs.length === 3 && s.vault.length === 0 && /Gorges of Spirits/.test(log) && /Yangyang/.test(log),
    `user=${s.userName} lore=${s.lore.length} npcs=${s.npcs.length}`);
  check('11 lorebook injects pinned Tacet Mark lore and gates Rinascita by keyword',
    /Tacet Mark Overload/.test(promptBase) && !/Ragunna/.test(promptBase) && /Ragunna/.test(promptRin));
  await page.click('#scenarioImportPack');
  await page.waitForFunction(() => state.npcs.length === 29, null, { timeout: 10000 });
  const s2 = await st();
  const fleur = s2.npcs.find(n => n.source === 'lantern:fleurdelys');
  const badRef = s2.npcs.filter(n => /Hollowmere|\bSam(?:'s)?\b/.test(`${n.history}\n${n.personality}`)).map(n => n.name);
  check('11 WuWa pack imports 29 native NPCs (excludes fem_rover), scrubs Hollowmere & lantern halo',
    s2.npcs.length === 29 && !s2.npcs.some(n => n.source === 'lantern:fem_rover') && badRef.length === 0 && !!fleur && !/lantern halo/i.test(fleur.appearance) && /tide-crest halo/i.test(fleur.appearance),
    `npcs=${s2.npcs.length} badRef=${JSON.stringify(badRef)}`);
});

await guard('12 pokemon', async () => {
  await page.selectOption('#scenarioSelect', 'pokemon');
  await page.click('#scenarioApply');
  const s = await st();
  const log = await page.locator('#log').innerText();
  check('12 Pokemon scenario resets userName to You, seeds 4 Pallet starters, shows Pallet greeting',
    s.userName === 'You' && s.npcs.length === 4 && /Delia/.test(log) && /Daisy Oak/.test(log),
    `user=${s.userName} npcs=${s.npcs.length}`);
  await page.click('#scenarioImportPack');
  await page.waitForFunction(() => state.npcs.length === 28, null, { timeout: 10000 });
  const s2 = await st();
  const pinnedNames = s2.npcs.filter(n => n.pinned).map(n => n.name);
  const badRef = s2.npcs.filter(n => /Hollowmere|\bSam(?:'s)?\b/.test(`${n.history}\n${n.personality}`)).map(n => n.name);
  const wb = await page.evaluate(() => ({
    falsePos: activeNpcs([{ role: 'user', text: 'maybe we can enjoy tea' }]).filter(n => !n.pinned).map(n => n.name),
    truePos: activeNpcs([{ role: 'user', text: 'May waved to Nurse Joy' }]).filter(n => !n.pinned).map(n => n.name)
  }));
  check('12 Pokemon pack imports all 28 with zero duplicates, 4 pinned, zero Hollowmere/Sam',
    s2.npcs.length === 28 && pinnedNames.length === 4 && badRef.length === 0,
    `npcs=${s2.npcs.length} pinned=${pinnedNames.length} badRef=${JSON.stringify(badRef)}`);
  check('12 word-boundary matching avoids maybe/enjoy false positives for May/Joy',
    wb.falsePos.length === 0 && wb.truePos.includes('May') && wb.truePos.includes('Joy'),
    JSON.stringify(wb));
});

await guard('13 lore-ui-and-migrate', async () => {
  const mig3 = await page.evaluate(() => migrate({
    v: 3,
    systemTemplate: 'Intro\n## Scenario\n{{scenario}}\n## Characters\n{{npcs}}',
    cfg: { lanternUrl: 'https:' + '/' + '/anetherin.github.io/penchant-lantern/' }
  }));
  const mig4 = await page.evaluate(() => migrate({
    v: 4,
    systemTemplate: 'Intro\n## Scenario\n{{scenario}}\n## Story so far\n{{summary}}\n{{recall}}\n## Characters\n{{npcs}}',
    vault: [{ from: 0, to: 4, text: 'Kept note.' }]
  }));
  const mig5 = await page.evaluate(() => migrate({
    v: 5,
    systemTemplate: 'Intro\n## World & Lore\n{{lore}}\n## Characters\n{{npcs}}',
    vault: [{ from: 0, to: 2, text: 'V5 note.' }]
  }));
  check('13 migrate v3, v4, v5 -> v6 updates lanternUrl, adds {{lore}} & {{sim}}, keeps vault, sets v=6',
    mig3.v === 6 && mig3.cfg.lanternUrl === 'https:' + '/' + '/penchant-lantern.pages.dev/' && mig3.systemTemplate.includes('{{lore}}') && mig3.systemTemplate.includes('{{sim}}')
    && mig4.v === 6 && mig4.systemTemplate.includes('{{lore}}') && mig4.systemTemplate.includes('{{sim}}') && mig4.systemTemplate.includes('{{recall}}') && mig4.vault.length === 1
    && mig5.v === 6 && mig5.systemTemplate.includes('{{sim}}') && mig5.sim.enabled === false,
    JSON.stringify({ v3: mig3.v, v4: mig4.v, v5: mig5.v, vault: mig4.vault.length }));
  const beforeLore = (await st()).lore.length;
  await page.click('#addLore');
  await page.evaluate(() => {
    const det = document.querySelector('#loreList details:last-child');
    const setVal = (sel, val) => { const el = det.querySelector(sel); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); };
    setVal('[data-lf="title"]', 'Custom Smoke Note');
    setVal('[data-lf="keys"]', 'smokekey');
    setVal('[data-lf="content"]', 'Smoke lore content.');
  });
  await page.reload();
  await page.waitForSelector('#app');
  await page.waitForFunction(() => typeof state !== 'undefined');
  const sAfter = await st();
  const custom = sAfter.lore.find(e => e.title === 'Custom Smoke Note');
  check('13 custom lore entry persists across reload',
    sAfter.lore.length === beforeLore + 1 && !!custom && custom.keys.includes('smokekey') && custom.content === 'Smoke lore content.');
});

await guard('14 batch2-scenarios', async () => {
  if (!(await page.locator('#drawer.open').count())) await page.click('#openSettings');
  const specs = [
    { id: 'fate', total: 5, pinned: 3, user: 'You', noAndroid: ['lantern:illyasviel'] },
    { id: 'persona', total: 11, pinned: 3, user: 'You' },
    { id: 'zelda', total: 8, pinned: 4, user: 'Link' },
    { id: 'fire-emblem', total: 16, pinned: 4, user: 'You' },
    { id: 'xenoblade', total: 9, pinned: 3, user: 'You', noAndroid: ['lantern:pyra', 'lantern:mythra', 'lantern:pneuma'] },
    { id: 'tales', total: 10, pinned: 3, user: 'You' }
  ];
  for (const spec of specs) {
    await page.selectOption('#scenarioSelect', spec.id);
    await page.click('#scenarioApply');
    const s = await st();
    const promptBase = await page.evaluate(() => systemPrompt());
    const firstPinned = s.lore.find(e => e.pinned);
    check(`14 ${spec.id} apply sets user=${spec.user}, >=5 lore, 1 greeting, pinned lore in prompt`,
      s.scenarioId === spec.id && s.userName === spec.user && s.lore.length >= 5 && s.messages.length === 1 && !!firstPinned && promptBase.includes(firstPinned.title),
      `user=${s.userName} lore=${s.lore.length} npcs=${s.npcs.length}`);
    await page.click('#scenarioImportPack');
    await page.waitForFunction(n => state.npcs.length === n, spec.total, { timeout: 10000 });
    const s2 = await st();
    const pinnedN = s2.npcs.filter(n => n.pinned).length;
    const badRef = s2.npcs.filter(n => /Hollowmere|\bSam(?:'s)?\b/.test(`${n.history}\n${n.personality}`)).map(n => n.name);
    const badAndroid = (spec.noAndroid || []).filter(src => {
      const npc = s2.npcs.find(n => n.source === src);
      return !npc || /android woman/i.test(npc.appearance);
    });
    check(`14 ${spec.id} Lantern import gives ${spec.total} NPCs (${spec.pinned} pinned), 0 dups, 0 Hollowmere/Sam`,
      s2.npcs.length === spec.total && pinnedN === spec.pinned && badRef.length === 0 && badAndroid.length === 0,
      `npcs=${s2.npcs.length} pinned=${pinnedN} badRef=${JSON.stringify(badRef)} badAndroid=${JSON.stringify(badAndroid)}`);
  }
});

await guard('15 naruto-after', async () => {
  if (!(await page.locator('#drawer.open').count())) await page.click('#openSettings');
  await page.selectOption('#scenarioSelect', 'naruto-after');
  await page.click('#scenarioApply');
  const s = await st();
  const log = await page.locator('#log').innerText();
  const promptBase = await page.evaluate(() => systemPrompt());
  check('15 naruto-after apply sets You, 7 lore, 4 pinned starters, Lust-Tomoe lore & greeting',
    s.scenarioId === 'naruto-after' && s.userName === 'You' && s.lore.length === 7 && s.npcs.length === 4 && /Tomoe/.test(log) && /Shiori/.test(log) && /Tomoe's Lust Takeover/.test(promptBase),
    `user=${s.userName} lore=${s.lore.length} npcs=${s.npcs.length}`);
  await page.click('#scenarioImportPack');
  await page.waitForFunction(() => state.npcs.length === 23, null, { timeout: 10000 });
  const s2 = await st();
  const pinnedN = s2.npcs.filter(n => n.pinned).length;
  const badRef = s2.npcs.filter(n => /Hollowmere|\bSam(?:'s)?\b/.test(`${n.history}\n${n.personality}\n${n.appearance}`)).map(n => n.name);
  const badRace = s2.npcs.filter(n => /demon woman|dwarf woman|spirit woman|elf woman|beastkin|cheetah ears|bat wings|pointed elf ears|android woman/i.test(n.appearance)).map(n => `${n.name}: ${n.appearance}`);
  const yuk = s2.npcs.find(n => n.source === 'lantern:yukine');
  const maki = s2.npcs.find(n => n.source === 'lantern:maki');
  const hib = s2.npcs.find(n => n.source === 'lantern:hibiki');
  check('15 naruto-after imports all 23 (4 pinned), 0 dups, 0 Hollowmere/Sam, 0 fantasy races',
    s2.npcs.length === 23 && pinnedN === 4 && badRef.length === 0 && badRace.length === 0,
    `npcs=${s2.npcs.length} pinned=${pinnedN} badRef=${JSON.stringify(badRef)} badRace=${JSON.stringify(badRace)}`);
  check('15 naruto-after keeps preexisting-only bonds',
    !!yuk && !/^Knows:/m.test(yuk.history)
    && !!maki && /Marina Shiraishi/.test(maki.history) && !/\bMei\b|\bMio\b/.test(maki.history)
    && !!hib && /Kotone Amagi/.test(hib.history) && !/\bEmi\b/.test(hib.history),
    JSON.stringify({ yuk: yuk?.history, maki: maki?.history, hib: hib?.history }));
});

await guard('16 calendar-sim', async () => {
  if (!(await page.locator('#drawer.open').count())) await page.click('#openSettings');
  await page.selectOption('#scenarioSelect', 'aether-academy');
  await page.click('#scenarioApply');
  const sac = await st();
  check('16 aether-academy sets 30-day sim with 6 locations and 6 NPCs',
    sac.sim.enabled === true && sac.sim.maxDays === 30 && sac.sim.locations.length === 6 && sac.npcs.length === 6,
    `days=${sac.sim.maxDays} locs=${sac.sim.locations.length} npcs=${sac.npcs.length}`);

  await page.selectOption('#scenarioSelect', 'danganronpa');
  await page.click('#scenarioApply');
  const sdr = await st();
  check('16 danganronpa sets 30-day sim with 7 locations and 8 NPCs',
    sdr.sim.enabled === true && sdr.sim.maxDays === 30 && sdr.sim.locations.length === 7 && sdr.npcs.length === 8,
    `days=${sdr.sim.maxDays} locs=${sdr.sim.locations.length} npcs=${sdr.npcs.length}`);

  await page.selectOption('#scenarioSelect', 'solstice-isle');
  await page.click('#scenarioApply');
  await page.click('#closeSettings');
  const s1 = await st();
  const barVisible = await page.locator('#simBar').isVisible();
  const prompt1 = await page.evaluate(() => systemPrompt());
  check('16 solstice-isle enables sim, shows #simBar, seeds 6 locs / 6 NPCs / 5 bonds / 1 clue',
    s1.sim.enabled === true && barVisible && s1.sim.locations.length === 6 && s1.npcs.length === 6 && s1.sim.bonds.length === 5 && s1.sim.clues.length === 1,
    `locs=${s1.sim.locations.length} npcs=${s1.npcs.length} bonds=${s1.sim.bonds.length}`);
  check('16 systemPrompt injects {{sim}} + present secrets and omits non-present dossiers',
    prompt1.includes('## Calendar & World State')
    && prompt1.includes('Seraphina Vale') && prompt1.includes('forged deeds')
    && !prompt1.includes('### Ione Sterling') && !prompt1.includes('empty reserve bottle'));

  SIM_CHAT_COUNT = 0;
  await page.fill('#input', 'I inspect the fountain.');
  await page.click('#send');
  await page.waitForSelector('.msg:has-text("The courtyard breeze shifts.")', { timeout: 10000 });
  const log1 = await page.locator('#log').innerText();
  const s2 = await st();
  const sera2 = s2.npcs.find(n => n.name === 'Seraphina Vale');
  const tamsin2 = s2.npcs.find(n => n.name === 'Tamsin Vance');
  const snBond = s2.sim.bonds.find(b => /Nadia/.test(b.a) && /Seraphina/.test(b.b));
  check('16 <sim> reply strips tag from log, updates rel/bond/clue/goal/move',
    !/<sim>|affinity:\+5/.test(log1)
    && sera2.sim.affinity === 15 && sera2.sim.trust === 19 && sera2.sim.tension === 13 && sera2.sim.mood === 'intrigued'
    && !!snBond && snBond.score === 10
    && s2.sim.clues.some(c => c.title === 'Saltwater Footprint' && c.status === 'confirmed')
    && /pier and study wing/.test(s2.sim.goalProgress)
    && tamsin2.sim.loc === 'courtyard');

  await page.click('#regen');
  await page.waitForSelector('.msg:has-text("A second version unfolds.")', { timeout: 10000 });
  const sSw2 = await st();
  check('16 swipe 2 updates meters to +12 (affinity 22) and adds Second Lead',
    sSw2.npcs.find(n => n.name === 'Seraphina Vale').sim.affinity === 22
    && sSw2.sim.clues.some(c => c.title === 'Second Lead')
    && !sSw2.sim.clues.some(c => c.title === 'Saltwater Footprint'));
  await page.click('.msg:last-child [data-prev]');
  const sBack = await st();
  check('16 swipe prev rolls back sim to swipe 1 (affinity 15, Saltwater Footprint, no Second Lead)',
    sBack.npcs.find(n => n.name === 'Seraphina Vale').sim.affinity === 15
    && sBack.sim.clues.some(c => c.title === 'Saltwater Footprint')
    && !sBack.sim.clues.some(c => c.title === 'Second Lead'));
  await page.click('.msg:last-child [data-next]');
  const sFwd = await st();
  check('16 swipe next replays sim to swipe 2 (affinity 22, Second Lead)',
    sFwd.npcs.find(n => n.name === 'Seraphina Vale').sim.affinity === 22
    && sFwd.sim.clues.some(c => c.title === 'Second Lead'));

  CALLS.length = 0;
  await page.click('#simNext'); /* Afternoon */
  const sAft = await st();
  await page.click('#simNext'); /* Evening */
  await page.click('#simNext'); /* Night */
  const sNgt = await st();
  check('16 Afternoon/Evening/Night advances use 0 API calls and move NPCs by schedule',
    CALLS.length === 0
    && sAft.sim.periodIdx === 1 && sAft.npcs.find(n => n.name === 'Maris Delacroix').sim.loc === 'courtyard'
    && sNgt.sim.periodIdx === 3 && sNgt.npcs.find(n => n.name === 'Seraphina Vale').sim.loc === 'hot-springs',
    `calls=${CALLS.length} aftLoc=${sAft.npcs.find(n => n.name === 'Maris Delacroix').sim.loc}`);

  CALLS.length = 0;
  await page.click('#simNext'); /* Night -> Day 2 Morning */
  await page.waitForFunction(() => state.sim.day === 2 && state.sim.lastNightDay === 2, null, { timeout: 10000 });
  const sD2 = await st();
  const toastVis = await page.locator('#simToast').isVisible();
  check('16 Night -> Day 2 triggers 1 helper() night sim, adds rumor & clue, shows toast, applies override',
    CALLS.length === 1 && CALLS[0].model === 'gemini-flash-lite-latest'
    && sD2.sim.day === 2 && sD2.sim.periodIdx === 0
    && sD2.sim.rumors.length === 1 && toastVis
    && sD2.sim.clues.some(c => c.title === 'Wax Candle Stub')
    && sD2.npcs.find(n => n.name === 'Tamsin Vance').sim.loc === 'courtyard',
    JSON.stringify({ calls: CALLS.map(c => c.model), rumors: sD2.sim.rumors.length, toastVis }));

  const scenes = await page.evaluate(() => ({
    autoDress: expandScene('Seraphina Vale near the hibiscus fountain'),
    explicitAttire: expandScene('Seraphina Vale wearing a silk robe by candlelight')
  }));
  check('16 expandScene injects attire/lighting when absent and strips default outfit when explicit',
    /wearing breezy resort linen/.test(scenes.autoDress) && /crisp morning sunlight/.test(scenes.autoDress)
    && !/usually wears|breezy resort linen|morning sunlight/.test(scenes.explicitAttire) && /silk robe/.test(scenes.explicitAttire),
    JSON.stringify(scenes));

  await page.click('#simOpenPanel');
  await page.waitForSelector('#simPanel.open', { timeout: 5000 });
  const mapCount = await page.locator('#simPanelBody .locCard').count();
  await page.click('#simPanel [data-simtab="social"]');
  const socialCards = await page.locator('#simPanelBody .simCard').count();
  const openSecrets = await page.locator('#simPanelBody .simSecret[open]').count();
  await page.click('#simPanel [data-simtab="board"]');
  const clueTitles = await page.locator('#simPanelBody [data-cf="title"]').evaluateAll(els => els.map(e => e.value));
  const boardText = await page.locator('#simPanelBody').innerText();
  await page.click('#simPanel [data-simtab="map"]');
  CALLS.length = 0;
  await page.click('#simPanelBody [data-move="palm-cove"]');
  const sMoved = await st();
  const msgBeforeTravel = sMoved.messages.length;
  await page.click('#simOpenPanel');
  await page.click('#simPanelBody [data-travel="courtyard"]');
  await page.waitForFunction(n => !document.getElementById('send').disabled && state.messages.length >= n, msgBeforeTravel + 2, { timeout: 10000 });
  const sTraveled = await st();
  check('16 World panel Map/Social(secrets collapsed)/Board + silent Move + Go & narrate work',
    mapCount === 6 && socialCards === 6 && openSecrets === 0
    && clueTitles.includes('Wax Candle Stub') && /Tamsin and Nadia/.test(boardText)
    && sMoved.sim.locationId === 'palm-cove' && sTraveled.sim.locationId === 'courtyard' && CALLS.length === 1,
    JSON.stringify({ mapCount, socialCards, openSecrets, clueTitles, calls: CALLS.length, moved: sMoved.sim.locationId, traveled: sTraveled.sim.locationId }));

  await page.click('#openSettings');
  await page.fill('#simGenIdea', 'Snowbound lodge cipher mystery');
  await page.click('#simGenBtn');
  await page.waitForFunction(() => state.narrator.name === 'Frost Lodge', null, { timeout: 10000 });
  await page.reload();
  await page.waitForSelector('#app');
  await page.waitForFunction(() => typeof state !== 'undefined');
  const sGen = await st();
  check('16 AI World Generator creates fresh cast/locations and persists across reload',
    sGen.sim.enabled === true && sGen.narrator.name === 'Frost Lodge' && sGen.sim.locations.length === 2 && sGen.npcs.length === 2 && sGen.npcs[0].name === 'Elena Frost',
    `world=${sGen.narrator.name} npcs=${sGen.npcs.length}`);

  await page.click('#openSettings');
  await page.check('#simGenKeep');
  await page.click('#simGenBtn');
  await page.waitForFunction(() => state.narrator.name === 'Mock Keep World', null, { timeout: 10000 });
  const sKeep = await st();
  check('16 AI World Generator keep-cast mode preserves existing cast & updates schedules',
    sKeep.narrator.name === 'Mock Keep World' && sKeep.npcs.length === 2 && sKeep.npcs[0].sim.secret === 'Keep-mode secret');

  if (!(await page.locator('#drawer.open').count())) await page.click('#openSettings');
  await page.uncheck('#simToggle');
  await page.click('#closeSettings');
  const offPrompt = await page.evaluate(() => systemPrompt());
  const barHidden = await page.locator('#simBar').isHidden();
  check('16 disabling Calendar Sim hides #simBar and omits {{sim}} & <sim> from prompt',
    barHidden && !offPrompt.includes('## Calendar & World State') && !offPrompt.includes('<sim>'));
});

await guard('8 dist', async () => {
  execFileSync('node', [path.join(root, 'tools/build.mjs')], { stdio: 'pipe' });
  const html = fs.readFileSync(path.join(root, 'dist/tavern-lite.html'), 'utf8');
  const bad = [];
  for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    m[1].split('\n').forEach((ln, i) => { if (ln.replace(/'\/' \+ '\//g, '').includes('//')) bad.push(`script line ${i + 1}: ${ln.trim().slice(0, 140)}`); });
  }
  check('8 dist <script> has no `//` outside the \'/\' + \'/ pattern', bad.length === 0, bad.length ? '\n    ' + bad.join('\n    ') : '');
  const p2 = await ctx.newPage();
  watch(p2, 'dist');
  const n0 = errors.length;
  await p2.goto(base + '/__dist.html');
  await p2.waitForSelector('#app', { timeout: 10000 });
  const distSc = await p2.evaluate(() => (window.TH_DATA?.scenarios || []).map(s => s.id));
  await p2.fill('#input', 'Hi dist');
  await p2.click('#send');
  await p2.waitForSelector('.msg:has-text("Hello.")', { timeout: 10000 });
  const log = await p2.locator('#log').innerText();
  const expectedSc = ['wuthering-waves', 'pokemon', 'fate', 'persona', 'zelda', 'fire-emblem', 'xenoblade', 'tales', 'naruto-after', 'solstice-isle', 'aether-academy', 'danganronpa'];
  check('8 dist: loads all 12 scenarios, chat works, tags hidden, no errors', distSc.length === 12 && expectedSc.every(id => distSc.includes(id)) && !/Mara at the bar|appearance: tall/.test(log) && errors.length === n0, JSON.stringify(distSc));
});

if (errors.length) errors.forEach(e => console.log('  ' + e));
check('page/console errors collected', errors.length === 0, `${errors.length} error(s)`);

await browser.close();
server.close();
const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
