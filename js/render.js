/* ---------- Rendering ---------- */
function fmt(t) { return escText(t).replace(/\*([^*\n]+)\*/g, '<em>$1</em>'); }
function quoteColor(html, color) {
  const re = new RegExp(QUOTE + '[^' + QUOTE + '\\n]+' + QUOTE + '|“[^”\\n]+”', 'g');
  return html.replace(re, q => `<span style="color:${color}">${q}</span>`);
}
function renderText(m) {
  if (m.role === 'user') return quoteColor(fmt(m.text), colorFor(state.userName));
  const re = new RegExp('<say\\s+who=' + QUOTE + '([^' + QUOTE + ']*)' + QUOTE + '\\s*>([\\s\\S]*?)</say>', 'gi');
  let out = '', last = 0, mt;
  while ((mt = re.exec(m.text))) {
    out += quoteColor(fmt(m.text.slice(last, mt.index)), 'var(--dialogue)');
    out += `<span style="color:${colorFor(mt[1])}">${fmt(mt[2])}</span>`;
    last = re.lastIndex;
  }
  return out + quoteColor(fmt(m.text.slice(last)), 'var(--dialogue)');
}

function render() {
  byId('title').textContent = state.narrator.name || 'Tavern-lite';
  const log = byId('log');
  log.innerHTML = '';
  const lastIdx = state.messages.length - 1;
  state.messages.forEach((m, i) => {
    const old = i < state.summarizedUpTo;
    const who = m.role === 'user' ? state.userName : state.narrator.name;
    const d = document.createElement('div');
    d.className = `msg${old ? ' old' : ''}`;
    d.style.borderLeft = `3px solid ${colorFor(who)}`;
    let ctrls = '';
    if (m.role === 'model') {
      const n = m.swipes?.length || 1;
      if (n > 1) ctrls += `<button data-prev="${i}">‹</button><small>${(m.swipeIdx || 0) + 1}/${n}</small><button data-next="${i}">›</button>`;
      if (i === lastIdx) ctrls += `<button data-regen="${i}" title="New version">↻</button>`;
      if (m.scene) ctrls += `<button data-pic="${i}" title="Draw this moment">🎨</button>`;
    }
    let html = `<div class="who"><span style="color:${colorFor(who)}">${escText(who)}${old ? ' · in summary' : ''}</span>${ctrls}<button data-edit="${i}">✎</button><button data-del="${i}">✕</button></div><div>${renderText(m)}</div>`;
    const npcChips = (m.notes || []).filter(x => !x.sim).map(x => `<span style="color:${colorFor(x.name)}">${escText(x.name)}</span> ${escText(x.kind)}`).join(' · ');
    const simChips = (m.notes || []).filter(x => x.sim).map(x => `<span style="color:${colorFor(x.name)}">${escText(x.name)}</span> ${escText(x.kind)}`).join(' · ');
    if (npcChips) html += `<div class="chips">📇 ${npcChips}</div>`;
    if (simChips) html += `<div class="chips">🗓 ${simChips}</div>`;
    d.innerHTML = html;
    log.append(d);
  });
  log.scrollTop = log.scrollHeight;
}

function loreTag(e) {
  const keys = e.keys || [];
  const base = e.pinned ? 'always' : (keys.length ? keys.slice(0, 3).join(', ') + (keys.length > 3 ? ', …' : '') : 'no keys');
  return e.enabled === false ? `${base} · off` : base;
}

