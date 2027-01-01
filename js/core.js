const byId = id => document.getElementById(id);
const QUOTE = String.fromCharCode(34);
const API_BASE = 'https:' + '/' + '/generativelanguage.googleapis.com/v1beta/models';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = x => JSON.parse(JSON.stringify(x));
const KEY_STORE = 'tl_key', KIT_PASS_STORE = 'tl_kit_pass', STATE_STORE = 'tl_state';
const KIT_DEFAULT_URL = 'https:' + '/' + '/hollowmere-sync.anetherin.workers.dev/kit/v1/';
const FIELDS = ['appearance', 'personality', 'history', 'status'];
const PORTRAIT_FACES = ['plain', 'smile', 'happy', 'flustered', 'annoyed', 'sad', 'surprised', 'blush', 'worried', 'stern', 'crying', 'tired', 'flirty', 'smug', 'kiss', 'breathless', 'climax'];
const PORTRAIT_DRESS = ['dressed', 'under', 'nude'];
const PORTRAIT_MESS = ['face', 'chest', 'thighs'];
const PERIODS = ['Morning', 'Afternoon', 'Evening', 'Night'];
const PERIOD_LIGHT = {
  Morning: 'crisp morning sunlight, soft golden shadows',
  Afternoon: 'bright afternoon light, clear atmosphere',
  Evening: 'golden-hour sunset lighting, warm amber glow',
  Night: 'nighttime lighting, soft lamps and moonlight'
};
const PALETTE = ['#e07a5f', '#81b29a', '#f2cc8f', '#9fb4ff', '#d291bc', '#6ec6ca', '#c3a6ff', '#f4a259', '#a3c94f', '#ffd166', '#7fd8be', '#ff9e7d'];
const cap = s => s[0].toUpperCase() + s.slice(1);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Default texts live in data/prompts.json (window.TH_DATA.prompts). */
const TXT = (window.TH_DATA || {}).prompts || {};
const lines = v => Array.isArray(v) ? v.join("\n") : String(v || "");
const DEFAULT_STYLE = lines(TXT.style);
const DEFAULT_SCENE_RULES = lines(TXT.sceneRules);
const DEFAULT_TEMPLATE = lines(TXT.systemTemplate);

function defaultSim() {
  return {
    enabled: false,
    day: 1,
    maxDays: 14,
    periodIdx: 0,
    locationId: '',
    goalTitle: '',
    goalProgress: '',
    locations: [],    /* [{ id, name, desc, dress, openPeriods: [0,1,2,3] }] */
    bonds: [],        /* [{ a, b, kind, score, note }] score -100..100 */
    clues: [],        /* [{ id, title, detail, status: 'lead'|'confirmed'|'solved', dayFound, suspect }] */
    rumors: [],       /* [{ day, period, text, involved: [] }] */
    lastNightDay: 0,
    lastToast: '',
    autoNightSim: true,
    sceneHints: true
  };
}
function blankNpcSim() {
  return { affinity: 0, trust: 0, tension: 0, mood: '', secret: '', schedule: ['', '', '', ''], loc: '', overrideLoc: '', overrideKey: '' };
}

