/* ---------- Character lookup & colors ---------- */
function findNpc(name) {
  const k = String(name || '').trim().toLowerCase();
  return state.npcs.find(n => n.name.toLowerCase() === k || (n.aliases || []).some(a => a.toLowerCase() === k));
}
function colorFor(who) {
  const k = String(who || '').trim().toLowerCase();
  if (k === state.userName.toLowerCase()) return validColor(state.userColor) || '#9fd3ff';
  if (k === state.narrator.name.toLowerCase()) return validColor(state.narrator.color) || '#ff8fa3';
  return validColor(findNpc(who)?.color) || 'var(--dialogue)';
}
function matchesKey(haystack, key) {
  const k = String(key || '').trim();
  if (!k) return false;
  const pre = /^\w/.test(k) ? '\\b' : '';
  const post = /\w$/.test(k) ? '\\b' : '';
  return new RegExp(pre + escapeRe(k) + post, 'i').test(haystack);
}
function activeNpcs(msgs = state.messages) {
  const recent = msgs.slice(-8).map(m => m.text).join('\n');
  return state.npcs.filter(n => n.pinned
    || (state.sim && state.sim.enabled && state.sim.locationId && n.sim && n.sim.loc === state.sim.locationId)
    || [n.name, ...(n.aliases || [])].some(a => matchesKey(recent, a)));
}
function activeLore(msgs = state.messages) {
  const recent = msgs.slice(-8).map(m => m.text).join('\n');
  return (state.lore || []).filter(e => e.enabled !== false && String(e.content || '').trim() && (e.pinned || (e.keys || []).some(k => matchesKey(recent, k))));
}
function loreBlock(e) { return `### ${e.title}\n${e.content}`; }

/* ---------- System prompt ---------- */
function npcBlock(n) {
  const aka = n.aliases?.length ? ` (also: ${n.aliases.join(', ')})` : '';
  const lines = FIELDS.filter(f => n[f]).map(f => `${cap(f)}: ${n[f]}`);
  const p = n.portrait;
  if (p) {
    if (p.dress === 'nude') lines.push(`Current clothing: nude${p.wearing ? ` (${p.wearing})` : ''}`);
    else if (p.dress === 'under') lines.push(`Current clothing: underwear${p.wearing ? ` (${p.wearing})` : ''}`);
    else if (p.wearing) lines.push(`Current clothing: ${p.wearing}`);
    if (p.face && p.face !== 'plain') lines.push(`Current expression: ${p.face}`);
  }
  return `### ${n.name}${aka}\n` + lines.join('\n');
}
function npcFormat() {
  const u = state.userName;
  return `<npc name="Name" aliases="comma, separated" color="#rrggbb">
appearance: short plain visual details only (no personality or mood words): build, face, hair, eyes, clothing, distinguishing marks
personality: temperament, speech style, motives
history: background and what has happened with ${u} so far
status: where they are, condition, current attitude toward ${u}
</npc>`;
}

function tagRules() {
  const c = state.cfg, u = state.userName, rules = [];
  if (c.sayTags) {
    const roster = state.npcs.map(n => `${n.name} ${n.color}`).join(', ') || 'none yet';
    rules.push(`Wrap every line of spoken dialogue in a speaker tag: <say who="Name">"Line."</say>. Use the character's exact name (known: ${roster}). Never write dialogue for ${u}.`);
  }
  if (c.npcTags) rules.push(`After the prose, whenever a character first appears or something about them meaningfully changes, add one dossier tag per character:
${npcFormat()}
Include only the fields that are new or changed, each written in full (it replaces the old text). Never make tags for ${u}. For a new character, choose a color readable on a dark background and distinct from the known ones; never change an existing character's color.`);
  if (c.sceneTags) {
    let sceneRule = c.sceneRules || DEFAULT_SCENE_RULES;
    if (state.sim && state.sim.enabled && state.sim.sceneHints) {
      const p = currentPeriod();
      const loc = currentLocation();
      const hint = [
        `${p} (${PERIOD_LIGHT[p]})`,
        loc && `at ${loc.name}`,
        loc && loc.dress && `typical attire: ${loc.dress} unless the prose describes different clothing or undress`
      ].filter(Boolean).join(', ');
      sceneRule += `\n- Reflect the current setting & time of day (${hint}).`;
    }
    rules.push(`End every reply with <scene>an image prompt showing the final moment of your reply</scene>. Rules for the scene prompt:\n${sceneRule}`);
  }
  if (c.portraitTags) {
    rules.push(`For each visible character whose expression, undress, or current clothing is shown or changes, add a portrait tag (separate from <scene>): <portrait who="Exact Name" dress="dressed|under|nude" face="${PORTRAIT_FACES.join('|')}" wearing="current clothing, colors" />. Use wearing="" only when clothing changes or isn't already known.`);
  }
  if (state.sim && state.sim.enabled && typeof simTagRules === 'function') {
    const sr = simTagRules();
    if (sr) rules.push(sr);
  }
  if (!rules.length) return '';
  return '## Output tags (required)\n' + rules.map((r, i) => `${i + 1}. ${r}`).join('\n');
}

/* Built fresh for every reply: recalled memories only go in when something matches. */
function systemPrompt(msgs = state.messages) {
  const npcs = activeNpcs(msgs);
  const lore = activeLore(msgs);
  const sim = typeof simPromptBlock === 'function' ? simPromptBlock(msgs) : '';
  const recall = recallBlock(msgs);
  const tpl = state.systemTemplate;
  const persona = [state.userDesc, state.userLook && `Appearance: ${state.userLook}`].filter(Boolean).join('\n');
  const macros = {
    narrator: state.narrator.name,
    user: state.userName,
    userPersona: persona || '(not specified)',
    style: state.narrator.style || DEFAULT_STYLE,
    scenario: state.narrator.scenario || '(not specified)',
    lore: (lore.length ? lore.map(loreBlock).join('\n\n') : '(none active)') + (sim && !tpl.includes('{{sim}}') ? '\n\n' + sim : ''),
    sim,
    summary: (state.summary || '(nothing yet — the story is just starting)') + (recall && !tpl.includes('{{recall}}') ? '\n\n' + recall : ''),
    recall,
    npcs: npcs.length ? npcs.map(npcBlock).join('\n\n') : '(none in the current scene)',
    tagRules: tagRules()
  };
  macros.char = macros.narrator;
  macros.persona = macros.style;
  return tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in macros ? macros[k] : m));
}
