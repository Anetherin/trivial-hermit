/* ---------- Layer Lines portraits (separate from scene images) ----------
   Loads the shared 2D portrait kit from a configured Layer Lines /kit/v1/ endpoint
   (or a Worker proxy such as hollowmere-sync). Optional passphrase is kept only in
   localStorage (tl_kit_pass), never exported in story JSON. */

let portraitKit = null; /* { base, passKey, kit, fromGuest, looks, layers, loading } */
let portraitGen = 0;
let portraitCast = ''; /* who the strip last showed, so a move between rooms redraws it */

const PORTRAIT_COLORS = {
  black: '#222222', charcoal: '#383b42', grey: '#8a8d93', gray: '#8a8d93', silver: '#c8ccd4', white: '#f2f0ea', ivory: '#f1e6cf', cream: '#efe6c8',
  red: '#cc2222', crimson: '#a3203a', burgundy: '#6d1a2c', wine: '#6d1a2c', maroon: '#6d1a2c', pink: '#f0a0c0', rose: '#d97a9a',
  orange: '#d4881e', gold: '#d9a94e', yellow: '#e5c135', amber: '#d4881e',
  green: '#1f8a4c', emerald: '#1f8a4c', sage: '#6c9274', olive: '#5a6b3e', teal: '#2f9a90',
  blue: '#2d5da8', navy: '#1f2f5a', azure: '#3a7bd5', cyan: '#3eb8c8', sky: '#7fb7e6',
  purple: '#6a3d9a', violet: '#6a3d9a', lavender: '#b9a2e0', lilac: '#c5b0e8', plum: '#68325a', indigo: '#3b2f7a',
  brown: '#6b4a2e', tan: '#b58d63', beige: '#d8c3a5', khaki: '#a8966e'
};

function kitBaseUrl() {
  let u = String((state && state.cfg && state.cfg.kitUrl) || '').trim();
  if (!u) return '';
  if (!u.endsWith('/')) u += '/';
  return u;
}

