/* ---------- Calendar & AI-Driven Life/Mystery Sim ----------
   Opt-in world clock (Day + Morning/Afternoon/Evening/Night), deterministic NPC schedules,
   once-per-night helper() off-screen drama, relationships/social web, clue board, and 1-click AI world builder. */

const clampSim = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const slugId = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'loc';

let simTab = 'map';

function ensureNpcSim(n) {
  if (!n.sim || typeof n.sim !== 'object') n.sim = blankNpcSim();
  else n.sim = Object.assign(blankNpcSim(), n.sim);
  if (!Array.isArray(n.sim.schedule)) n.sim.schedule = ['', '', '', ''];
  n.sim.schedule = [0, 1, 2, 3].map(i => String(n.sim.schedule[i] || '').trim());
  return n.sim;
}

function currentPeriod() {
  return PERIODS[state.sim?.periodIdx || 0] || 'Morning';
}

function currentLocation() {
  const locs = state.sim?.locations || [];
  if (!locs.length) return null;
  return locs.find(l => l.id === state.sim.locationId) || locs[0];
}

function findLocation(ref) {
  const locs = state.sim?.locations || [];
  const k = String(ref || '').trim().toLowerCase();
  if (!k || !locs.length) return null;
  return locs.find(l => l.id.toLowerCase() === k)
    || locs.find(l => l.name.toLowerCase() === k)
    || locs.find(l => l.name.toLowerCase().includes(k) || k.includes(l.name.toLowerCase()) || l.id.toLowerCase().includes(k));
}

function openLocationsFor(pIdx) {
  const locs = state.sim?.locations || [];
  const open = locs.filter(l => !Array.isArray(l.openPeriods) || !l.openPeriods.length || l.openPeriods.includes(pIdx));
  return open.length ? open : locs;
}

function strHash(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function assignDefaultSchedule(n) {
  const ns = ensureNpcSim(n);
  if (!(state.sim?.locations || []).length) return;
  for (let p = 0; p < 4; p++) {
    const found = findLocation(ns.schedule[p]);
    if (found) {
      ns.schedule[p] = found.id;
    } else {
      const pool = openLocationsFor(p);
      ns.schedule[p] = pool[strHash(n.name + ':' + p) % pool.length].id;
    }
  }
}

function resolveSchedules() {
  const sim = state.sim;
  if (!sim || !sim.enabled || !sim.locations.length) return;
  const curLoc = findLocation(sim.locationId);
  sim.locationId = curLoc ? curLoc.id : sim.locations[0].id;
  const curKey = `${sim.day}:${sim.periodIdx}`;
  for (const n of state.npcs) {
    const ns = ensureNpcSim(n);
    const ov = ns.overrideLoc && ns.overrideKey === curKey ? findLocation(ns.overrideLoc) : null;
    if (ov) {
      ns.loc = ov.id;
      continue;
    }
    if (ns.overrideKey && ns.overrideKey !== curKey) {
      ns.overrideLoc = '';
      ns.overrideKey = '';
    }
    const scheduled = findLocation(ns.schedule[sim.periodIdx]);
    if (scheduled) {
      ns.loc = scheduled.id;
    } else {
      const pool = openLocationsFor(sim.periodIdx);
      ns.loc = pool[strHash(`${n.name}:${sim.day}:${sim.periodIdx}`) % pool.length].id;
    }
  }
}

function npcsAt(locId) {
  return state.npcs.filter(n => n.sim && n.sim.loc === locId);
}

function simPresentNpcs() {
  if (!state.sim || !state.sim.enabled || !state.sim.locationId) return [];
  return npcsAt(state.sim.locationId);
}

function ensureSimDefaults() {
  const sim = state.sim;
  if (!sim.locations.length) {
    sim.locations = [
      { id: 'commons', name: 'Main Hall', desc: 'Central gathering room and reception.', dress: '', openPeriods: [0, 1, 2, 3] },
      { id: 'courtyard', name: 'Courtyard', desc: 'Open-air terrace and garden paths.', dress: '', openPeriods: [0, 1, 2, 3] },
      { id: 'lounge', name: 'Evening Lounge', desc: 'Quiet booths, warm lamps, and drinks.', dress: '', openPeriods: [1, 2, 3] },
      { id: 'quarters', name: 'Private Quarters', desc: 'Guest rooms along a quiet corridor.', dress: '', openPeriods: [0, 1, 2, 3] }
    ];
  }
  if (!findLocation(sim.locationId)) sim.locationId = sim.locations[0].id;
  state.npcs.forEach(assignDefaultSchedule);
  resolveSchedules();
}

/* ---------- Prompt & Tag Rules ---------- */
function simPromptBlock(msgs = state.messages) {
  const sim = state.sim;
  if (!sim || !sim.enabled) return '';
  if (sim.locations.length && state.npcs.some(n => !n.sim || !n.sim.loc)) resolveSchedules();
  const period = currentPeriod();
  const loc = currentLocation();
  const present = simPresentNpcs();
  const elsewhere = state.npcs.filter(n => !present.includes(n));
  const out = ['## Calendar & World State (GM-only: NPCs do not know elsewhere locations, other characters\' secrets, unshared clues, or off-screen events they were not part of)'];
  out.push(`Time: Day ${sim.day}${sim.maxDays ? ' of ' + sim.maxDays : ''} — ${period} (${PERIOD_LIGHT[period]})`);
  if (loc) {
    out.push(`Location: ${loc.name}${loc.desc ? ' — ' + loc.desc : ''}${loc.dress ? ' (Typical attire: ' + loc.dress + ')' : ''}`);
  }
  out.push(`Present here: ${present.length ? present.map(n => n.name).join(', ') : '(nobody else here)'}`);
  if (elsewhere.length) {
    out.push('Elsewhere right now: ' + elsewhere.map(n => {
      const l = findLocation(n.sim?.loc);
      return `${n.name} (${l ? l.name : 'around'})`;
    }).join(', '));
  }
  if (sim.goalTitle) {
    out.push(`Main Goal / Mystery: ${sim.goalTitle}${sim.goalProgress ? ' — Current progress: ' + sim.goalProgress : ''}`);
  }
  const active = typeof activeNpcs === 'function' ? activeNpcs(msgs) : present;
  if (active.length) {
    out.push('', '### Present & Active Character States (GM-only: never print raw numbers or reveal secrets unless earned in story)');
    for (const n of active) {
      const ns = ensureNpcSim(n);
      out.push(`- ${n.name}: Affinity ${ns.affinity}, Trust ${ns.trust}, Tension ${ns.tension}${ns.mood ? ', Mood: ' + ns.mood : ''}${ns.secret ? ' | GM Secret: ' + ns.secret : ''}`);
    }
  }
  if (sim.bonds.length) {
    out.push('', '### Social Web (NPC-to-NPC)');
    for (const b of sim.bonds) {
      out.push(`- ${b.a} ↔ ${b.b} (${b.kind || 'bond'}, ${b.score >= 0 ? '+' : ''}${b.score})${b.note ? ': ' + b.note : ''}`);
    }
  }
  if (sim.clues.length) {
    out.push('', '### Known Clues & Leads');
    for (const c of sim.clues) {
      out.push(`- [${c.status}] ${c.title}${c.suspect ? ' (re: ' + c.suspect + ')' : ''}${c.detail ? ': ' + c.detail : ''}`);
    }
  }
  if (sim.rumors.length) {
    out.push('', '### Recent Off-Screen Activity');
    for (const r of sim.rumors.slice(-4)) {
      out.push(`- Day ${r.day} (${r.period}): ${r.text}`);
    }
  }
  return out.join('\n');
}

function simTagRules() {
  if (!state.sim || !state.sim.enabled) return '';
  return `When relationships, moods, NPC-to-NPC dynamics, clues, goal progress, or someone's location change meaningfully in this reply, include one <sim> block after the prose (omit unchanged lines):
<sim>
rel: Name | affinity:+5 | trust:+3 | tension:+6 | mood:word
bond: NameA | NameB | kind:rivalry | delta:-8 | note:short reason
clue: Short Title | status:lead | suspect:Name | detail:what was found
goal: updated 1-sentence status of the main goal or mystery
move: Name | LocationName
</sim>`;
}

function parseNumOp(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^[+-]\d+(?:\.\d+)?$/.test(s)) return { delta: Number(s) };
  if (/^=\s*-?\d+(?:\.\d+)?$/.test(s)) return { set: Number(s.slice(1).trim()) };
  if (/^\d+(?:\.\d+)?$/.test(s)) return { set: Number(s) };
  return null;
}

