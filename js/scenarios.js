/* ---------- Starter scenarios & lorebook presets ---------- */
const SCENARIOS = Array.isArray((window.TH_DATA || {}).scenarios) ? window.TH_DATA.scenarios : [];

const findScenario = id => SCENARIOS.find(s => s.id === id) || null;
const activeScenario = () => findScenario(state.scenarioId);

function renderScenarios(syncSelect = false) {
  const sel = byId('scenarioSelect');
  const startSel = byId('scenarioStartSelect');
  if (!sel) return;
  if (!SCENARIOS.length) {
    sel.innerHTML = '<option value="">(no scenarios available)</option>';
    if (startSel) { startSel.innerHTML = ''; startSel.hidden = true; }
    byId('scenarioApply').disabled = true;
    byId('scenarioImportPack').hidden = true;
    byId('scenarioInfo').textContent = '';
    return;
  }
  if (!sel.options.length) {
    sel.innerHTML = SCENARIOS.map(s => `<option value="${esc(s.id)}">${escText(s.title)}</option>`).join('');
    sel.value = findScenario(state.scenarioId) ? state.scenarioId : SCENARIOS[0].id;
  } else if (syncSelect && findScenario(state.scenarioId)) {
    sel.value = state.scenarioId;
  }
  const sc = findScenario(sel.value) || SCENARIOS[0];
  if (startSel) {
    const starts = Array.isArray(sc.starts) ? sc.starts : [];
    if (starts.length > 1) {
      const prevStart = startSel.dataset.scenarioId === sc.id ? startSel.value : '';
      startSel.innerHTML = starts.map(st => `<option value="${esc(st.id)}">${escText(st.label || st.id)}</option>`).join('');
      startSel.dataset.scenarioId = sc.id;
      startSel.value = starts.some(st => st.id === prevStart) ? prevStart : starts[0].id;
      startSel.hidden = false;
    } else {
      startSel.innerHTML = '';
      startSel.dataset.scenarioId = sc.id;
      startSel.hidden = true;
    }
  }
  byId('scenarioApply').disabled = false;
  const packBtn = byId('scenarioImportPack');
  if (sc.pack) {
    packBtn.textContent = `Import ${sc.packLabel || sc.pack} from Lantern`;
    packBtn.hidden = false;
  } else {
    packBtn.hidden = true;
  }
  const start = Array.isArray(sc.starts) && sc.starts.length && startSel && !startSel.hidden
    ? (sc.starts.find(st => st.id === startSel.value) || sc.starts[0])
    : null;
  const loreN = (sc.lore || []).length;
  const npcN = ((start && start.extraNpcs) || sc.extraNpcs || []).length;
  const parts = [start && start.tagline ? start.tagline : sc.tagline];
  if (sc.sim && sc.sim.enabled) parts.push(`Calendar Sim (${sc.sim.maxDays ? sc.sim.maxDays + 'd, ' : ''}${(sc.sim.locations || []).length} locations)`);
  parts.push(`${loreN} lore entr${loreN === 1 ? 'y' : 'ies'}`, `${npcN} starter NPC${npcN === 1 ? '' : 's'}`);
  if (Array.isArray(sc.starts) && sc.starts.length > 1) parts.push(`${sc.starts.length} starting points`);
  if (sc.pack) parts.push(`linked Lantern pack: ${sc.packLabel || sc.pack}`);
  byId('scenarioInfo').textContent = parts.filter(Boolean).join(' · ');
  const nativeWrap = byId('lanternNativeWrap');
  if (nativeWrap) nativeWrap.hidden = !activeScenario();
}

