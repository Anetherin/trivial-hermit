/* ---------- Long-term memory vault ----------
   Each compaction also files a detailed note of the messages it folds away (state.vault: {from, to, text}).
   Every reply, the notes that share the most uncommon words with the last few messages are pulled back into the
   prompt ({{recall}}), so older moments come back when they matter without keeping everything in context.
   Matching is plain keyword scoring (TF-IDF style): no embeddings, no extra API calls. */

const STOP = new Set(('the and for are but not you your yours she her hers him his they them their theirs its this that these those ' +
  'with from into onto over under about after before then than when where what which who whom whose while there here have has had ' +
  'was were been being will would could should shall may might must can just only also very more most some any all each every ' +
  'one two our ours out off down upon again once still even back away well like said says say asked asks tell told know knew ' +
  'think thought look looks looked looking eyes hand hands face voice smile smiles smiled turn turns turned feel feels felt ' +
  'something nothing anything everything someone anyone little long moment moments way how why yes yeah okay now too own same').split(' '));

function memWords(text) {
  return (String(text || '').toLowerCase().replace(/<[^>]+>/g, ' ').match(/[a-zÀ-ɏ][a-zÀ-ɏ'-]{2,}/g) || [])
    .map(w => w.replace(/'s$/, '')).filter(w => !STOP.has(w));
}

/* The vault notes that best match the recent messages, best first. */
function recallNotes(msgs, k = state.cfg.recallK) {
  const vault = state.vault || [];
  if (!state.cfg.recall || !vault.length || !(k > 0)) return [];
  const query = new Map(), names = new Set();
  msgs.slice(-3).forEach((m, i, arr) => {
    const weight = i === arr.length - 1 ? 2 : 1; /* the latest message counts double */
    for (const w of memWords(m.text)) query.set(w, Math.max(query.get(w) || 0, weight));
    for (const w of memWords((String(m.text || '').match(/\b[A-Z][a-z\u00e0-\u024f'-]{2,}/g) || []).join(' '))) names.add(w);
  });
  if (!query.size) return [];
  const docs = vault.map(v => { const tf = new Map(); const ws = memWords(v.text); ws.forEach(w => tf.set(w, (tf.get(w) || 0) + 1)); return { v, tf, len: ws.length }; });
  const avg = docs.reduce((a, d) => a + d.len, 0) / docs.length || 1;
  const df = new Map();
  docs.forEach(d => d.tf.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
  const N = docs.length;
  return docs.map(d => {
    let score = 0, hits = 0, named = false;
    query.forEach((weight, w) => {
      const tf = d.tf.get(w);
      if (!tf) return;
      const idf = Math.log((N + 1) / df.get(w)); /* rare words count, words in every note count ~0; still works with one note */
      score += weight * idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * d.len / avg));
      hits++;
      if (names.has(w)) named = true;
    });
    return { v: d.v, score, hits, named };
  }).filter(r => r.score >= state.cfg.recallMin && (r.hits >= 2 || r.named)) /* a single shared word must be a name or place */
    .sort((a, b) => b.score - a.score).slice(0, k).map(r => r.v);
}

function recallBlock(msgs) {
  const notes = recallNotes(msgs);
  if (!notes.length) return '';
  return '## Recalled from earlier\n(Older moments that may matter right now; the story so far still takes priority.)\n' +
    notes.map(v => `- ${v.text.replace(/\s*\n+\s*/g, ' ')}`).join('\n');
}

function renderVault() {
  const box = byId('vaultList');
  if (!box) return;
  const vault = state.vault || [];
  byId('vaultCount').textContent = vault.length ? `(${vault.length})` : '(empty)';
  box.innerHTML = vault.map((v, i) => `<div class="vault"><div class="row"><small style="flex:1">messages ${v.from + 1}–${v.to}</small><button data-vdel="${i}" class="mini">✕</button></div><textarea data-vi="${i}" rows="4">${escText(v.text)}</textarea></div>`).join('');
}
