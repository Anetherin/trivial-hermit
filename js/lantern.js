/* ---------- Import characters from Hollowmere Nights (penchant-lantern) ----------
   Reads the game's data files straight from its Cloudflare Pages site (or from a file you pick):
     data/guests/          visiting crossover ladies, grouped into packs (index.json lists the part files)
     data/characters/      the game's own named ladies (optional, same layout)
     (older builds had single data/guests.json / data/characters.json files; those still load)
     data/races.json, data/body.json  only used to word the appearance text
   Each picked character becomes a dossier. Imported dossiers remember their source ('lantern:<key>'),
   so importing again updates them instead of making duplicates (locked ones get a suggested update). */

let lanternData = null;      /* { chars: {key: {...c, pack, packLabel}}, races, body } */

function lanternBase() {
  let b = String(state.cfg.lanternUrl || '').trim();
  if (!b) b = defaults().cfg.lanternUrl;
  return b.endsWith('/') ? b : b + '/';
}

async function fetchJson(url) {
  const res = await fetch(url + '?v=' + Date.now());
  if (!res.ok) throw new Error(`${url.split('/').pop()}: HTTP ${res.status}`);
  return res.json();
}

/* Merge split data parts the way the game's loader does: objects by key, arrays concatenated. */
function deepMerge(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const o = Object.assign({}, a);
    for (const k of Object.keys(b)) o[k] = k in o ? deepMerge(o[k], b[k]) : b[k];
    return o;
  }
  return b === undefined ? a : b;
}

/* A split data set: data/<name>/index.json lists the parts. Falls back to a single data/<name>.json. */
async function fetchSet(base, name) {
  let parts = null;
  try { parts = await fetchJson(base + 'data/' + name + '/index.json'); } catch (e) { parts = null; }
  if (!Array.isArray(parts)) return fetchJson(base + 'data/' + name + '.json');
  const all = await Promise.all(parts.map(p => fetchJson(base + 'data/' + name + '/' + p + '.json')));
  return all.reduce(deepMerge, {});
}

const realKeys = o => Object.keys(o || {}).filter(k => k[0] !== '_');

/* Turn guests.json / characters.json content into one flat {key: character} map. */
function lanternFlatten(guests, residents) {
  const chars = {};
  if (guests && guests.packs) {
    for (const p of realKeys(guests.packs)) {
      const P = guests.packs[p];
      for (const k of realKeys(P.characters)) chars[k] = Object.assign({}, P.characters[k], { pack: p, packLabel: P.label || p });
    }
  }
  if (residents) {
    for (const k of realKeys(residents)) {
      const c = residents[k];
      if (c && c.name && !chars[k]) chars[k] = Object.assign({}, c, { pack: '_residents', packLabel: 'Hollowmere residents' });
    }
  }
  return chars;
}

async function loadLantern() {
  const base = lanternBase();
  setStatus('Loading Hollowmere Nights characters…');
  const wantResidents = !!state.cfg.lanternResidents;
  const [guests, residents, races, body] = await Promise.all([
    fetchSet(base, 'guests'),
    wantResidents ? fetchSet(base, 'characters').catch(() => null) : null,
    fetchJson(base + 'data/races.json').catch(() => null),
    fetchJson(base + 'data/body.json').catch(() => null)
  ]);
  lanternData = { chars: lanternFlatten(guests, residents), races: races && races.races, body };
  setStatus(`Loaded ${Object.keys(lanternData.chars).length} characters.`);
  renderLantern();
}

/* Guest pack / character files picked from disk (parts of data/guests/ or data/characters/, or the old single files). */
async function loadLanternFiles(files) {
  const chars = {}, names = [];
  for (const file of files) {
    const data = JSON.parse(await file.text());
    if (Array.isArray(data)) continue; /* an index.json lists parts; nothing to import from it */
    Object.assign(chars, data.packs ? lanternFlatten(data, null) : lanternFlatten(null, data));
    names.push(file.name);
  }
  if (!Object.keys(chars).length) throw new Error('No characters found. Pick pack files from data/guests/ or files from data/characters/.');
  lanternData = Object.assign(lanternData || { races: null, body: null }, { chars: Object.assign({}, (lanternData || {}).chars, chars) });
  setStatus(`Loaded ${Object.keys(chars).length} characters from ${names.join(', ')}.`);
  renderLantern();
}
async function loadLanternFile(file) { return loadLanternFiles(file ? [file] : []); }