function parseKvSegments(parts) {
  const kv = {};
  for (const seg of parts) {
    const idx = seg.indexOf(':');
    const eq = seg.indexOf('=');
    const splitAt = idx !== -1 && (eq === -1 || idx < eq) ? idx : eq;
    if (splitAt === -1) continue;
    const k = seg.slice(0, splitAt).trim().toLowerCase();
    const v = seg.slice(splitAt + 1).trim();
    if (k) kv[k] = v;
  }
  return kv;
}

function parseSimBody(body) {
  const list = [];
  for (const rawLine of String(body || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(/^(rel|bond|clue|goal|move)\s*:\s*(.*)$/i);
    if (!m) continue;
    const type = m[1].toLowerCase();
    const rest = m[2].trim();
    const parts = rest.split('|').map(s => s.trim()).filter(Boolean);
    if (type === 'rel' && parts.length) {
      const kv = parseKvSegments(parts.slice(1));
      list.push({
        type: 'rel',
        name: parts[0].replace(/^name\s*:\s*/i, ''),
        affinity: parseNumOp(kv.affinity ?? kv.aff),
        trust: parseNumOp(kv.trust),
        tension: parseNumOp(kv.tension ?? kv.ten),
        mood: kv.mood || ''
      });
    } else if (type === 'bond' && parts.length >= 2) {
      const kv = parseKvSegments(parts.slice(2));
      let deltaOp = null;
      if (kv.delta !== undefined && /^[+-]?\d+(?:\.\d+)?$/.test(kv.delta)) deltaOp = { delta: Number(kv.delta) };
      else if (kv.score !== undefined) deltaOp = parseNumOp(kv.score);
      list.push({
        type: 'bond',
        a: parts[0].replace(/^a\s*:\s*/i, ''),
        b: parts[1].replace(/^b\s*:\s*/i, ''),
        kind: kv.kind || '',
        op: deltaOp,
        note: kv.note || ''
      });
    } else if (type === 'clue' && parts.length) {
      const kv = parseKvSegments(parts.slice(1));
      list.push({
        type: 'clue',
        title: parts[0].replace(/^title\s*:\s*/i, ''),
        status: (kv.status || 'lead').toLowerCase(),
        suspect: kv.suspect || '',
        detail: kv.detail || kv.note || ''
      });
    } else if (type === 'goal' && rest) {
      list.push({ type: 'goal', progress: rest });
    } else if (type === 'move' && parts.length >= 2) {
      const kv = parseKvSegments(parts.slice(1));
      list.push({
        type: 'move',
        name: parts[0].replace(/^name\s*:\s*/i, ''),
        loc: kv.loc || kv.location || parts[1]
      });
    }
  }
  return list;
}

function upsertBond(rawA, rawB, { kind = '', delta = 0, setScore = null, note = '' } = {}) {
  const npcA = typeof findNpc === 'function' ? findNpc(rawA) : null;
  const npcB = typeof findNpc === 'function' ? findNpc(rawB) : null;
  const nameA = npcA ? npcA.name : String(rawA || '').trim();
  const nameB = npcB ? npcB.name : String(rawB || '').trim();
  if (!nameA || !nameB || nameA.toLowerCase() === nameB.toLowerCase()) return null;
  const [a, b] = [nameA, nameB].sort((x, y) => x.toLowerCase().localeCompare(y.toLowerCase()));
  let bond = state.sim.bonds.find(x => x.a.toLowerCase() === a.toLowerCase() && x.b.toLowerCase() === b.toLowerCase());
  const prevScore = bond ? bond.score : 0;
  if (!bond) {
    bond = { a, b, kind: kind || 'bond', score: 0, note: '' };
    state.sim.bonds.push(bond);
  }
  if (setScore !== null && !Number.isNaN(setScore)) bond.score = clampSim(setScore, -100, 100);
  else if (delta) bond.score = clampSim(bond.score + delta, -100, 100);
  if (kind) bond.kind = kind;
  if (note) bond.note = note;
  return { bond, diff: bond.score - prevScore };
}

function upsertClue(title, { status = 'lead', suspect = '', detail = '' } = {}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return null;
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  let c = state.sim.clues.find(x => norm(x.title) === norm(cleanTitle));
  const st = ['lead', 'confirmed', 'solved'].includes(status) ? status : 'lead';
  if (!c) {
    c = { id: slugId(cleanTitle) + '-' + (state.sim.clues.length + 1), title: cleanTitle, detail: detail || '', status: st, dayFound: state.sim.day, suspect: suspect || '' };
    state.sim.clues.push(c);
  } else {
    c.status = st;
    if (suspect) c.suspect = suspect;
    if (detail) c.detail = detail;
  }
  return c;
}

function applySimUpdate(u) {
  if (!u || !state.sim) return null;
  if (u.type === 'rel') {
    const n = typeof findNpc === 'function' ? findNpc(u.name) : null;
    if (!n) return null;
    const ns = ensureNpcSim(n);
    const changes = [];
    const applyStat = (key, label, op, lo, hi) => {
      if (!op) return;
      const before = ns[key];
      const next = 'set' in op ? clampSim(op.set, lo, hi) : clampSim(before + op.delta, lo, hi);
      ns[key] = next;
      const d = next - before;
      if (d) changes.push(`${d > 0 ? '+' : ''}${d} ${label}`);
    };
    applyStat('affinity', 'aff', u.affinity, -50, 100);
    applyStat('trust', 'tru', u.trust, -50, 100);
    applyStat('tension', 'ten', u.tension, 0, 100);
    if (u.mood && u.mood !== ns.mood) {
      ns.mood = u.mood;
      changes.push(u.mood);
    }
    if (!changes.length) return null;
    return { name: n.name, kind: changes.join(', '), sim: true };
  }
  if (u.type === 'bond') {
    const res = upsertBond(u.a, u.b, {
      kind: u.kind,
      delta: u.op && 'delta' in u.op ? u.op.delta : 0,
      setScore: u.op && 'set' in u.op ? u.op.set : null,
      note: u.note
    });
    if (!res) return null;
    const d = res.diff;
    const dStr = d ? `${d > 0 ? '+' : ''}${d}` : `${res.bond.score >= 0 ? '+' : ''}${res.bond.score}`;
    return { name: `${res.bond.a} ↔ ${res.bond.b}`, kind: `${res.bond.kind || 'bond'} (${dStr})`, sim: true };
  }
  if (u.type === 'clue') {
    const c = upsertClue(u.title, { status: u.status, suspect: u.suspect, detail: u.detail });
    if (!c) return null;
    return { name: 'Clue', kind: `${c.title} [${c.status}]`, sim: true };
  }
  if (u.type === 'goal') {
    if (!u.progress) return null;
    state.sim.goalProgress = u.progress;
    return { name: 'Goal', kind: 'updated', sim: true };
  }
  if (u.type === 'move') {
    const n = typeof findNpc === 'function' ? findNpc(u.name) : null;
    const loc = findLocation(u.loc);
    if (!n || !loc) return null;
    const ns = ensureNpcSim(n);
    ns.loc = loc.id;
    ns.overrideLoc = loc.id;
    ns.overrideKey = `${state.sim.day}:${state.sim.periodIdx}`;
    return { name: n.name, kind: `→ ${loc.name}`, sim: true };
  }
  return null;
}

/* ---------- JSON Extraction, Time Progression & Nightly helper() Sim ---------- */
function extractJson(raw) {
  let s = String(raw || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start !== -1 && end > start) s = s.slice(start, end + 1);
  return JSON.parse(s);
}

async function advancePeriod() {
  const sim = state.sim;
  if (!sim || !sim.enabled) return;
  if (sim.periodIdx < 3) {
    sim.periodIdx++;
    resolveSchedules();
    save();
    renderSim();
    const here = simPresentNpcs().map(n => n.name).join(', ') || 'nobody else here';
    setStatus(`${currentPeriod()} (Day ${sim.day}) — ${here}.`);
    return;
  }
  sim.day++;
  sim.periodIdx = 0;
  resolveSchedules();
  save();
  renderSim();
  if (sim.autoNightSim && apiKey && state.npcs.length >= 2 && sim.lastNightDay < sim.day) {
    await runNightSim(true);
  } else {
    setStatus(`Day ${sim.day} · Morning.`);
  }
}

async function runNightSim(fromNight = false) {
  const sim = state.sim;
  if (!sim || !sim.enabled) return;
  if (!apiKey) { setStatus('Add your Gemini API key in Setup to simulate off-screen drama.'); return; }
  busy(true);
  setStatus('Simulating off-screen cast activity…');
  try {
    const sys = `You simulate off-screen cast activity between days in a calendar life/mystery sim. Output strict JSON and nothing else matching this shape:
{
  "beats": [{ "text": "1-2 sentence off-screen event, rumor, alliance, jealousy flare, or discovery", "involved": ["NameA", "NameB"] }],
  "bonds": [{ "a": "NameA", "b": "NameB", "kind": "bond|rivalry|crush|alliance|suspicion", "delta": -10, "note": "short reason" }],
  "rels": [{ "name": "NameA", "mood": "one-word", "affinityDelta": 0, "trustDelta": 0, "tensionDelta": 5 }],
  "overrides": [{ "name": "NameA", "period": "Morning", "loc": "locationId" }],
  "clue": null,
  "goalProgress": ""
}
Generate 1-3 concrete beats consistent with character personalities, secrets, and recent story events. Keep clue optional (or an object { "title", "status", "suspect", "detail" }).`;
    const cast = state.npcs.map(n => {
      const ns = ensureNpcSim(n);
      return `- ${n.name}: ${String(n.personality || '').slice(0, 140)} | Aff ${ns.affinity}, Tru ${ns.trust}, Ten ${ns.tension}, Mood: ${ns.mood || 'neutral'}${ns.secret ? ' | Secret: ' + ns.secret : ''}`;
    }).join('\n');
    const locs = sim.locations.map(l => `${l.id}: ${l.name}`).join(', ');
    const bonds = sim.bonds.map(b => `${b.a} ↔ ${b.b} (${b.kind}, ${b.score}): ${b.note}`).join('; ') || 'none yet';
    const clues = sim.clues.map(c => `[${c.status}] ${c.title}`).join('; ') || 'none yet';
    const recent = transcript(state.messages.slice(-6)) || '(none yet)';
    const input = `Setting: ${state.narrator.scenario}\nGoal: ${sim.goalTitle || '(open-ended)'} (${sim.goalProgress || 'starting'})\nNow entering: Day ${sim.day}${sim.maxDays ? ' of ' + sim.maxDays : ''} ${currentPeriod()}\nLocations: ${locs}\n\nCast:\n${cast}\n\nSocial web: ${bonds}\nClues: ${clues}\n\nRecent events:\n${recent}`;
    const raw = await helper(sys, ask(input), { temperature: 0.85, json: true });
    const data = extractJson(raw);
    const beats = Array.isArray(data.beats) ? data.beats.filter(b => b && b.text).slice(0, 3) : [];
    for (const b of beats) {
      sim.rumors.push({
        day: fromNight ? Math.max(1, sim.day - 1) : sim.day,
        period: fromNight ? 'Overnight' : currentPeriod(),
        text: String(b.text).trim(),
        involved: Array.isArray(b.involved) ? b.involved.map(x => String(x).trim()).filter(Boolean) : []
      });
    }
    if (sim.rumors.length > 30) sim.rumors = sim.rumors.slice(-30);
    for (const b of (Array.isArray(data.bonds) ? data.bonds : [])) {
      if (b && b.a && b.b) upsertBond(b.a, b.b, { kind: b.kind || '', delta: Number(b.delta) || 0, note: b.note || '' });
    }
    for (const r of (Array.isArray(data.rels) ? data.rels : [])) {
      const n = r && typeof findNpc === 'function' ? findNpc(r.name) : null;
      if (!n) continue;
      const ns = ensureNpcSim(n);
      if (r.affinityDelta) ns.affinity = clampSim(ns.affinity + Number(r.affinityDelta), -50, 100);
      if (r.trustDelta) ns.trust = clampSim(ns.trust + Number(r.trustDelta), -50, 100);
      if (r.tensionDelta) ns.tension = clampSim(ns.tension + Number(r.tensionDelta), 0, 100);
      if (r.mood) ns.mood = String(r.mood).trim();
    }
    if (data.clue && data.clue.title) {
      upsertClue(data.clue.title, { status: data.clue.status || 'lead', suspect: data.clue.suspect || '', detail: data.clue.detail || '' });
    }
    if (data.goalProgress) sim.goalProgress = String(data.goalProgress).trim();
    for (const ov of (Array.isArray(data.overrides) ? data.overrides : [])) {
      const n = ov && typeof findNpc === 'function' ? findNpc(ov.name) : null;
      const loc = ov ? findLocation(ov.loc) : null;
      if (!n || !loc) continue;
      const ns = ensureNpcSim(n);
      const pIdx = typeof ov.period === 'number'
        ? clampSim(ov.period, 0, 3)
        : Math.max(0, PERIODS.findIndex(p => p.toLowerCase() === String(ov.period || 'morning').toLowerCase()));
      ns.overrideLoc = loc.id;
      ns.overrideKey = `${sim.day}:${pIdx}`;
    }
    resolveSchedules();
    if (fromNight) sim.lastNightDay = sim.day;
    sim.lastToast = beats.map(b => String(b.text).trim()).join(' • ');
    save();
    renderSim();
    if (typeof renderNpcs === 'function') renderNpcs();
    const label = fromNight ? `Day ${sim.day} Morning` : `Day ${sim.day} ${currentPeriod()}`;
    setStatus(beats.length ? `${label} — ${beats.length} off-screen update${beats.length > 1 ? 's' : ''}.` : `${label}.`);
  } catch (e) {
    setStatus('⚠ Night sim skipped: ' + e.message);
  } finally {
    busy(false);
  }
}

/* ---------- 1-Click AI World & Cast Builder ---------- */
async function generateSimWorld() {
  if (!apiKey) { setStatus('Add your Gemini API key in Setup first.'); return; }
  const idea = byId('simGenIdea')?.value.trim() || '';
  const theme = byId('simGenTheme')?.value || 'mystery';
  const maxDays = clampSim(byId('simGenDays')?.value ?? 14, 0, 365);
  const count = clampSim(byId('simGenCount')?.value ?? 6, 3, 12);
  const keepNpcs = !!byId('simGenKeep')?.checked;
  if (keepNpcs && !state.npcs.length) {
    setStatus('No existing characters to build around — add/import characters or uncheck "keep current characters".');
    return;
  }
  if (state.messages.length && !confirm('Start a freshly generated Calendar Sim? Current chat, summary, and memory vault will be replaced (API key and system prompt template are kept).')) return;

  busy(true);
  setStatus('Generating world, locations, schedules, and cast…');
  try {
    const taken = keepNpcs ? state.npcs.map(n => `${n.name} (${String(n.personality || '').slice(0, 80)})`).join('; ') : '';
    const sys = `You design a complete Calendar & Life/Mystery Sim world and cast in strict JSON and nothing else.
All characters must be consenting adults. Output valid JSON matching this schema:
{
  "title": "World Title",
  "narratorName": "World Name",
  "userName": "You",
  "userDesc": "Who the player character is in this setting",
  "userLook": "Concrete visual description of the player character",
  "style": "Narration style guidance (2nd person present tense, distinct character voices)",
  "imageStyle": "anime illustration, detailed, atmospheric lighting",
  "scenario": "Setting, premise, daily rhythm, and stakes",
  "greeting": "Opening scene at locations[0] introducing 1-2 characters present there, wrapping spoken dialogue in <say who=\"Name\">\"Line.\"</say>",
  "goalTitle": "Main mystery or goal over the calendar",
  "goalProgress": "Initial opening situation",
  "locations": [
    { "id": "slug-id", "name": "Location Name", "desc": "1-sentence atmosphere", "dress": "typical attire worn here", "openPeriods": [0, 1, 2, 3] }
  ],
  "lore": [
    { "title": "World Rule or Lore", "keys": ["keyword1", "keyword2"], "pinned": false, "content": "Details" }
  ],
  "npcs": [
    {
      "name": "Full Name",
      "aliases": ["ShortName"],
      "color": "#rrggbb",
      "appearance": "concrete visual details an image generator can draw",
      "personality": "temperament, speech style, motives",
      "history": "background and relation to the setting",
      "status": "initial situation",
      "mood": "one-word",
      "secret": "hidden motive, clue, or personal secret for the GM",
      "schedule": ["locId0", "locId1", "locId2", "locId3"]
    }
  ],
  "bonds": [
    { "a": "NameA", "b": "NameB", "kind": "rivalry|friendship|alliance|crush|secret", "score": -20, "note": "short reason" }
  ],
  "clues": [
    { "title": "Opening Lead", "status": "lead", "suspect": "", "detail": "what is already known" }
  ]
}
Include 5-6 distinct locations. Each NPC schedule must contain 4 valid location IDs (Morning, Afternoon, Evening, Night). Give each NPC a readable bright hex color on dark background.`;
    const req = keepNpcs
      ? `Theme: ${theme}. Duration: ${maxDays || 'open-ended'} days. Premise: ${idea || 'A cozy, high-intrigue social and mystery sim.'}\nBuild the locations, lore, goal, bonds, clues, opening scene, and a schedule + mood + GM secret for each of these existing characters (keep their names exact in "npcs"): ${taken}`
      : `Theme: ${theme}. Duration: ${maxDays || 'open-ended'} days. Cast size: ${count} distinct adult characters. Premise: ${idea || 'Create an evocative small-cast mystery or slice-of-life sim.'}`;
    const raw = await gemini(sys, ask(req), { temperature: 0.9, json: true });
    const d = extractJson(raw);

    const rawLocs = Array.isArray(d.locations) && d.locations.length ? d.locations : [];
    const seenIds = new Set();
    const locations = rawLocs.map((l, i) => {
      let id = slugId(l.id || l.name || ('loc-' + (i + 1)));
      if (seenIds.has(id)) id = `${id}-${i + 1}`;
      seenIds.add(id);
      return {
        id,
        name: String(l.name || `Location ${i + 1}`).trim(),
        desc: lines(l.desc),
        dress: String(l.dress || '').trim(),
        openPeriods: Array.isArray(l.openPeriods) && l.openPeriods.length ? l.openPeriods.map(Number).filter(p => p >= 0 && p <= 3) : [0, 1, 2, 3]
      };
    });

    state.scenarioId = '';
    if (d.userName) state.userName = String(d.userName).trim();
    if (d.userDesc) state.userDesc = lines(d.userDesc);
    if (d.userLook) state.userLook = lines(d.userLook);
    if (d.narratorName || d.title) state.narrator.name = String(d.narratorName || d.title).trim();
    if (d.style) state.narrator.style = lines(d.style);
    if (d.imageStyle) state.imageStyle = String(d.imageStyle).trim();
    state.narrator.scenario = lines(d.scenario);
    state.narrator.greeting = lines(d.greeting);
    state.lore = (Array.isArray(d.lore) ? d.lore : []).map(e => ({
      title: String(e.title || 'Lore').trim(),
      keys: Array.isArray(e.keys) ? e.keys.map(x => String(x).trim()).filter(Boolean) : [],
      pinned: !!e.pinned,
      enabled: true,
      content: lines(e.content)
    }));
    state.messages = [];
    state.summary = '';
    state.summarizedUpTo = 0;
    state.vault = [];
    state.lastScene = '';
    if (byId('scene')) byId('scene').innerHTML = '';
    if (byId('sceneWrap')) byId('sceneWrap').hidden = true;

    const genNpcs = Array.isArray(d.npcs) ? d.npcs : [];
    if (keepNpcs) {
      for (const n of state.npcs) {
        const match = genNpcs.find(x => x && x.name && (x.name.toLowerCase() === n.name.toLowerCase() || (n.aliases || []).some(a => a.toLowerCase() === x.name.toLowerCase())));
        const ns = Object.assign(blankNpcSim(), n.sim || {}, { affinity: 0, trust: 0, tension: 0, overrideLoc: '', overrideKey: '' });
        if (match) {
          if (match.mood) ns.mood = String(match.mood).trim();
          if (match.secret) ns.secret = lines(match.secret);
          if (Array.isArray(match.schedule)) ns.schedule = [0, 1, 2, 3].map(idx => String(match.schedule[idx] || '').trim());
        }
        n.sim = ns;
      }
    } else {
      state.npcs = [];
      for (const x of genNpcs) {
        if (!x || !x.name) continue;
        const n = Object.assign(blankNpc(String(x.name).trim()), {
          aliases: Array.isArray(x.aliases) ? x.aliases.map(s => String(s).trim()).filter(Boolean) : [],
          color: validColor(x.color) || nextColor(),
          pinned: false,
          locked: false
        });
        FIELDS.forEach(f => { n[f] = lines(x[f]); });
        n.sim = Object.assign(blankNpcSim(), {
          mood: String(x.mood || '').trim(),
          secret: lines(x.secret),
          schedule: Array.isArray(x.schedule) ? [0, 1, 2, 3].map(idx => String(x.schedule[idx] || '').trim()) : ['', '', '', '']
        });
        state.npcs.push(n);
      }
    }

    const prevPrefs = { autoNightSim: state.sim.autoNightSim, sceneHints: state.sim.sceneHints };
    state.sim = Object.assign(defaultSim(), prevPrefs, {
      enabled: true,
      day: 1,
      maxDays,
      periodIdx: 0,
      locationId: locations[0]?.id || '',
      goalTitle: String(d.goalTitle || '').trim(),
      goalProgress: String(d.goalProgress || '').trim(),
      locations,
      bonds: [],
      clues: [],
      rumors: []
    });
    ensureSimDefaults();
    for (const b of (Array.isArray(d.bonds) ? d.bonds : [])) {
      if (b && b.a && b.b) upsertBond(b.a, b.b, { kind: b.kind || 'bond', setScore: Number(b.score) || 0, note: b.note || '' });
    }
    for (const c of (Array.isArray(d.clues) ? d.clues : [])) {
      if (c && c.title) upsertClue(c.title, { status: c.status || 'lead', suspect: c.suspect || '', detail: c.detail || '' });
    }

    if (typeof greet === 'function') greet();
    save();
    if (typeof bindFields === 'function') bindFields();
    if (typeof renderLore === 'function') renderLore();
    if (typeof renderNpcs === 'function') renderNpcs();
    if (typeof renderVault === 'function') renderVault();
    renderSim();
    if (typeof render === 'function') render();
    byId('drawer')?.classList.remove('open');
    setStatus(`Generated "${state.narrator.name}" (${state.sim.locations.length} locations, ${state.npcs.length} characters).`);
  } catch (e) {
    setStatus('⚠ Sim generation failed: ' + e.message);
  } finally {
    busy(false);
  }
}

/* ---------- Navigation & Rendering ---------- */
function openSimPanel(tab) {
  if (tab) simTab = tab;
  const p = byId('simPanel');
  if (!p) return;
  p.classList.add('open');
  renderSimPanel();
}
function closeSimPanel() {
  byId('simPanel')?.classList.remove('open');
}

function travelTo(locId, narrate = true) {
  const loc = findLocation(locId);
  if (!loc) return;
  state.sim.locationId = loc.id;
  save();
  renderSim();
  closeSimPanel();
  if (!narrate) {
    setStatus(`Moved to ${loc.name}.`);
    return;
  }
  const msg = `I head over to the ${loc.name}.`;
  if (!apiKey) {
    byId('input').value = msg;
    setStatus(`Moved to ${loc.name}. Add an API key to narrate.`);
    return;
  }
  state.messages.forEach(m => { delete m.prevNpcs; delete m.prevSim; });
  state.messages.push({ role: 'user', text: msg });
  save();
  if (typeof render === 'function') render();
  if (typeof reply === 'function') reply();
}

function syncSimDrawerControls() {
  const sim = state.sim || defaultSim();
  const tog = byId('simToggle');
  if (tog) tog.checked = !!sim.enabled;
  const cfgBox = byId('simDrawerOpts');
  if (cfgBox) cfgBox.hidden = !sim.enabled;
  const autoN = byId('simAutoNight');
  if (autoN) autoN.checked = sim.autoNightSim !== false;
  const hints = byId('simSceneHints');
  if (hints) hints.checked = sim.sceneHints !== false;
  const maxD = byId('simMaxDays');
  if (maxD && document.activeElement !== maxD) maxD.value = sim.maxDays ?? 14;
  const gT = byId('simGoalInput');
  if (gT && document.activeElement !== gT) gT.value = sim.goalTitle || '';
}

function renderSim() {
  const sim = state.sim || defaultSim();
  if (typeof portraitsIfCastChanged === 'function') setTimeout(portraitsIfCastChanged, 0);
  syncSimDrawerControls();
  const bar = byId('simBar');
  const toast = byId('simToast');
  if (!bar) return;
  if (!sim.enabled) {
    bar.hidden = true;
    if (toast) toast.hidden = true;
    closeSimPanel();
    return;
  }
  if (sim.locations.length && state.npcs.some(n => !n.sim || !n.sim.loc)) resolveSchedules();
  bar.hidden = false;
  const period = currentPeriod();
  byId('simDayBadge').textContent = `Day ${sim.day}${sim.maxDays ? '/' + sim.maxDays : ''} · ${period}`;
  const sel = byId('simLocSelect');
  if (sel) {
    sel.innerHTML = sim.locations.map(l => {
      const n = npcsAt(l.id).length;
      return `<option value="${esc(l.id)}">${escText(l.name)}${n ? ` (${n})` : ''}</option>`;
    }).join('');
    if (sim.locationId) sel.value = sim.locationId;
  }
  const here = simPresentNpcs();
  byId('simHere').innerHTML = here.length
    ? here.map(n => `<span style="color:${colorFor(n.name)}">${escText(n.name)}</span>`).join(', ')
    : '<span class="hint">nobody else here</span>';
  const nextBtn = byId('simNext');
  if (nextBtn) nextBtn.textContent = sim.periodIdx === 3 ? '🌙 End Day' : '⏭ Next';
  if (toast) {
    toast.hidden = !sim.lastToast;
    if (sim.lastToast) byId('simToastText').textContent = '🌙 ' + sim.lastToast;
  }
  if (byId('simPanel')?.classList.contains('open')) renderSimPanel();
}

function meterHtml(label, val, min, max, npcIdx, field) {
  const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
  return `<div class="meterRow"><small>${label}</small><div class="meterBar"><div class="meterFill" style="width:${pct}%"></div></div><input type="number" class="meterNum" min="${min}" max="${max}" value="${val}" data-sn="${npcIdx}" data-sf="${field}"></div>`;
}

function renderSimPanel() {
  const body = byId('simPanelBody');
  const sim = state.sim;
  if (!body || !sim) return;
  document.querySelectorAll('#simPanel [data-simtab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.simtab === simTab);
  });
  const period = currentPeriod();
  byId('simPanelTitle').textContent = `${state.narrator.name || 'World'} — Day ${sim.day}${sim.maxDays ? '/' + sim.maxDays : ''} · ${period}`;

  if (simTab === 'map') {
    const cards = sim.locations.map(l => {
      const active = l.id === sim.locationId;
      const people = npcsAt(l.id).map(n => {
        const mood = n.sim?.mood ? ` (${n.sim.mood})` : '';
        return `<span class="pill" style="border-color:${colorFor(n.name)};color:${colorFor(n.name)}">${escText(n.name)}${escText(mood)}</span>`;
      }).join('') || '<span class="hint">Empty right now</span>';
      return `<div class="locCard${active ? ' here' : ''}">
        <div class="row"><strong style="flex:1">${escText(l.name)}</strong>${active ? '<small class="hereTag">Here</small>' : ''}</div>
        ${l.desc ? `<div class="hint" style="margin-top:4px">${escText(l.desc)}</div>` : ''}
        ${l.dress ? `<div class="hint">Attire: ${escText(l.dress)}</div>` : ''}
        <div class="pillRow">${people}</div>
        <div class="row" style="margin-top:8px">
          <button class="primary mini" data-travel="${esc(l.id)}">Go &amp; narrate</button>
          <button class="mini" data-move="${esc(l.id)}">Move</button>
        </div>
      </div>`;
    }).join('');
    body.innerHTML = `<div class="row" style="margin-bottom:10px">
      <div style="flex:1">${sim.goalTitle ? `<strong>Goal:</strong> ${escText(sim.goalTitle)}${sim.goalProgress ? ' — <span class="hint">' + escText(sim.goalProgress) + '</span>' : ''}` : '<span class="hint">Open-ended schedule mode</span>'}</div>
      <button id="simPanelNext" class="mini">${sim.periodIdx === 3 ? '🌙 End Day' : '⏭ Next Block'}</button>
    </div>
    <div class="locGrid">${cards}</div>
    <details style="margin-top:12px"><summary class="hint">+ Add location</summary>
      <div class="genbox">
        <div class="row"><input id="newLocName" placeholder="Location name"><input id="newLocDress" placeholder="Typical attire (optional)"></div>
        <input id="newLocDesc" placeholder="Short atmosphere description" style="margin-top:6px">
        <button id="addLocBtn" class="mini" style="margin-top:6px">Add location</button>
      </div>
    </details>`;
    byId('simPanelNext').onclick = advancePeriod;
    byId('addLocBtn').onclick = () => {
      const name = byId('newLocName').value.trim();
      if (!name) return;
      let id = slugId(name);
      if (sim.locations.some(l => l.id === id)) id += '-' + (sim.locations.length + 1);
      sim.locations.push({ id, name, desc: byId('newLocDesc').value.trim(), dress: byId('newLocDress').value.trim(), openPeriods: [0, 1, 2, 3] });
      save(); renderSim();
    };
    body.querySelectorAll('[data-travel]').forEach(b => { b.onclick = () => travelTo(b.dataset.travel, true); });
    body.querySelectorAll('[data-move]').forEach(b => { b.onclick = () => travelTo(b.dataset.move, false); });
    return;
  }

  if (simTab === 'social') {
    const locOpts = sim.locations.map(l => `<option value="${esc(l.id)}">${escText(l.name)}</option>`).join('');
    const castHtml = state.npcs.map((n, i) => {
      const ns = ensureNpcSim(n);
      const curL = findLocation(ns.loc);
      const schedRows = PERIODS.map((pName, pIdx) => `<div><label>${pName}</label><select data-sn="${i}" data-sp="${pIdx}">${locOpts}</select></div>`).join('');
      return `<div class="simCard" style="border-left-color:${n.color}">
        <div class="row"><strong style="flex:1;color:${n.color}">${escText(n.name)}</strong><span class="hint">${escText(curL ? curL.name : '—')}</span></div>
        <div class="metersBox">
          ${meterHtml('Affinity', ns.affinity, -50, 100, i, 'affinity')}
          ${meterHtml('Trust', ns.trust, -50, 100, i, 'trust')}
          ${meterHtml('Tension', ns.tension, 0, 100, i, 'tension')}
        </div>
        <div class="row" style="margin-top:6px">
          <div style="flex:1"><label style="margin-top:0">Mood</label><input data-sn="${i}" data-sf="mood" value="${esc(ns.mood)}" placeholder="calm, curious, guarded..."></div>
        </div>
        <div class="schedGrid">${schedRows}</div>
        <details class="simSecret"><summary>GM Secret (spoiler)</summary><textarea data-sn="${i}" data-sf="secret" rows="2">${escText(ns.secret)}</textarea></details>
      </div>`;
    }).join('') || '<div class="hint">No characters yet.</div>';

    const bondsHtml = sim.bonds.map((b, i) => `<div class="simRowCard">
      <div class="row">
        <strong style="flex:1"><span style="color:${colorFor(b.a)}">${escText(b.a)}</span> ↔ <span style="color:${colorFor(b.b)}">${escText(b.b)}</span></strong>
        <input data-bi="${i}" data-bf="kind" value="${esc(b.kind)}" style="width:110px;flex:0 0 auto" placeholder="kind">
        <input type="number" min="-100" max="100" data-bi="${i}" data-bf="score" value="${b.score}" style="width:74px;flex:0 0 auto">
        <button class="mini" data-bdel="${i}">✕</button>
      </div>
      <input data-bi="${i}" data-bf="note" value="${esc(b.note)}" placeholder="Why they feel this way" style="margin-top:6px">
    </div>`).join('') || '<div class="hint">No NPC-to-NPC bonds recorded yet.</div>';

    const npcOpts = state.npcs.map(n => `<option value="${esc(n.name)}">${escText(n.name)}</option>`).join('');
    body.innerHTML = `<h3>Cast Relationships &amp; Schedules</h3>${castHtml}
      <h3 style="margin-top:16px">Social Web (NPC-to-NPC)</h3>${bondsHtml}
      ${state.npcs.length >= 2 ? `<div class="genbox"><div class="row">
        <select id="bondA">${npcOpts}</select><select id="bondB">${npcOpts}</select>
        <input id="bondKind" placeholder="rivalry / crush / alliance">
        <input id="bondScore" type="number" min="-100" max="100" value="10" style="width:74px;flex:0 0 auto">
      </div>
      <div class="row" style="margin-top:6px"><input id="bondNote" placeholder="Note"><button id="addBondBtn" class="mini">+ Add bond</button></div></div>` : ''}`;

    state.npcs.forEach((n, i) => {
      const ns = ensureNpcSim(n);
      for (let p = 0; p < 4; p++) {
        const sel = body.querySelector(`[data-sn="${i}"][data-sp="${p}"]`);
        if (sel && ns.schedule[p]) sel.value = ns.schedule[p];
      }
    });
    body.querySelectorAll('[data-sn]').forEach(el => {
      el.oninput = el.onchange = () => {
        const n = state.npcs[Number(el.dataset.sn)];
        if (!n) return;
        const ns = ensureNpcSim(n);
        if (el.dataset.sp !== undefined) {
          ns.schedule[Number(el.dataset.sp)] = el.value;
          resolveSchedules();
          save(); renderSim();
          return;
        }
        const f = el.dataset.sf;
        if (f === 'affinity' || f === 'trust') ns[f] = clampSim(el.value, -50, 100);
        else if (f === 'tension') ns[f] = clampSim(el.value, 0, 100);
        else ns[f] = el.value;
        if (f === 'affinity' || f === 'trust' || f === 'tension') {
          const min = Number(el.min), max = Number(el.max);
          const pct = Math.max(0, Math.min(100, ((ns[f] - min) / (max - min)) * 100));
          const fill = el.previousElementSibling?.firstElementChild;
          if (fill) fill.style.width = pct + '%';
        }
        save();
      };
    });
    body.querySelectorAll('[data-bi]').forEach(el => {
      el.oninput = el.onchange = () => {
        const b = sim.bonds[Number(el.dataset.bi)];
        if (!b) return;
        const f = el.dataset.bf;
        b[f] = f === 'score' ? clampSim(el.value, -100, 100) : el.value;
        save();
      };
    });
    body.querySelectorAll('[data-bdel]').forEach(btn => {
      btn.onclick = () => { sim.bonds.splice(Number(btn.dataset.bdel), 1); save(); renderSimPanel(); };
    });
    const addB = byId('addBondBtn');
    if (addB) addB.onclick = () => {
      upsertBond(byId('bondA').value, byId('bondB').value, {
        kind: byId('bondKind').value.trim() || 'bond',
        setScore: Number(byId('bondScore').value) || 0,
        note: byId('bondNote').value.trim()
      });
      save(); renderSimPanel();
    };
    return;
  }

  /* Board tab */
  const pctDay = sim.maxDays ? Math.min(100, Math.round((sim.day / sim.maxDays) * 100)) : 0;
  const cluesHtml = sim.clues.map((c, i) => `<div class="simRowCard">
    <div class="row">
      <input data-ci="${i}" data-cf="title" value="${esc(c.title)}">
      <select data-ci="${i}" data-cf="status" style="width:120px;flex:0 0 auto">
        <option value="lead"${c.status === 'lead' ? ' selected' : ''}>lead</option>
        <option value="confirmed"${c.status === 'confirmed' ? ' selected' : ''}>confirmed</option>
        <option value="solved"${c.status === 'solved' ? ' selected' : ''}>solved</option>
      </select>
      <button class="mini" data-cdel="${i}">✕</button>
    </div>
    <div class="row" style="margin-top:6px">
      <input data-ci="${i}" data-cf="suspect" value="${esc(c.suspect)}" placeholder="Related character / suspect">
      <small class="hint">Day ${c.dayFound}</small>
    </div>
    <textarea data-ci="${i}" data-cf="detail" rows="2" placeholder="Clue details" style="margin-top:6px">${escText(c.detail)}</textarea>
  </div>`).join('') || '<div class="hint">No clues logged yet.</div>';

  const rumorsHtml = sim.rumors.slice().reverse().map(r => `<div class="simRowCard"><small class="hint">Day ${r.day} · ${escText(r.period)}</small><div>${escText(r.text)}</div></div>`).join('') || '<div class="hint">No off-screen beats yet. Overnight drama generates automatically each night, or run one below.</div>';

  body.innerHTML = `<h3>Goal &amp; Timeline</h3>
    <div class="simRowCard">
      <div class="row">
        <div style="flex:2"><label style="margin-top:0">Main Goal / Mystery</label><input id="boardGoalTitle" value="${esc(sim.goalTitle)}" placeholder="e.g. Uncover the thief before Day 14"></div>
        <div style="flex:0 0 100px"><label style="margin-top:0">Total Days</label><input id="boardMaxDays" type="number" min="0" max="365" value="${sim.maxDays}"></div>
      </div>
      <label>Current Progress</label><input id="boardGoalProg" value="${esc(sim.goalProgress)}" placeholder="Latest status of the goal">
      ${sim.maxDays ? `<div class="meterRow" style="margin-top:8px"><small>Day ${sim.day}/${sim.maxDays}</small><div class="meterBar"><div class="meterFill" style="width:${pctDay}%"></div></div></div>` : ''}
    </div>
    <h3 style="margin-top:16px">Clue &amp; Lead Board</h3>
    ${cluesHtml}
    <div class="genbox">
      <div class="row"><input id="newClueTitle" placeholder="New clue or lead"><input id="newClueSuspect" placeholder="Suspect (optional)"></div>
      <div class="row" style="margin-top:6px"><input id="newClueDetail" placeholder="What was found"><button id="addClueBtn" class="mini">+ Add clue</button></div>
    </div>
    <div class="row" style="margin-top:16px"><h3 style="margin:0;flex:1">Off-Screen Rumor Log</h3><button id="simRunNight" class="mini">🌙 Run off-screen beat now</button></div>
    ${rumorsHtml}`;

  byId('boardGoalTitle').oninput = () => { sim.goalTitle = byId('boardGoalTitle').value; save(); syncSimDrawerControls(); };
  byId('boardMaxDays').oninput = () => {
    sim.maxDays = clampSim(byId('boardMaxDays').value, 0, 365);
    save();
    syncSimDrawerControls();
    const label = `Day ${sim.day}${sim.maxDays ? '/' + sim.maxDays : ''} · ${currentPeriod()}`;
    if (byId('simDayBadge')) byId('simDayBadge').textContent = label;
    if (byId('simPanelTitle')) byId('simPanelTitle').textContent = `${state.narrator.name || 'World'} — ${label}`;
  };
  byId('boardMaxDays').onchange = () => renderSim();
  byId('boardGoalProg').oninput = () => { sim.goalProgress = byId('boardGoalProg').value; save(); };
  body.querySelectorAll('[data-ci]').forEach(el => {
    el.oninput = el.onchange = () => {
      const c = sim.clues[Number(el.dataset.ci)];
      if (c) { c[el.dataset.cf] = el.value; save(); }
    };
  });
  body.querySelectorAll('[data-cdel]').forEach(btn => {
    btn.onclick = () => { sim.clues.splice(Number(btn.dataset.cdel), 1); save(); renderSimPanel(); };
  });
  byId('addClueBtn').onclick = () => {
    const t = byId('newClueTitle').value.trim();
    if (!t) return;
    upsertClue(t, { suspect: byId('newClueSuspect').value.trim(), detail: byId('newClueDetail').value.trim() });
    save(); renderSimPanel();
  };
  byId('simRunNight').onclick = () => runNightSim(false);
}