function applyScenario(id, startId = '') {
  const sc = findScenario(id);
  if (!sc) return;
  const start = Array.isArray(sc.starts) && sc.starts.length
    ? (sc.starts.find(st => st.id === startId) || sc.starts[0])
    : null;
  if (state.messages.length && !confirm(`Start "${sc.title}"${start && start.label ? ` — ${start.label}` : ''}? Current chat, summary, lorebook and characters will be replaced (API key and system prompt template are kept).`)) return;
  const prev = activeScenario();
  state.scenarioId = sc.id;
  if (sc.userName) state.userName = sc.userName;
  else if (prev && prev.userName && state.userName === prev.userName) state.userName = defaults().userName;
  state.userDesc = lines(sc.userDesc);
  state.userLook = lines(sc.userLook);
  if (sc.narratorName) state.narrator.name = sc.narratorName;
  if (sc.style) state.narrator.style = lines(sc.style);
  state.narrator.scenario = lines((start && start.scenario) || sc.scenario);
  state.narrator.greeting = lines((start && start.greeting) || sc.greeting);
  if (sc.imageStyle) state.imageStyle = sc.imageStyle;
  const pinSet = new Set((start && Array.isArray(start.pinLoreTitles)) ? start.pinLoreTitles : []);
  state.lore = (sc.lore || []).map(e => ({
    title: e.title || 'Untitled',
    keys: (e.keys || []).slice(),
    pinned: !!e.pinned || pinSet.has(e.title),
    enabled: e.enabled !== false,
    content: lines(e.content)
  }));
  state.messages = [];
  state.summary = '';
  state.summarizedUpTo = 0;
  state.vault = [];
  state.lastScene = '';
  byId('scene').innerHTML = '';
  byId('sceneWrap').hidden = true;
  if (sc.sim) {
    const prevAuto = state.sim ? state.sim.autoNightSim : true;
    const prevHints = state.sim ? state.sim.sceneHints : true;
    state.sim = Object.assign(defaultSim(), { autoNightSim: prevAuto, sceneHints: prevHints }, clone(sc.sim), {
      enabled: true,
      day: Math.max(1, Number(sc.sim.day) || 1),
      periodIdx: Math.max(0, Math.min(3, Number(sc.sim.periodIdx) || 0)),
      goalTitle: lines(sc.sim.goalTitle),
      goalProgress: lines(sc.sim.goalProgress),
      locations: (sc.sim.locations || []).map((l, idx) => ({
        id: String(l.id || ('loc-' + (idx + 1))).trim(),
        name: String(l.name || 'Location').trim(),
        desc: lines(l.desc),
        dress: String(l.dress || '').trim(),
        openPeriods: Array.isArray(l.openPeriods) && l.openPeriods.length ? l.openPeriods.map(Number) : [0, 1, 2, 3]
      })),
      bonds: (sc.sim.bonds || []).map(b => ({
        a: String(b.a || '').trim(),
        b: String(b.b || '').trim(),
        kind: String(b.kind || 'bond').trim(),
        score: Number(b.score) || 0,
        note: String(b.note || '').trim()
      })),
      clues: (sc.sim.clues || []).map((c, idx) => ({
        id: String(c.id || ('clue-' + (idx + 1))).trim(),
        title: String(c.title || 'Lead').trim(),
        detail: lines(c.detail),
        status: c.status || 'lead',
        dayFound: Number(c.dayFound) || 1,
        suspect: String(c.suspect || '').trim()
      })),
      rumors: []
    });
  } else {
    state.sim = defaultSim();
  }
  state.npcs = [];
  for (const x of ((start && start.extraNpcs) || sc.extraNpcs || [])) {
    const n = Object.assign(blankNpc(x.name), {
      aliases: (x.aliases || []).slice(),
      color: validColor(x.color) || nextColor(),
      pinned: !!x.pinned,
      locked: !!x.locked,
      source: x.source || `scenario:${sc.id}:${x.key || x.name.toLowerCase()}`
    });
    FIELDS.forEach(f => { n[f] = lines(x[f]); });
    if (x.sim) {
      n.sim = Object.assign(blankNpcSim(), clone(x.sim));
      if (x.sim.secret !== undefined) n.sim.secret = lines(x.sim.secret);
      if (!Array.isArray(n.sim.schedule)) n.sim.schedule = ['', '', '', ''];
    }
    state.npcs.push(n);
  }
  if (state.sim.enabled && typeof ensureSimDefaults === 'function') ensureSimDefaults();
  greet();
  save();
  bindFields();
  renderScenarios(true);
  renderLore();
  renderNpcs();
  if (typeof renderVault === 'function') renderVault();
  if (typeof renderSim === 'function') renderSim();
  render();
  setStatus(`Loaded "${sc.title}".${sc.pack ? ` Click "Import ${sc.packLabel || sc.pack} from Lantern" to add the full cast.` : ''}`);
}