function kitHeaders() {
  const p = String(kitPass || '').trim();
  if (!p) return null;
  const idx = p.indexOf(':');
  if (idx > 0 && /^[A-Za-z0-9-]+$/.test(p.slice(0, idx).trim())) {
    const h = {};
    h[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
    return h;
  }
  return { Authorization: 'Bearer ' + p };
}

/* A kit error in words Sam can act on. */
function kitErrorText(e) {
  const m = String((e && e.message) || e || '');
  if (/\b401\b|\b403\b/.test(m)) return 'Wrong or missing passphrase (the Hollowmere Nights cloud sync one goes in Setup → Portraits).';
  if (/failed to fetch|load failed|networkerror|importing a module|dynamically imported/i.test(m)) return 'Could not reach the kit. Check the Kit URL (Layer Lines itself sits behind Cloudflare Access, so go through hollowmere-sync).';
  return m || 'Could not load the kit';
}

/* hollowmere-sync answers nothing without its passphrase, so don't try without one. */
function kitNeedsPass() {
  return /hollowmere-sync/i.test(kitBaseUrl()) && !String(kitPass || '').trim();
}

async function importKitModule(url, headers) {
  if (!headers) return import(url);
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url.split('/').pop()}: HTTP ${r.status}`);
  const src = await r.text();
  const blobUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  try { return await import(blobUrl); }
  finally { URL.revokeObjectURL(blobUrl); }
}

async function ensurePortraitKit(force = false) {
  const base = kitBaseUrl();
  if (!base) return null;
  const headers = kitHeaders();
  const passKey = headers ? JSON.stringify(headers) : '';
  if (!force && portraitKit && portraitKit.base === base && portraitKit.passKey === passKey) {
    if (portraitKit.loading) return portraitKit.loading;
    return portraitKit;
  }
  const entry = { base, passKey, kit: null, fromGuest: null, looks: {}, layers: 0, loading: null };
  portraitKit = entry;
  entry.loading = (async () => {
    const kit = await importKitModule(new URL('portrait-kit.js', base).href, headers);
    await kit.loadKit(base, headers ? { headers } : {});
    let looks = {};
    try { looks = await kit.loadLooks(); } catch (e) { looks = {}; }
    let fromGuest = null;
    try { fromGuest = await importKitModule(new URL('from-guest.js', base).href, headers); } catch (e) { fromGuest = null; }
    entry.kit = kit;
    entry.fromGuest = fromGuest;
    entry.looks = looks || {};
    entry.layers = kit.kitLayers().length;
    entry.loading = null;
    return entry;
  })();
  try {
    return await entry.loading;
  } catch (e) {
    if (portraitKit === entry) portraitKit = null;
    throw e;
  }
}

function portraitLightNow() {
  if (state.sim && state.sim.enabled) {
    const p = typeof currentPeriod === 'function' ? currentPeriod() : '';
    if (p === 'Evening') return 'evening';
    if (p === 'Night') return 'lamp';
  }
  return 'day';
}

function portraitKeyFor(npc) {
  if (!npc) return '';
  if (npc.portrait && npc.portrait.key) return npc.portrait.key;
  if (npc.source && String(npc.source).startsWith('lantern:')) return String(npc.source).slice(8);
  return '';
}

/* Scenario cast (e.g. 'scenario:danganronpa:kyoko') carries no Lantern key, so find her look by name: the kit's
   looks.json names everyone, and Ashgrove's cast (ag_kyoko...) is there as exact looks. Outfit variants (key@outfit) are skipped. */
function lookKeyByName(npc, pk) {
  if (!pk || !pk.looks) return '';
  if (!pk.byName) {
    pk.byName = {};
    for (const [k, v] of Object.entries(pk.looks)) {
      if (k.includes('@') || !v || !v.name) continue;
      const n = String(v.name).trim().toLowerCase(), prev = pk.byName[n];
      if (!prev || (v.exact && !pk.looks[prev].exact)) pk.byName[n] = k;
    }
  }
  for (const name of [npc.name, ...(npc.aliases || [])]) {
    const k = pk.byName[String(name || '').trim().toLowerCase()];
    if (k) return k;
  }
  return '';
}

function findColorInText(text, fallback) {
  const words = String(text || '').toLowerCase().split(/[^a-z]+/);
  for (let i = words.length - 1; i >= 0; i--) {
    if (PORTRAIT_COLORS[words[i]]) return PORTRAIT_COLORS[words[i]];
  }
  return fallback || '#8a8a8a';
}

/* Map short free-text current clothing phrases onto available Layer Lines wear items. */
function parseWearingToKit(text, baseSpec, kit) {
  const raw = String(text || '').trim();
  if (!raw || !kit || !baseSpec || !baseSpec.build) return null;
  const avail = new Set(kit.kitLayers());
  const has = item => avail.has(`wear_${item}_${baseSpec.build}`);
  const parts = raw.toLowerCase().split(/,|\band\b|;/).map(s => s.trim()).filter(Boolean);
  const out = [];
  const used = new Set();
  const add = (item, phrase, defColor, stay = 'dressed') => {
    if (!item || used.has(item) || !has(item)) return;
    used.add(item);
    out.push({ item, color: findColorInText(phrase, defColor), stay });
  };
  for (const seg of parts) {
    if (/tights|leggings/.test(seg)) add('legs_tights', seg, '#222222', 'always');
    else if (/stockings|thigh[- ]?highs/.test(seg)) add('legs_stockings', seg, '#222222', 'always');
    else if (/gloves/.test(seg)) {
      const long = /long|elbow|opera/.test(seg);
      const fl = /fingerless/.test(seg);
      add(`gloves_${long ? 'long' : 'short'}${fl ? '_fingerless' : ''}`, seg, '#222222', 'always');
    } else if (/bodysuit|leotard|swimsuit|catsuit/.test(seg)) add('dress_bodysuit', seg, '#383b42');
    else if (/gown|kimono|yukata|long dress|floor[- ]length dress/.test(seg)) add('dress_gown', seg, '#6d1a2c');
    else if (/\bdress\b/.test(seg)) add('dress_mini', seg, '#6d1a2c');
    else if (/tunic/.test(seg)) add('top_tunic', seg, '#f2f0ea');
    else if (/crop/.test(seg)) add(/loose/.test(seg) ? 'top_crop_loose' : 'top_crop', seg, '#f2f0ea');
    else if (/blouse|button[- ]up|dress shirt/.test(seg)) {
      const item = /open/.test(seg) ? 'top_blouse_open' : /loose/.test(seg) ? 'top_blouse_loose' : /short/.test(seg) ? 'top_blouse_short' : /rolled/.test(seg) ? 'top_blouse_rolled' : 'top_blouse_long';
      add(item, seg, '#f2f0ea');
    } else if (/\bshirt\b|\btop\b|tank|camisole|sweater/.test(seg)) {
      add(/short|tank|camisole|fitted|sleeveless/.test(seg) ? 'top_fitted' : 'top_blouse_long', seg, '#f2f0ea');
    } else if (/shorts/.test(seg)) add('shorts_short', seg, '#2d5da8');
    else if (/pants|trousers|jeans|slacks/.test(seg)) add('pants_fitted', seg, '#2d5da8');
    else if (/skirt/.test(seg)) add(/knee|midi|long|pleated/.test(seg) ? 'skirt_knee' : 'skirt_mini', seg, '#1f2f5a');
    else if (/robe|haori/.test(seg)) add('outer_robe', seg, '#3b2f7a');
    else if (/vest/.test(seg)) add('outer_vest', seg, '#383b42');
    else if (/coat|trench/.test(seg)) add('outer_coat', seg, '#383b42');
    else if (/jacket|blazer|cardigan/.test(seg)) add(/crop|short/.test(seg) ? 'outer_jacket_crop' : 'outer_jacket', seg, '#383b42');
    else if (/apron/.test(seg)) add('outer_apron', seg, '#f2f0ea');
    else if (/cape|cloak/.test(seg)) add('outer_cape', seg, '#383b42');
    else if (/sash|obi/.test(seg)) add('belt_sash', seg, '#383b42');
    else if (/belt/.test(seg)) add('belt_plain', seg, '#3a2c24');
  }
  return out.length ? out : null;
}

function portraitSpecFor(npc, pk) {
  if (!npc) return null;
  const p = npc.portrait = normalizeNpcPortrait(npc.portrait);
  let base = null;
  if (p.spec && p.spec.build) {
    base = clone(p.spec);
  } else if (pk) {
    const key = portraitKeyFor(npc) || lookKeyByName(npc, pk);
    if (key && pk.looks && pk.looks[key]) {
      base = clone(pk.looks[key]);
    } else if (key && pk.fromGuest && typeof pk.fromGuest.specFor === 'function' && typeof lanternData !== 'undefined' && lanternData && lanternData.chars && lanternData.chars[key]) {
      const built = pk.fromGuest.specFor(lanternData.chars[key]);
      if (built) base = clone(built);
    }
  }
  if (!base) return null;
  if (p.wear && p.wear.length) {
    base.wear = clone(p.wear);
  } else if (p.wearing && pk && pk.kit) {
    const parsed = parseWearingToKit(p.wearing, base, pk.kit);
    if (parsed) base.wear = parsed;
  }
  return base;
}

function portraitLookFor(npc) {
  const p = npc.portrait = normalizeNpcPortrait(npc.portrait);
  const look = {
    face: p.face || 'plain',
    dress: p.dress || 'dressed',
    light: portraitLightNow()
  };
  if (p.blush !== null && p.blush !== undefined) look.blush = p.blush;
  if (p.mess && p.mess.length) look.mess = p.mess;
  return look;
}

function setPortraitStatus(msg) {
  const el = byId('portraitStatus');
  if (el) el.textContent = msg ? '· ' + msg : '';
  const st = byId('kitStatus');
  if (st) st.textContent = msg || '';
}

async function connectPortraitKit() {
  const base = kitBaseUrl();
  if (!base) {
    setPortraitStatus('Enter a Layer Lines kit URL first (e.g. https:' + '/' + '/your-worker/kit/v1/).');
    return;
  }
  if (kitNeedsPass()) { setPortraitStatus('Enter the Hollowmere Nights cloud sync passphrase first.'); return; }
  setPortraitStatus('Connecting…');
  try {
    const pk = await ensurePortraitKit(true);
    const lookCount = Object.keys(pk.looks || {}).length;
    setPortraitStatus(`Connected: ${pk.layers} layers, ${lookCount} looks.`);
    if (typeof refreshPortraits === 'function') await refreshPortraits(true);
  } catch (e) {
    setPortraitStatus('⚠ ' + kitErrorText(e));
  }
}

async function refreshPortraits(openPanel = false) {
  const wrap = byId('portraitWrap');
  const grid = byId('portraits');
  if (!wrap || !grid) return;
  const gen = ++portraitGen;
  const list = activeNpcs(state.messages);
  portraitCast = list.map(n => n.name).join('|');
  if (openPanel) { wrap.hidden = false; wrap.open = true; }
  if (!list.length) {
    grid.innerHTML = '<div class="hint">No active characters in scene yet.</div>';
    setPortraitStatus('');
    return;
  }
  const base = kitBaseUrl();
  let pk = null;
  if (base && kitNeedsPass()) {
    setPortraitStatus('Add the Hollowmere Nights cloud sync passphrase in Setup → Portraits to draw them');
  } else if (base) {
    try {
      pk = await ensurePortraitKit(false);
    } catch (e) {
      if (gen !== portraitGen) return;
      setPortraitStatus('⚠ ' + kitErrorText(e));
    }
  } else {
    setPortraitStatus('No kit URL set in Setup → Portraits');
  }
  if (gen !== portraitGen) return;
  wrap.hidden = false;
  grid.innerHTML = '';
  const jobs = [];
  let noLook = 0, queue = Promise.resolve(); /* one at a time: old iPads */
  for (const npc of list) {
    const p = npc.portrait = normalizeNpcPortrait(npc.portrait);
    const card = document.createElement('div');
    card.className = 'portraitCard';
    card.style.borderColor = validColor(npc.color) || 'var(--line)';
    const initial = escText((npc.name || '?').trim().charAt(0).toUpperCase());
    const outfitLabel = p.dress === 'nude' ? 'nude' : p.dress === 'under' ? 'underwear' : (p.wearing || '');
    const status = portraitStatusLine(npc);
    const faceOpts = PORTRAIT_FACES.map(f => `<option value="${f}"${p.face === f ? ' selected' : ''}>${f}</option>`).join('');
    const dressOpts = PORTRAIT_DRESS.map(d => `<option value="${d}"${p.dress === d ? ' selected' : ''}>${d}</option>`).join('');
    const tip = [npc.name, outfitLabel, status].filter(Boolean).join('\n');
    card.title = tip;
    card.innerHTML = `<div class="portraitFrame"><span class="portraitFallback" style="color:${validColor(npc.color) || 'var(--muted)'}">${initial}</span></div>
<div class="portraitMeta"><b style="color:${validColor(npc.color) || 'var(--ink)'}">${escText(firstName(npc.name))}</b>${outfitLabel ? `<small>${escText(outfitLabel)}</small>` : ''}${status ? `<small class="pStatus">${escText(status)}</small>` : ''}</div>
<div class="portraitCtrls"><select data-pf="face" aria-label="Expression">${faceOpts}</select><select data-pf="dress" aria-label="Dress">${dressOpts}</select></div>`;
    const frame = card.querySelector('.portraitFrame');
    /* Tap a card for its expression / dress pickers and the full status. */
    frame.onclick = () => card.classList.toggle('open');
    card.querySelectorAll('[data-pf]').forEach(sel => {
      sel.onchange = () => {
        p[sel.dataset.pf] = sel.value;
        save();
        renderNpcs();
        refreshPortraits();
      };
    });
    grid.append(card);
    if (pk && pk.kit) {
      const spec = portraitSpecFor(npc, pk);
      if (spec) {
        const look = portraitLookFor(npc), job = queue.then(() => gen === portraitGen ? portraitPicture(pk, spec, look) : null);
        queue = job.catch(() => {});
        jobs.push(job.then(url => {
          if (gen !== portraitGen || !url) return false;
          frame.innerHTML = `<img src="${url}" alt="${esc(npc.name)}">`;
          return true;
        }).catch(e => { frame.title = 'Could not draw: ' + (e.message || e); return false; }));
      } else {
        noLook++;
        frame.title = 'No look for this name in the portrait kit yet';
      }
    }
  }
  if (!pk) return;
  setPortraitStatus(`${list.length} here`);
  const drawn = (await Promise.all(jobs)).filter(Boolean).length;
  if (gen !== portraitGen) return;
  const failed = jobs.length - drawn;
  setPortraitStatus([`${list.length} here`, noLook ? `${noLook} with no kit look` : '', failed ? `⚠ ${failed} could not be drawn` : ''].filter(Boolean).join(' · '));
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '?';
}

/* One line on how she is right now: sim mood/place, then the dossier's status. */
function portraitStatusLine(npc) {
  const bits = [];
  if (state.sim && state.sim.enabled && npc.sim) {
    if (npc.sim.mood) bits.push(npc.sim.mood);
  }
  const st = String(npc.status || '').split('\n').map(l => l.trim()).filter(Boolean)[0] || '';
  if (st) bits.push(st);
  return bits.join(' · ');
}

/* Draws through the kit's canvas and hands back a data URL (PL does the same inside Perchance); falls back to pictureUrl. */
const portraitCache = new Map();
function portraitPicture(pk, spec, look) {
  const key = JSON.stringify([spec, look]);
  if (portraitCache.has(key)) return portraitCache.get(key);
  const job = (async () => {
    if (typeof pk.kit.drawLook === 'function') {
      const c = await pk.kit.drawLook(spec, look);
      if (!c) throw new Error('the kit has no picture for this look');
      /* keep the top 60%: head to hips, enough for a strip card */
      const h = Math.round(c.height * 0.6), t = document.createElement('canvas');
      t.width = Math.round(c.width / 2); t.height = Math.round(h / 2);
      t.getContext('2d').drawImage(c, 0, 0, c.width, h, 0, 0, t.width, t.height);
      return t.toDataURL('image/png');
    }
    return pk.kit.pictureUrl(spec, look);
  })();
  job.catch(() => portraitCache.delete(key));
  portraitCache.set(key, job);
  return job;
}

/* The room changed (Calendar Sim): redraw the strip only if someone came or went. */
function portraitsIfCastChanged() {
  const wrap = byId('portraitWrap');
  if (!wrap || wrap.hidden) return;
  if (activeNpcs(state.messages).map(n => n.name).join('|') !== portraitCast) refreshPortraits();
}