function initSimEvents() {
  const tog = byId('simToggle');
  if (tog) tog.onchange = () => {
    state.sim.enabled = tog.checked;
    if (state.sim.enabled) ensureSimDefaults();
    save();
    renderSim();
    if (typeof renderNpcs === 'function') renderNpcs();
  };
  const autoN = byId('simAutoNight');
  if (autoN) autoN.onchange = () => { state.sim.autoNightSim = autoN.checked; save(); };
  const hints = byId('simSceneHints');
  if (hints) hints.onchange = () => { state.sim.sceneHints = hints.checked; save(); };
  const maxD = byId('simMaxDays');
  if (maxD) maxD.oninput = () => { state.sim.maxDays = clampSim(maxD.value, 0, 365); save(); renderSim(); };
  const gT = byId('simGoalInput');
  if (gT) gT.oninput = () => { state.sim.goalTitle = gT.value; save(); };
  const genBtn = byId('simGenBtn');
  if (genBtn) genBtn.onclick = generateSimWorld;

  const locSel = byId('simLocSelect');
  if (locSel) locSel.onchange = () => travelTo(locSel.value, false);
  const nextBtn = byId('simNext');
  if (nextBtn) nextBtn.onclick = advancePeriod;
  const openBtn = byId('simOpenPanel');
  if (openBtn) openBtn.onclick = () => openSimPanel();
  const closeBtn = byId('simClosePanel');
  if (closeBtn) closeBtn.onclick = closeSimPanel;
  const tOpen = byId('simToastOpen');
  if (tOpen) tOpen.onclick = () => openSimPanel('board');
  const tClose = byId('simToastClose');
  if (tClose) tClose.onclick = () => { state.sim.lastToast = ''; save(); renderSim(); };
  document.querySelectorAll('#simPanel [data-simtab]').forEach(btn => {
    btn.onclick = () => { simTab = btn.dataset.simtab; renderSimPanel(); };
  });
}
