/* ---------- Starter scenarios & lorebook presets ---------- */
const SCENARIOS = Array.isArray((window.TH_DATA || {}).scenarios) ? window.TH_DATA.scenarios : [];

const findScenario = id => SCENARIOS.find(s => s.id === id) || null;
const activeScenario = () => findScenario(state.scenarioId);

function renderScenarios(syncSelect = false) {
  const sel = byId('scenarioSelect');
  if (!sel) return;
  if (!SCENARIOS.length) {
    sel.innerHTML = '<option value="">(no scenarios available)</option>';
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
  byId('scenarioApply').disabled = false;
  const packBtn = byId('scenarioImportPack');
  if (sc.pack) {
    packBtn.textContent = `Import ${sc.packLabel || sc.pack} from Lantern`;
    packBtn.hidden = false;
  } else {
    packBtn.hidden = true;
  }
  const loreN = (sc.lore || []).length;
  const npcN = (sc.extraNpcs || []).length;
  const parts = [sc.tagline, `${loreN} lore entr${loreN === 1 ? 'y' : 'ies'}`, `${npcN} starter NPC${npcN === 1 ? '' : 's'}`];
  if (sc.pack) parts.push(`linked Lantern pack: ${sc.packLabel || sc.pack}`);
  byId('scenarioInfo').textContent = parts.filter(Boolean).join(' · ');
  const nativeWrap = byId('lanternNativeWrap');
  if (nativeWrap) nativeWrap.hidden = !activeScenario();
}

function applyScenario(id) {
  const sc = findScenario(id);
  if (!sc) return;
  if (state.messages.length && !confirm(`Start "${sc.title}"? Current chat, summary, lorebook and characters will be replaced (API key and system prompt template are kept).`)) return;
  const prev = activeScenario();
  state.scenarioId = sc.id;
  if (sc.userName) state.userName = sc.userName;
  else if (prev && prev.userName && state.userName === prev.userName) state.userName = defaults().userName;
  state.userDesc = lines(sc.userDesc);
  state.userLook = lines(sc.userLook);
  if (sc.narratorName) state.narrator.name = sc.narratorName;
  if (sc.style) state.narrator.style = lines(sc.style);
  state.narrator.scenario = lines(sc.scenario);
  state.narrator.greeting = lines(sc.greeting);
  if (sc.imageStyle) state.imageStyle = sc.imageStyle;
  state.lore = (sc.lore || []).map(e => ({
    title: e.title || 'Untitled',
    keys: (e.keys || []).slice(),
    pinned: !!e.pinned,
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
  state.npcs = [];
  for (const x of (sc.extraNpcs || [])) {
    const n = Object.assign(blankNpc(x.name), {
      aliases: (x.aliases || []).slice(),
      color: validColor(x.color) || nextColor(),
      pinned: !!x.pinned,
      locked: !!x.locked,
      source: x.source || `scenario:${sc.id}:${x.key || x.name.toLowerCase()}`
    });
    FIELDS.forEach(f => { n[f] = lines(x[f]); });
    state.npcs.push(n);
  }
  greet();
  save();
  bindFields();
  renderScenarios(true);
  renderLore();
  renderNpcs();
  if (typeof renderVault === 'function') renderVault();
  render();
  setStatus(`Loaded "${sc.title}".${sc.pack ? ` Click "Import ${sc.packLabel || sc.pack} from Lantern" to add the full cast.` : ''}`);
}