function renderLore(openLast = false) {
  const box = byId('loreList');
  if (!box) return;
  const wasOpen = new Set([...box.querySelectorAll('details[open]')].map(d => Number(d.dataset.li)));
  if (openLast && state.lore.length) wasOpen.add(state.lore.length - 1);
  box.innerHTML = '';
  state.lore.forEach((e, i) => {
    const d = document.createElement('details');
    d.className = `lore${e.enabled === false ? ' off' : ''}`;
    d.dataset.li = String(i);
    if (wasOpen.has(i)) d.open = true;
    d.innerHTML = `<summary><span>${escText(e.title || 'Untitled')}</span> <small>${escText(loreTag(e))}</small></summary>
<div class="loreBody">
  <div class="row"><input data-lf="title" value="${esc(e.title)}"><button data-lrm class="mini">✕</button></div>
  <div class="row" style="margin-top:6px"><label class="inline"><input type="checkbox" data-lf="enabled" ${e.enabled !== false ? 'checked' : ''}> enabled</label><label class="inline"><input type="checkbox" data-lf="pinned" ${e.pinned ? 'checked' : ''}> always in prompt</label></div>
  <label>Keywords (comma-separated, matched in last 8 messages)</label><input data-lf="keys" value="${esc((e.keys || []).join(', '))}">
  <label>Lore</label><textarea data-lf="content" rows="4">${escText(e.content)}</textarea>
</div>`;
    const onEdit = ev => {
      const f = ev.target.dataset.lf;
      if (!f) return;
      e[f] = (f === 'enabled' || f === 'pinned') ? ev.target.checked
           : f === 'keys' ? ev.target.value.split(',').map(s => s.trim()).filter(Boolean)
           : ev.target.value;
      d.classList.toggle('off', e.enabled === false);
      d.querySelector('summary span').textContent = e.title || 'Untitled';
      d.querySelector('summary small').textContent = loreTag(e);
      save();
    };
    d.addEventListener('input', onEdit);
    d.addEventListener('change', onEdit);
    d.querySelector('[data-lrm]').onclick = () => {
      if (confirm(`Delete lore "${e.title || 'Untitled'}"?`)) { state.lore.splice(i, 1); save(); renderLore(); }
    };
    box.append(d);
  });
}