/* ----- wording ----- */
function raceLook(c) {
  if (c.design && c.design.raceLook) return c.design.raceLook;
  const r = (lanternData.races || {})[c.race] || {};
  const sub = c.sub && r.subs && r.subs[c.sub];
  if (sub && sub.look) return sub.look;
  if (c.race === 'beastkin') return `${c.sub || 'beast'}kin woman with ${c.sub || 'animal'} ears and a ${c.sub || 'furry'} tail`;
  return r.look || `${c.race || 'human'} woman`;
}
function bodyLook(c) {
  const b = c.body || {}, defs = lanternData.body || {};
  return ['height', 'figure', 'bust'].map(k => {
    if (!b[k] || (k === 'height' && b[k] === 'average')) return '';
    const e = defs[k] && defs[k][b[k]];
    return e ? (e.img || '') : `${b[k]} ${k === 'bust' ? 'bust' : k}`;
  }).filter(Boolean).join(', ');
}
const LANTERN_TAIL = /\s+(?=(with|that|which|fading|streaked|tipped|like|shot)\b)|,\s*/i;
function lanternNounPhrase(val, noun) {
  const v = String(val || '').trim();
  if (!v) return '';
  if (new RegExp('\\b' + noun + '\\b', 'i').test(v)) return v;
  if (v.split(LANTERN_TAIL).length < 2) return `${v} ${noun}`;
  const i = v.search(LANTERN_TAIL);
  return `${v.slice(0, i).trim()} ${noun} ${v.slice(i).replace(/^,\s*/, ', ').trim()}`.replace(/\s+,/g, ',');
}
function lanternHairTieWords(t) {
  if (!t || !t.style) return '';
  const st = t.style === 'half-up' ? 'half-up ponytail' : t.style;
  return [t.at, t.braided && !/braid/.test(st) && 'braided', st].filter(Boolean).join(' ') + (t.with ? ` with ${t.with}` : '');
}
function lanternHairSpec(h, colour) {
  const aOr = s => (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s;
  const tex = [].concat(h.texture || []).filter(Boolean);
  const head = [h.length, ...tex].filter(Boolean).join(' ');
  const c = lanternNounPhrase(colour, 'hair') || 'hair';
  let out = head ? `${head} ${c}` : c;
  const ties = [].concat((h && h.tie) || []).filter(t => t && t.style).map(t => {
    const w = lanternHairTieWords(t);
    return t.style === 'half-up' || t.style === 'pulled back' ? w : (/^twin\b/.test(t.style) ? w : aOr(w));
  });
  if (h.cut) out += ` in ${aOr(h.cut)}`;
  if (ties.length) {
    const plain = ties.filter(t => !/^(?:high |low )?(?:half-up|pulled back)\b/.test(t));
    const loose = ties.filter(t => !plain.includes(t));
    if (plain.length) out += (h.cut ? ', tied' : '') + ' in ' + plain.join(' and ');
    if (loose.length) out += (plain.length || h.cut ? ', ' : ' ') + loose.join(' and ').replace(/half-up ponytail/, 'half tied up');
  }
  const swept = h.bangs === 'swept back';
  const bm = !swept && h.bangs && h.bangs !== 'none' ? String(h.bangs).match(/^(.*?)\s*\b((?:over|covering)\b.*)?$/) : null;
  const bangs = !bm ? '' : /\b(?:bangs|fringe)\b/.test(h.bangs) ? h.bangs : [bm[1], 'bangs', bm[2]].filter(Boolean).join(' ');
  const locks = h.locks ? (/\b(?:locks|strands|curls)\b/.test(h.locks) ? h.locks : `${h.locks} locks`) : '';
  const extras = [].concat(h.extras || []).filter(Boolean).map(x => /s$/.test(x) ? x : aOr(x));
  const withs = [bangs, locks, ...extras].filter(Boolean);
  const comma = ties.length || h.cut || /\bwith\b/i.test(c);
  if (swept) out += ', swept back';
  if (withs.length) out += (comma || swept ? ', with ' : ' with ') + (withs.length > 1 ? withs.slice(0, -1).join(', ') + ' and ' + withs[withs.length - 1] : withs[0]);
  if (h.note) out += `, ${h.note}`;
  return out.replace(/\s{2,}/g, ' ').trim();
}
function lanternHair(d) {
  if (d.hair && typeof d.hair === 'object' && !d.hairStyle) return lanternHairSpec(d.hair, d.hairColor);
  if (d.hairColor || d.hairStyle) return `${d.hairColor ? d.hairColor + ' hair' : 'hair'}${d.hairStyle ? ' (' + d.hairStyle + ')' : ''}`;
  return '';
}
const LANTERN_WEAR_CONN = /^(?:over|under|with|beneath)\s/i;
const LANTERN_WEAR_LEN = {micro:'micro',mini:'mini',short:'short',knee:'knee-length',midi:'midi',long:'long',floor:'floor-length',crop:'cropped',waist:'waist-length',hip:'hip-length',ankle:'ankle-length',calf:'calf-length',thigh:'thigh-length',wrist:'wrist-length',elbow:'elbow-length',opera:'long',full:'full-length'};
function lanternWearPhrase(it, favColor) {
  const c = x => x === 'fav' ? (favColor || 'white') : x;
  if (it.text) return it.text.replace(/\{color\}/g, favColor || 'white');
  const len = it.length ? (LANTERN_WEAR_LEN[it.length] || it.length) : '';
  const col = it.color ? c(it.color) + (it.color2 ? '-and-' + c(it.color2) : '') : '';
  const mat = it.material && !['cloth', 'fabric', 'cotton'].includes(it.material) ? it.material : '';
  return [len, col, mat, it.type].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ');
}
function lanternWearJoin(ts) {
  ts = ts.filter(Boolean);
  return ts.reduce((out, t, k) => !k ? t : out + (LANTERN_WEAR_CONN.test(t) ? ' ' : k === ts.length - 1 ? ' and ' : ', ') + t, '');
}
function lanternOutfitText(o, favColor) {
  if (!o) return '';
  if (typeof o.prompt === 'string' || !Array.isArray(o.wear)) return (o.prompt || '').replace(/\{color\}/g, favColor || 'white');
  return lanternWearJoin(o.wear.filter(it => it && it.text !== '').map(it => lanternWearPhrase(it, favColor)));
}
function lanternPartsText(parts) {
  if (!parts || typeof parts !== 'object') return '';
  const t = Object.values(parts).flatMap(v => Array.isArray(v) ? v : [v]).map(e => ((e && e.text) || '').trim()).filter(Boolean);
  return t.length > 1 ? t.slice(0, -1).join(', ') + ' and ' + t[t.length - 1] : (t[0] || '');
}
function lanternAccText(h, favColor) {
  if (!h) return '';
  if (h.accessories) return h.accessories;
  if (Array.isArray(h.accWear) && h.accWear.length) return lanternWearJoin(h.accWear.filter(it => it && it.text !== '').map(it => lanternWearPhrase(it, favColor)));
  return '';
}
function lanternAppearance(c) {
  const d = c.design || {};
  const outfit = realKeys(c.outfits).map(k => c.outfits[k]).find(o => o && (o.prompt || (Array.isArray(o.wear) && o.wear.length)));
  const outfitTxt = lanternOutfitText(outfit, c.favColor);
  const features = d.features || lanternPartsText(d.parts);
  const acc = lanternAccText(d, c.favColor);
  return [
    d.promptName,
    `${c.age ? c.age + '-year-old ' : 'adult '}${raceLook(c)}`,
    d.build && `${d.build} build`,
    bodyLook(c),
    lanternHair(d),
    d.eyes && `${d.eyes} eyes`,
    d.skin && `${d.skin} skin`,
    features,
    acc && `wears ${acc}`,
    outfitTxt && `usually wears ${outfitTxt}`
  ].filter(Boolean).join(', ');
}
function lanternPersonality(c, nativeMode = false) {
  const bits = [c.personality];
  if (c.traits && c.traits.length) bits.push(`Traits: ${c.traits.join(', ')}`);
  if (c.style) bits.push(`Style: ${c.style}`);
  if (!nativeMode && c.unique && c.unique.name) bits.push(`${c.unique.name}: ${c.unique.desc || ''}`.trim());
  return bits.filter(Boolean).join('. ').replace(/\.\./g, '.');
}
function lanternHistory(c, excludeSet = null, overrideHistory = null, bondOpts = null) {
  const out = [overrideHistory != null ? overrideHistory : (c.backstory || '')];
  const excl = excludeSet || new Set();
  if (bondOpts && bondOpts.override !== undefined) {
    const ovB = Array.isArray(bondOpts.override) ? bondOpts.override.filter(Boolean).join('; ') : String(bondOpts.override || '');
    if (ovB) out.push('Knows: ' + ovB);
  } else if (!(bondOpts && bondOpts.strip)) {
    const bonds = realKeys(c.bonds).filter(k => !excl.has(k)).map(k => {
      const b = c.bonds[k], other = lanternData.chars[k];
      const who = other ? other.name : cap(k);
      return `${who}${b.kind ? ` (${b.kind})` : ''}${b.note ? ': ' + b.note : ''}`;
    });
    if (bonds.length) out.push('Knows: ' + bonds.join('; '));
  }
  return out.filter(Boolean).join('\n');
}

/* favColor is a word like 'lavender'; let the browser turn it into hex, and skip colors too dark to read. */
function lanternColor(word) {
  const probe = document.createElement('span');
  probe.style.color = 'rgb(1, 2, 3)';
  probe.style.color = String(word || '').replace(/\s+/g, '');
  document.body.append(probe);
  const m = getComputedStyle(probe).color.match(/\d+/g);
  probe.remove();
  if (!m || m.slice(0, 3).join() === '1,2,3') return '';
  const [r, g, b] = m.map(Number);
  if (0.2126 * r + 0.7152 * g + 0.0722 * b < 90) return '';
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

function lanternToNpc(key, c, opts = {}) {
  const sc = opts.native ? opts.scenario : null;
  const ov = (sc && sc.npcOverrides && sc.npcOverrides[key]) || null;
  const excl = new Set((sc && sc.lanternExclude) || []);
  /* the game's own short name if set; no first-word alias when the name isn't a name without its number (Android 18) */
  const words = String(c.name || key).split(/\s+/);
  const first = c.short || (/^\d/.test(words[1] || '') ? '' : words[0]);
  let appearance = lanternAppearance(c);
  if (ov && ov.appearance) appearance = lines(ov.appearance);
  else if (ov && Array.isArray(ov.appearanceReplace)) {
    for (const [find, repl] of ov.appearanceReplace) {
      if (find) appearance = appearance.replace(new RegExp(escapeRe(find), 'gi'), repl || '');
    }
  }
  const aliases = [...new Set([
    ...(first && first !== (c.name || key) ? [first] : []),
    ...((ov && ov.aliases) || [])
  ])];
  const bondOpts = (sc && (sc.stripBonds || (ov && 'bonds' in ov)))
    ? { strip: !!sc.stripBonds, override: (ov && 'bonds' in ov) ? ov.bonds : undefined }
    : null;
  return {
    name: c.name || cap(key),
    aliases,
    color: (ov && validColor(ov.color)) || lanternColor(c.favColor),
    appearance,
    personality: (ov && ov.personality) ? lines(ov.personality) : lanternPersonality(c, !!sc),
    history: lanternHistory(c, excl, ov && ov.history != null ? lines(ov.history) : null, bondOpts),
    status: (ov && ov.status) ? lines(ov.status) : '',
    pinned: !!(opts.pinned || (sc && (sc.lanternPin || []).includes(key)))
  };
}

function importLantern(keys, pinned, opts = {}) {
  const done = [], counts = { added: 0, updated: 0, pending: 0, unchanged: 0, total: 0 };
  for (const key of keys) {
    const c = lanternData.chars[key];
    if (!c) continue;
    counts.total++;
    const src = 'lantern:' + key, fresh = lanternToNpc(key, c, Object.assign({}, opts, { pinned }));
    let n = state.npcs.find(x => x.source === src) || findNpc(fresh.name);
    if (!n) {
      n = Object.assign(blankNpc(fresh.name), fresh, { source: src, pinned: fresh.pinned, color: fresh.color || nextColor() });
      state.npcs.push(n);
      counts.added++;
      done.push(`${n.name} added`);
      continue;
    }
    n.source = src;
    const fields = {};
    FIELDS.forEach(f => { if (fresh[f] && fresh[f] !== n[f]) fields[f] = fresh[f]; });
    const pinChanged = !n.locked && fresh.pinned && !n.pinned;
    if (!Object.keys(fields).length && !pinChanged) {
      if (!n.locked && fresh.aliases.length) n.aliases = [...new Set([...(n.aliases || []), ...fresh.aliases])];
      counts.unchanged++;
      done.push(`${n.name} unchanged`);
      continue;
    }
    if (n.locked) {
      if (Object.keys(fields).length) n.pending = Object.assign(n.pending || {}, fields);
      counts.pending++;
      done.push(`${n.name}: suggestion pending`);
    } else {
      Object.assign(n, fields);
      if (fresh.pinned) n.pinned = true;
      n.aliases = [...new Set([...(n.aliases || []), ...fresh.aliases])];
      counts.updated++;
      done.push(`${n.name} updated`);
    }
  }
  if (state.sim && state.sim.enabled && typeof ensureNpcSim === 'function') {
    state.npcs.forEach(n => { ensureNpcSim(n); assignDefaultSchedule(n); });
    resolveSchedules();
  }
  save(); renderNpcs(); render(); renderLantern();
  if (typeof renderSim === 'function') renderSim();
  if (!opts.quiet) setStatus(done.length ? done.join(' · ') : 'Nothing picked.');
  return counts;
}

async function importLanternPack(sc) {
  if (!sc || !sc.pack) return null;
  if (!lanternData || !Object.values(lanternData.chars).some(c => c.pack === sc.pack)) {
    await loadLantern();
  }
  const excl = new Set(sc.lanternExclude || []);
  const keys = Object.entries(lanternData.chars)
    .filter(([k, c]) => c.pack === sc.pack && !excl.has(k))
    .map(([k]) => k);
  if (!keys.length) throw new Error(`No characters found for pack "${sc.pack}".`);
  const res = importLantern(keys, false, { native: true, scenario: sc, quiet: true });
  setStatus(`Imported ${keys.length} ${sc.packLabel || sc.pack} characters (${res.added} added, ${res.updated} updated${res.pending ? ', ' + res.pending + ' pending' : ''}).`);
  return res;
}

function renderLantern() {
  const box = byId('lanternList');
  if (!lanternData) { box.innerHTML = ''; return; }
  const filter = byId('lanternFilter').value.trim().toLowerCase();
  const have = new Set(state.npcs.map(n => n.source).filter(Boolean));
  const wasOpen = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.pack));
  const byPack = {};
  for (const [k, c] of Object.entries(lanternData.chars)) {
    if (filter && !`${c.name} ${c.packLabel}`.toLowerCase().includes(filter)) continue;
    (byPack[c.packLabel] = byPack[c.packLabel] || []).push([k, c]);
  }
  box.innerHTML = Object.entries(byPack).map(([label, list]) => `<details data-pack="${esc(label)}"${filter || wasOpen.has(label) ? ' open' : ''}><summary>${escText(label)} (${list.length})</summary><div class="lanternPack">${
    list.map(([k, c]) => `<label class="inline"><input type="checkbox" data-lk="${esc(k)}"> ${escText(c.name)}${have.has('lantern:' + k) ? ' <small>✓</small>' : ''}</label>`).join('')
  }</div></details>`).join('') || '<div class="hint">No matches.</div>';
}
