/* ---------- Reading tags out of replies ---------- */
function attr(attrs, name) {
  const m = attrs.match(new RegExp(name + '\\s*=\\s*' + QUOTE + '([^' + QUOTE + ']*)' + QUOTE, 'i'));
  return m ? m[1].trim() : '';
}
function parseReply(raw) {
  const updates = [];
  const simUpdates = [];
  let scene = '';
  let text = raw.replace(/<npc\b([^>]*)>([\s\S]*?)<\/npc>/gi, (_, attrs, body) => {
    const u = { name: attr(attrs, 'name'), aliases: attr(attrs, 'aliases'), color: attr(attrs, 'color'), fields: {} };
    let cur = null;
    for (const line of body.split('\n')) {
      const m = line.match(/^\s*(appearance|personality|history|status)\s*:\s*(.*)$/i);
      if (m) { cur = m[1].toLowerCase(); u.fields[cur] = m[2].trim(); }
      else if (cur && line.trim()) u.fields[cur] += ' ' + line.trim();
    }
    updates.push(u);
    return '';
  });
  text = text.replace(/<sim>([\s\S]*?)<\/sim>/gi, (_, body) => {
    if (typeof parseSimBody === 'function') simUpdates.push(...parseSimBody(body));
    return '';
  });
  text = text.replace(/<scene>([\s\S]*?)<\/scene>/gi, (_, s) => { scene = s.trim(); return ''; });
  text = text.replace(/<\/?(npc|scene|sim)\b[^>]*>/gi, '').trim();
  return { text, updates, scene, simUpdates };
}

function applyUpdate(u) {
  if (!u.name) return null;
  const k = u.name.toLowerCase();
  if (k === state.userName.toLowerCase() || k === state.narrator.name.toLowerCase()) return null;
  const aliases = u.aliases ? u.aliases.split(',').map(s => s.trim()).filter(Boolean) : [];
  let n = findNpc(u.name);
  if (!n) {
    n = Object.assign(blankNpc(u.name), { aliases });
    FIELDS.forEach(f => n[f] = u.fields[f] || '');
    n.color = validColor(u.color) || nextColor();
    state.npcs.push(n);
    return { name: n.name, kind: 'added' };
  }
  if (n.locked) {
    n.pending = Object.assign(n.pending || {}, u.fields);
    if (aliases.length) n.pending.aliases = aliases.join(', ');
    return { name: n.name, kind: 'suggestion pending' };
  }
  FIELDS.forEach(f => { if (u.fields[f]) n[f] = u.fields[f]; });
  n.aliases = [...new Set([...(n.aliases || []), ...aliases])];
  return { name: n.name, kind: 'updated' };
}

/* ---------- Image prompts: fill each named character's looks in ---------- */
function expandScene(scene) {
  let out = String(scene || '');
  const simHints = !!(state.sim && state.sim.enabled && state.sim.sceneHints);
  const loc = simHints && typeof currentLocation === 'function' ? currentLocation() : null;
  const hasAttire = simHints && /\b(wearing|dressed|bikini|swimsuit|swimwear|towel|robe|yukata|kimono|pajama|lingerie|underwear|nude|naked|topless|undressed|unclothed|bare|gown|suit|uniform|apron)\b/i.test(out);
  const people = [{ names: [state.userName], look: state.userLook }, ...state.npcs.map(n => ({ names: [n.name, ...(n.aliases || [])], look: n.appearance }))];
  for (const p of people) {
    let look = String(p.look || '').trim().replace(/\s+/g, ' ').slice(0, 400);
    if (!look) continue;
    if (simHints) {
      if (hasAttire) {
        look = look.replace(/,?\s*usually wears .*$/i, '').trim();
      } else if (loc && loc.dress) {
        if (/usually wears .*$/i.test(look)) look = look.replace(/usually wears .*$/i, `wearing ${loc.dress}`);
        else look += `, wearing ${loc.dress}`;
      }
    }
    if (!look) continue;
    for (const nm of p.names.filter(Boolean)) {
      const re = new RegExp('\\b' + escapeRe(nm) + '\\b', 'i');
      if (re.test(out)) { out = out.replace(re, m => `${m} (${look})`); break; }
    }
  }
  if (simHints && out.trim()) {
    const hasLight = /\b(morning|afternoon|sunset|golden[- ]hour|evening|night|moonlight|dusk|dawn|twilight|lantern|candlelight|sunlight)\b/i.test(out);
    const light = typeof currentPeriod === 'function' ? PERIOD_LIGHT[currentPeriod()] : '';
    if (!hasLight && light) out += `, ${light}`;
  }
  return out;
}
function setScene(scene) {
  if (!scene) return;
  state.lastScene = expandScene(scene);
  byId('imgPrompt').value = state.lastScene;
}