function blankNpcPortrait() {
  return { key: '', face: 'plain', dress: 'dressed', blush: null, wearing: '', wear: null, spec: null, mess: [] };
}
function normalizeNpcPortrait(raw) {
  const p = Object.assign(blankNpcPortrait(), (raw && typeof raw === 'object') ? raw : {});
  p.key = String(p.key || '').trim();
  p.face = PORTRAIT_FACES.includes(p.face) ? p.face : 'plain';
  p.dress = PORTRAIT_DRESS.includes(p.dress) ? p.dress : 'dressed';
  p.blush = (p.blush === null || p.blush === undefined || p.blush === '') ? null : Math.max(0, Math.min(1, Number(p.blush) || 0));
  p.wearing = String(p.wearing || '').trim();
  p.wear = Array.isArray(p.wear) ? p.wear.filter(w => w && w.item).map(w => ({ item: String(w.item), color: String(w.color || '#8a8a8a'), stay: w.stay ? String(w.stay) : 'dressed' })) : null;
  p.spec = (p.spec && typeof p.spec === 'object' && p.spec.build) ? clone(p.spec) : null;
  p.mess = Array.isArray(p.mess) ? p.mess.filter(x => PORTRAIT_MESS.includes(x)) : [];
  return p;
}
const defaults = () => ({
  v: 6,
  model: 'gemini-flash-latest',
  helperModel: 'gemini-flash-lite-latest', /* summaries, memory notes, image prompt rewrites; blank = the main model */
  scenarioId: '',
  userName: 'You', userColor: '#9fd3ff', userDesc: '', userLook: '',
  narrator: { name: 'Narrator', color: '#ff8fa3', style: DEFAULT_STYLE, scenario: '', greeting: '' },
  imageStyle: 'anime illustration, detailed, soft lighting',
  systemTemplate: DEFAULT_TEMPLATE,
  lore: [],
  sim: defaultSim(),
  messages: [], summary: '', summarizedUpTo: 0, vault: [],
  npcs: [], lastScene: '',
  cfg: { keepRecent: 16, compactAt: 36, sayTags: true, npcTags: true, sceneTags: true, portraitTags: false, autoImage: false, autoPortraits: true, kitUrl: KIT_DEFAULT_URL, imgRes: '768x512', imgCount: '2', sceneRules: DEFAULT_SCENE_RULES, lanternUrl: 'https:' + '/' + '/penchant-lantern.pages.dev/', lanternResidents: false,
    recall: true, recallK: 3, recallMin: 1 }
});