function renderNpcs() {
  const box = byId('npcList');
  box.innerHTML = '';
  const simOn = !!(state.sim && state.sim.enabled);
  const locOpts = simOn ? (state.sim.locations || []).map(l => `<option value="${esc(l.id)}">${escText(l.name)}</option>`).join('') : '';
  state.npcs.forEach((n, i) => {
    const d = document.createElement('div');
    d.className = 'npc';
    d.style.borderLeftColor = n.color;
    const pending = n.pending ? `<div class="pending"><b>Suggested update</b>${Object.entries(n.pending).map(([k, v]) => `<div><i>${esc(k)}:</i> ${escText(v)}</div>`).join('')}<div class="row" style="margin-top:6px"><button data-accept class="mini">Accept</button><button data-dismiss class="mini">Dismiss</button></div></div>` : '';
    let simHtml = '';
    if (simOn) {
      const ns = typeof ensureNpcSim === 'function' ? ensureNpcSim(n) : (n.sim || blankNpcSim());
      const schedHtml = locOpts ? `<div class="schedGrid">${PERIODS.map((p, pi) => `<div><label>${p}</label><select data-nsp="${pi}">${locOpts}</select></div>`).join('')}</div>` : '';
      simHtml = `<details class="simNpcBox"><summary>Sim schedule, meters &amp; secret</summary>
<div class="row" style="margin-top:6px">
  <div><label>Affinity</label><input type="number" min="-50" max="100" data-nsf="affinity" value="${ns.affinity}"></div>
  <div><label>Trust</label><input type="number" min="-50" max="100" data-nsf="trust" value="${ns.trust}"></div>
  <div><label>Tension</label><input type="number" min="0" max="100" data-nsf="tension" value="${ns.tension}"></div>
  <div><label>Mood</label><input data-nsf="mood" value="${esc(ns.mood)}"></div>
</div>
${schedHtml}
<details class="simSecret"><summary>GM Secret (click to reveal)</summary><textarea data-nsf="secret" rows="2">${escText(ns.secret)}</textarea></details>
</details>`;
    }
    const np = normalizeNpcPortrait(n.portrait);
    const keyHint = np.key || (n.source && String(n.source).startsWith('lantern:') ? String(n.source).slice(8) : '');
    const portraitHtml = `<details class="portraitNpcBox"><summary>Portrait &amp; current clothing${keyHint ? ` (${escText(keyHint)})` : ''}</summary>
<div class="row" style="margin-top:6px">
  <div><label>Expression</label><select data-npf="face">${PORTRAIT_FACES.map(f => `<option value="${f}"${np.face === f ? ' selected' : ''}>${f}</option>`).join('')}</select></div>
  <div><label>Dress</label><select data-npf="dress">${PORTRAIT_DRESS.map(d => `<option value="${d}"${np.dress === d ? ' selected' : ''}>${d}</option>`).join('')}</select></div>
  <div><label>Kit key (optional)</label><input data-npf="key" value="${esc(np.key)}" placeholder="${esc(keyHint || 'e.g. hinata')}"></div>
</div>
<label>Current clothing (used by portrait &amp; prompt scaffolding)</label>
<input data-npf="wearing" value="${esc(np.wearing)}" placeholder="e.g. white blouse, navy mini skirt">
</details>`;
    d.innerHTML = `<div class="row"><input type="color" data-f="color" value="${esc(n.color)}"><input data-f="name" value="${esc(n.name)}"><button data-rm class="mini">✕</button></div>
<div class="row" style="margin-top:6px"><label class="inline"><input type="checkbox" data-f="pinned" ${n.pinned ? 'checked' : ''}> always in prompt</label><label class="inline"><input type="checkbox" data-f="locked" ${n.locked ? 'checked' : ''}> lock</label></div>
<label>Aliases (comma-separated)</label><input data-f="aliases" value="${esc((n.aliases || []).join(', '))}">
${FIELDS.map(f => `<label>${cap(f)}</label><textarea data-f="${f}" rows="${f === 'history' ? 4 : 2}">${escText(n[f])}</textarea>`).join('')}
${portraitHtml}${simHtml}${pending}`;
    if (simOn) {
      const ns = typeof ensureNpcSim === 'function' ? ensureNpcSim(n) : (n.sim || blankNpcSim());
      for (let pi = 0; pi < 4; pi++) {
        const sel = d.querySelector(`[data-nsp="${pi}"]`);
        if (sel && ns.schedule[pi]) sel.value = ns.schedule[pi];
      }
    }
    const onEdit = e => {
      const npf = e.target.dataset.npf;
      if (npf) {
        n.portrait = normalizeNpcPortrait(n.portrait);
        n.portrait[npf] = e.target.value;
        save();
        if (typeof refreshPortraits === 'function' && !byId('portraitWrap').hidden) refreshPortraits();
        return;
      }
      const nsp = e.target.dataset.nsp;
      if (nsp !== undefined) {
        const ns = ensureNpcSim(n);
        ns.schedule[Number(nsp)] = e.target.value;
        if (typeof resolveSchedules === 'function') resolveSchedules();
        save();
        if (typeof renderSim === 'function') renderSim();
        return;
      }
      const nsf = e.target.dataset.nsf;
      if (nsf) {
        const ns = ensureNpcSim(n);
        if (nsf === 'affinity' || nsf === 'trust') ns[nsf] = Math.max(-50, Math.min(100, Math.round(Number(e.target.value) || 0)));
        else if (nsf === 'tension') ns[nsf] = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
        else ns[nsf] = e.target.value;
        save();
        if (typeof renderSim === 'function') renderSim();
        return;
      }
      const f = e.target.dataset.f;
      if (!f) return;
      n[f] = (f === 'locked' || f === 'pinned') ? e.target.checked
           : f === 'aliases' ? e.target.value.split(',').map(s => s.trim()).filter(Boolean)
           : e.target.value;
      if (f === 'color') d.style.borderLeftColor = n.color;
      save();
      if (f === 'color' || f === 'name') render();
    };
    d.addEventListener('input', onEdit);
    d.addEventListener('change', onEdit);
    d.querySelector('[data-rm]').onclick = () => {
      if (confirm(`Delete ${n.name}?`)) { state.npcs.splice(i, 1); save(); renderNpcs(); }
    };
    const acc = d.querySelector('[data-accept]'), dis = d.querySelector('[data-dismiss]');
    if (acc) acc.onclick = () => {
      FIELDS.forEach(f => { if (n.pending[f]) n[f] = n.pending[f]; });
      if (n.pending.aliases) n.aliases = [...new Set([...(n.aliases || []), ...n.pending.aliases.split(',').map(s => s.trim()).filter(Boolean)])];
      n.pending = null; save(); renderNpcs();
    };
    if (dis) dis.onclick = () => { n.pending = null; save(); renderNpcs(); };
    box.append(d);
  });
}

function bindFields() {
  document.querySelectorAll('[data-bind]').forEach(el => {
    const path = el.dataset.bind.split('.');
    const val = path.reduce((o, k) => o?.[k], state);
    if (el.type === 'checkbox') el.checked = !!val; else el.value = val ?? '';
    el.oninput = el.onchange = () => {
      let o = state;
      path.slice(0, -1).forEach(k => o = o[k]);
      o[path[path.length - 1]] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value;
      save(); render();
    };
  });
  byId('apiKey').value = apiKey;
  const kp = byId('kitPass');
  if (kp) kp.value = kitPass;
  byId('imgPrompt').value = state.lastScene || '';
  if (typeof peekPrompt === 'function') peekPrompt();
}

function greet() {
  if (!state.messages.length && state.narrator.greeting) {
    const text = state.narrator.greeting;
    state.messages.push({ role: 'model', text, notes: [], scene: '', swipes: [{ text, notes: [], scene: '', updates: [] }], swipeIdx: 0 });
  }
}