function validColor(c) {
  c = String(c || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + [...c.slice(1)].map(x => x + x).join('');
  return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : '';
}
function nextColor(s = state) {
  const used = new Set([s.narrator.color, s.userColor, ...s.npcs.map(n => n.color)].map(c => String(c || '').toLowerCase()));
  return PALETTE.find(c => !used.has(c)) || PALETTE[s.npcs.length % PALETTE.length];
}
function blankNpc(name) {
  const n = { name: name || 'New character', aliases: [], color: '', pinned: false, locked: false, pending: null, sim: blankNpcSim(), portrait: blankNpcPortrait() };
  FIELDS.forEach(f => n[f] = '');
  return n;
}
function blankLore(title) {
  return { title: title || 'New entry', keys: [], pinned: false, enabled: true, content: '' };
}
function swipeOf(m) {
  return { text: m.text || '', notes: m.notes || [], scene: m.scene || '', updates: [], simUpdates: [], portraitUpdates: [] };
}

function migrate(raw) {
  raw = raw || {};
  const s = Object.assign(defaults(), raw);
  if (raw.char) { /* earlier versions had a main character with a persona */
    const c = raw.char;
    s.narrator = Object.assign(defaults().narrator, { color: c.color || '#ff8fa3', scenario: c.scenario || '', greeting: c.greeting || '' });
    if (c.imageStyle) s.imageStyle = c.imageStyle;
    s.npcs = s.npcs || [];
    if (c.name && c.name !== 'Narrator') s.npcs.unshift(Object.assign(blankNpc(c.name), { personality: c.persona || '', pinned: true }));
    delete s.char;
    if (String(s.systemTemplate).includes('You voice {{char}} and every other character')) s.systemTemplate = DEFAULT_TEMPLATE;
  }
  s.narrator = Object.assign(defaults().narrator, s.narrator);
  s.cfg = Object.assign(defaults().cfg, s.cfg);
  /* Portraits: the kit comes through hollowmere-sync (Layer Lines itself sits behind Cloudflare Access, so a page can't
     fetch it directly). Saves from the first portrait build had a blank URL and auto refresh off. */
  if (!String(s.cfg.kitUrl || '').trim() || /layer-lines\.anetherin\.workers\.dev/i.test(s.cfg.kitUrl)) s.cfg.kitUrl = KIT_DEFAULT_URL;
  if (!s.cfg.portraitsV) { s.cfg.autoPortraits = true; s.cfg.portraitsV = 1; }
  /* penchant-lantern moved from GitHub Pages to Cloudflare Pages */
  if (/anetherin\.github\.io\/penchant-lantern/i.test(String(s.cfg.lanternUrl || ''))) s.cfg.lanternUrl = defaults().cfg.lanternUrl;
  if (raw && raw.v && raw.v < 5 && !String(s.systemTemplate).includes('{{lore}}') && String(s.systemTemplate).includes('{{scenario}}')) {
    s.systemTemplate = String(s.systemTemplate).replace('{{scenario}}', '{{scenario}}\n\n## World & Lore\n{{lore}}');
  }
  if (raw && raw.v && raw.v < 6 && !String(s.systemTemplate).includes('{{sim}}') && String(s.systemTemplate).includes('{{lore}}')) {
    s.systemTemplate = String(s.systemTemplate).replace('{{lore}}', '{{lore}}\n\n{{sim}}');
  }
  s.scenarioId = String(s.scenarioId || '');
  s.lore = (s.lore || []).map(e => ({
    title: e.title || 'Untitled',
    keys: Array.isArray(e.keys) ? e.keys.map(x => String(x).trim()).filter(Boolean) : String(e.keys || '').split(',').map(x => x.trim()).filter(Boolean),
    pinned: !!e.pinned,
    enabled: e.enabled !== false,
    content: lines(e.content)
  }));
  const simDef = defaultSim();
  const rawSim = (raw && raw.sim && typeof raw.sim === 'object') ? raw.sim : {};
  const sim = Object.assign(simDef, rawSim);
  sim.enabled = !!sim.enabled;
  sim.day = Math.max(1, Math.round(Number(sim.day) || 1));
  sim.maxDays = sim.maxDays == null ? 14 : Math.max(0, Math.round(Number(sim.maxDays) || 0));
  sim.periodIdx = Math.max(0, Math.min(3, Math.round(Number(sim.periodIdx) || 0)));
  sim.locationId = String(sim.locationId || '');
  sim.goalTitle = lines(sim.goalTitle);
  sim.goalProgress = lines(sim.goalProgress);
  sim.locations = Array.isArray(sim.locations) ? sim.locations.filter(Boolean).map((l, i) => ({
    id: String(l.id || ('loc-' + (i + 1))).trim(),
    name: String(l.name || 'Location').trim(),
    desc: lines(l.desc),
    dress: String(l.dress || '').trim(),
    openPeriods: Array.isArray(l.openPeriods) && l.openPeriods.length
      ? l.openPeriods.map(Number).filter(p => p >= 0 && p <= 3)
      : [0, 1, 2, 3]
  })) : [];
  sim.bonds = Array.isArray(sim.bonds) ? sim.bonds.filter(b => b && b.a && b.b).map(b => ({
    a: String(b.a).trim(),
    b: String(b.b).trim(),
    kind: String(b.kind || 'bond').trim(),
    score: Math.max(-100, Math.min(100, Math.round(Number(b.score) || 0))),
    note: String(b.note || '').trim()
  })) : [];
  sim.clues = Array.isArray(sim.clues) ? sim.clues.filter(c => c && c.title).map((c, i) => ({
    id: String(c.id || ('clue-' + (i + 1))).trim(),
    title: String(c.title).trim(),
    detail: lines(c.detail),
    status: ['lead', 'confirmed', 'solved'].includes(c.status) ? c.status : 'lead',
    dayFound: Math.max(1, Math.round(Number(c.dayFound) || 1)),
    suspect: String(c.suspect || '').trim()
  })) : [];
  sim.rumors = Array.isArray(sim.rumors) ? sim.rumors.filter(r => r && r.text).map(r => ({
    day: Math.max(1, Math.round(Number(r.day) || 1)),
    period: String(r.period || 'Night'),
    text: String(r.text).trim(),
    involved: Array.isArray(r.involved) ? r.involved.map(x => String(x).trim()).filter(Boolean) : []
  })) : [];
  sim.lastNightDay = Math.max(0, Math.round(Number(sim.lastNightDay) || 0));
  sim.lastToast = String(sim.lastToast || '');
  sim.autoNightSim = rawSim.autoNightSim !== false;
  sim.sceneHints = rawSim.sceneHints !== false;
  s.sim = sim;

  s.npcs = (s.npcs || []).map(n => {
    const o = Object.assign(blankNpc(n.name || 'Unnamed'), { aliases: n.aliases || [], color: validColor(n.color), pinned: !!n.pinned, locked: !!n.locked, pending: n.pending || null });
    if (n.source) o.source = n.source; /* e.g. 'lantern:hinata' for characters imported from Hollowmere Nights */
    FIELDS.forEach(f => o[f] = n[f] || '');
    if (n.notes && !o.history) o.history = n.notes;
    const ns = (n.sim && typeof n.sim === 'object') ? n.sim : {};
    const nsim = Object.assign(blankNpcSim(), ns);
    nsim.affinity = Math.max(-50, Math.min(100, Math.round(Number(nsim.affinity) || 0)));
    nsim.trust = Math.max(-50, Math.min(100, Math.round(Number(nsim.trust) || 0)));
    nsim.tension = Math.max(0, Math.min(100, Math.round(Number(nsim.tension) || 0)));
    nsim.mood = String(nsim.mood || '').trim();
    nsim.secret = lines(nsim.secret);
    const sched = Array.isArray(nsim.schedule) ? nsim.schedule : [];
    nsim.schedule = [0, 1, 2, 3].map(idx => String(sched[idx] || '').trim());
    nsim.loc = String(nsim.loc || '').trim();
    nsim.overrideLoc = String(nsim.overrideLoc || '').trim();
    nsim.overrideKey = String(nsim.overrideKey || '').trim();
    o.sim = nsim;
    o.portrait = normalizeNpcPortrait(n.portrait);
    return o;
  });
  s.npcs.forEach(n => { if (!n.color) n.color = nextColor(s); });
  s.messages = (s.messages || []).map(m => {
    if (m.role === 'model' && !m.swipes) { m.swipes = [swipeOf(m)]; m.swipeIdx = 0; }
    if (m.role === 'model' && m.swipes) m.swipes.forEach(sw => {
      if (!sw.simUpdates) sw.simUpdates = [];
      if (!sw.portraitUpdates) sw.portraitUpdates = [];
    });
    return m;
  });
  delete s.cfg.sceneBy; delete s.cfg.sceneEvery; /* briefly had helper-written image prompts */
  s.vault = Array.isArray(s.vault) ? s.vault.filter(v => v && v.text) : [];
  s.v = 6;
  return s;
}

let state;
try { state = migrate(JSON.parse(localStorage.getItem(STATE_STORE) || '{}')); } catch (e) { state = migrate({}); }
let apiKey = '';
try { apiKey = localStorage.getItem(KEY_STORE) || ''; } catch (e) {}
let kitPass = '';
try { kitPass = localStorage.getItem(KIT_PASS_STORE) || ''; } catch (e) {}

function save() {
  try { localStorage.setItem(STATE_STORE, JSON.stringify(state)); }
  catch (e) { setStatus('Could not save — browser storage is blocked. Use Export.'); }
}
function setStatus(t) { byId('status').textContent = t; }
function busy(b) { ['send', 'regen', 'imgGen', 'imgRewrite', 'compactNow', 'genNpc', 'simNext', 'simRunNight', 'simGenBtn', 'kitTestBtn', 'portraitRefresh'].forEach(id => { const el = byId(id); if (el) el.disabled = b; }); }
function escText(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function esc(s) { return escText(s).split(QUOTE).join('&quot;'); }
const ask = text => [{ role: 'user', parts: [{ text }] }];
