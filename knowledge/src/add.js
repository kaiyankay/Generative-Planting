// Add knowledge — one entry. The designer first says what they know (a name, a sentence, a list, a table, a file); the dialog
// then shows, deterministically, what it can link and asks only for what that kind of input needs. No AI is connected:
// text is kept word for word, linked only to what the designer confirms; unknown stays unknown.
import { esc, sci, trim, icon, kindLabel } from './ui.js';
import * as A from './analysis.js';
import { planAddPlant, detectSubjects, makeNote, NOTE_KINDS, parseCSV, parseJSONTable, guessNameColumn, planTableImport, planFile } from './ingest.js';

const normWord = s => String(s || '').toLowerCase();
const KIND_CUES = [[/\b(prefer|favourite|favorite|like to use|love)\b|偏好|喜欢/i, 'preference'], [/\b(i saw|observed|noticed|measured|counted|in my garden)\b|观察|看到/i, 'observation'], [/\b(project|client|brief|site requirement)\b|项目/i, 'project_requirement'], [/\b(i use|we use|works|in my experience|always|never|tends to)\b|经验|使用/i, 'practice']];

export class AddDialog {
  constructor(dlg, app) { this.d = dlg; this.app = app; }

  open(ctx = {}) {
    this.ctx = ctx; this.mode = null; this.forced = null; this.file = null; this.table = null;
    this.subjects = new Set(ctx.subjects || []); this.off = new Set(); this.kind = null; this.place = undefined; this.cite = null;
    this.d.innerHTML = `<div class="dhead"><h3>Add knowledge</h3><p>Say what you know — a plant name, a sentence from your practice, a plant list, a table or a document. It is kept as you write it and linked only to what you confirm. No AI reads it in this phase.</p>
      <button class="iconbtn x" data-x aria-label="Close">${icon('close', 16)}</button></div>
      <div class="dbody"><div id="adAbout"></div>
        <textarea class="addbox" id="adText" placeholder="Acer griseum&#10;— or —&#10;In Vancouver gardens Yarrow needs no summer water once established (my projects, 2021–25).&#10;— or paste a plant list or a CSV table">${esc(ctx.text || '')}</textarea>
        <div style="display:flex;gap:18px;align-items:baseline;margin-top:8px;font-size:12px"><label class="btn small quiet" style="cursor:pointer">${icon('file', 14)} Add a file — CSV, JSON, PDF, image…<input type="file" id="adFile" hidden></label><span class="dim" id="adAs"></span></div>
        <div id="adOut"></div></div>`;
    this.d.querySelector('[data-x]').onclick = () => this.close();
    this.ta = this.d.querySelector('#adText');
    this.ta.oninput = () => { this.file = null; this.table = null; this.forced = null; this.update(); };
    this.d.querySelector('#adFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; this.file = f;
      if (/\.(csv|tsv|json)$/i.test(f.name) || /csv|json/.test(f.type)) { const txt = await f.text(); try { this.table = /\.json$/i.test(f.name) ? parseJSONTable(txt) : parseCSV(/\.tsv$/i.test(f.name) ? txt.replace(/\t/g, ',') : txt); this.table.name = f.name; this.forced = 'table'; } catch (err) { this.forced = 'document'; this.err = err.message; } }
      else this.forced = 'document';
      this.update(); };
    if (!this.d.open) this.d.showModal();
    this.update(); this.ta.focus();
  }
  close() { this.d.close(); }

  /** What kind of input this is — by its form only (no language model). */
  interpret(text) {
    if (this.forced) return this.forced;
    const t = text.trim(); if (!t) return null;
    const lines = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (lines.length >= 2 && (lines[0].split(',').length >= 2 || lines[0].includes('\t'))) return 'table';
    if (lines.length >= 3 && lines.every(l => l.length <= 60 && !/[.!?。]$/.test(l) && l.split(/\s+/).length <= 6)) return 'list';
    if (lines.length === 1 && t.length <= 60 && !/[.!?。,;:]/.test(t) && t.split(/\s+/).length <= 5) return 'plant';
    return 'note';
  }

  update() {
    const kb = this.app.kb; const text = this.ta.value; const mode = this.interpret(text); this.mode = mode;
    const about = [...this.subjects].filter(id => kb.state.entities.has(id));
    this.d.querySelector('#adAbout').innerHTML = about.length && mode !== 'plant' ? `<div class="chips" style="margin-bottom:8px"><span class="dim" style="font-size:12px">About</span>${about.map(id => `<span class="chip on">${A.isPlant(kb.state.entities.get(id)) ? sci(kb.label(id)) : esc(kb.label(id))}</span>`).join('')}</div>` : '';
    const as = { plant: 'Read as: a plant name', note: 'Read as: knowledge in your words', list: 'Read as: a list of plant names', table: 'Read as: a table', document: 'Read as: a document' }[mode] || '';
    const alt = mode && mode !== 'document' ? ['plant', 'note', 'list'].filter(m => m !== mode && (m !== 'list' || text.includes('\n'))).map(m => `<button class="btn small quiet" data-as="${m}" style="height:auto">${{ plant: 'plant name', note: 'note', list: 'list' }[m]}</button>`).join(' · ') : '';
    this.d.querySelector('#adAs').innerHTML = as ? `${as}${alt ? ' — or treat as ' + alt : ''}` : '';
    this.d.querySelectorAll('[data-as]').forEach(b => b.onclick = () => { this.forced = b.dataset.as; this.update(); });
    const out = this.d.querySelector('#adOut');
    if (!mode) { out.innerHTML = ''; return; }
    ({ plant: () => this.plant(out, text), note: () => this.note(out, text), list: () => this.list(out, text), table: () => this.tableView(out), document: () => this.document(out) })[mode]();
  }

  // ---- a plant name ----
  plant(out, text) {
    const A_ = this.app; const p = planAddPlant(A_.kb, text);
    let h = `<div class="understood"><h4>Understood</h4>`;
    if (p.status === 'exists') { const e = p.entity; const f = A.plantFacts(A_.kb, e.id);
      h += `<p style="margin:0 0 8px">Already in the knowledge: <b>${e.commonName ? esc(e.commonName) + ' · ' : ''}${sci(e.name)}</b> <span class="dim">(${esc(kindLabel(e))}, ${f ? f.active : 0} records)</span>. Nothing new will be created — and adding knowledge about it never changes the plant count.</p>
        <div class="dfoot"><button class="btn primary mine" data-go="note" data-id="${esc(e.id)}">Write what you know about it</button><button class="btn" data-open="${esc(e.id)}">Open it</button></div>`; }
    else if (p.status === 'ambiguous') h += `<p style="margin:0 0 8px">“${esc(text)}” names more than one: ${p.matches.map(m => `<button class="btn small" data-open="${esc(m.id)}">${sci(m.name)} <span class="dim">${esc(kindLabel(m))}</span></button>`).join(' ')}. Not guessing — open the one you mean, or type the scientific name.</p>`;
    else if (p.status === 'new') h += `<p style="margin:0 0 8px">Not in the knowledge yet. Will add <b>${sci(p.event.entity.name)}</b> as a <span class="mk mk-prov">provisional</span> ${esc(p.event.entity.type)} of yours. Nothing is looked up: height, light, water, flowering and everything else stay unknown until you or a source add a record.</p>
      <div class="dfoot"><button class="btn primary mine" data-addplant>Add plant</button><span class="dim">Then you can write what you know about it.</span></div>`;
    out.innerHTML = h + '</div>';
    out.querySelector('[data-addplant]')?.addEventListener('click', () => { const e = A_.commit(p.event, `Added ${p.event.entity.name}`); if (!e) return; A_.goTo(p.event.entity.id); this.subjects = new Set([p.event.entity.id]); this.ta.value = ''; this.forced = 'note'; this.update(); this.ta.placeholder = `What do you know about ${p.event.entity.name}? (optional — close if nothing yet)`; this.ta.focus(); });
    out.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { this.close(); A_.goTo(b.dataset.open); });
    out.querySelector('[data-go]')?.addEventListener('click', ev => { this.subjects = new Set([ev.currentTarget.dataset.id]); this.ta.value = ''; this.forced = 'note'; this.update(); this.ta.focus(); });
  }

  // ---- knowledge in the designer's words ----
  note(out, text) {
    const A_ = this.app; const kb = A_.kb;
    const det = detectSubjects(kb, text);
    const ids = [...new Set([...this.subjects, ...det.subjects.map(x => x.entity.id)])];
    // candidate new plant names: Latin-looking binomials only (capitalised genus + lowercase epithet that is not an English word), never a known name
    const STOP = new Set(['for', 'and', 'the', 'with', 'into', 'from', 'that', 'this', 'when', 'once', 'needs', 'need', 'grows', 'does', 'did', 'was', 'were', 'are', 'has', 'have', 'had', 'can', 'will', 'self', 'seeds', 'plantings', 'planting', 'beds', 'gardens', 'garden', 'is', 'in', 'on', 'at', 'as', 'but', 'not', 'very', 'well', 'also', 'here', 'there', 'they', 'them', 'its', 'our', 'my', 'your', 'works', 'looks', 'likes', 'prefers']);
    const known = new Set(det.subjects.map(x => normWord(x.matched)));
    const unknown = [...new Set((text.match(/\b[A-Z][a-z]{2,} [a-z]{3,}(?: ['‘][^'’]+['’])?/g) || []).filter(n => { const [g, ep] = n.split(' '); return !STOP.has(ep) && /(us|um|a|ae|is|ii|i|ia|ens|ans|ata|ensis|oides|ifolia|iflora|osa|ana|ina)$/.test(ep) && kb.resolveName(g).status === 'none' && ![...known].some(k => k.includes(g.toLowerCase())) && kb.resolveName(n).status === 'none'; }))];
    const cue = KIND_CUES.find(([re]) => re.test(text)); const kind = this.kind || cue?.[1] || 'note';
    const places = [...kb.state.entities.values()].filter(e => e.facet === 'place');
    const placeHit = places.find(p => [p.name, ...(p.aliases || [])].some(a => a.length > 3 && new RegExp('\\b' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text)));
    const place = this.place !== undefined ? this.place : placeHit?.id || null;
    let h = `<div class="understood"><h4>About</h4><div class="chips">${ids.map(id => `<button class="chip ${this.off.has(id) ? 'off' : 'on'}" data-s="${esc(id)}" title="${this.off.has(id) ? 'not linked — click to link' : 'linked — click to unlink'}">${A.isPlant(kb.state.entities.get(id)) ? sci(kb.label(id)) : esc(kb.label(id))}</button>`).join('') || '<span class="dim" style="font-size:12px">No plant named yet — it can stand alone as general knowledge.</span>'}
      ${unknown.map(n => `<button class="chip" data-new="${esc(n)}" title="add as a new provisional plant and link it">+ ${sci(n)} <span class="dim">new plant</span></button>`).join('')}</div>
      <div class="search" style="margin:8px 0 0;max-width:340px"><input id="adSubj" placeholder="Link another plant or topic…"><div class="suggest" id="adSug" hidden></div></div>
      ${det.ambiguous.length ? `<p class="dim" style="font-size:12px;margin:6px 0 0">Not linked because the name is ambiguous: ${det.ambiguous.map(a => esc(a.name)).join(', ')}.</p>` : ''}
      <h4>This is</h4><div class="choice">${Object.entries(NOTE_KINDS).map(([k, l]) => `<button role="radio" data-k="${k}" aria-checked="${k === kind}">${esc(l.split(' (')[0])}</button>`).join('')}</div>${cue && !this.kind ? `<p class="dim" style="font-size:11px;margin:4px 0 0">pre-selected from the word “${esc(text.match(cue[0])[0])}” in your text — change it if it is wrong</p>` : ''}
      <h4>Where it applies</h4><select id="adPlace" style="border:0;border-bottom:1px solid var(--rule-2);padding:4px 0;min-width:240px"><option value="">not stated</option>${places.map(p => `<option value="${esc(p.id)}" ${p.id === place ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>${placeHit && this.place === undefined ? ` <span class="dim" style="font-size:11px">from “${esc(placeHit.name)}” in your text</span>` : ''}
      <div style="margin-top:10px">${this.cite ? `<div class="form" style="grid-template-columns:1fr 1fr;display:grid;gap:10px"><label>Reference you rely on<input id="adCite" value="${esc(this.cite.text || '')}" placeholder="e.g. Rainer & West 2015, p. 112"></label><label>Link<input id="adCiteUrl" value="${esc(this.cite.url || '')}" placeholder="https://…"></label></div>` : `<button class="btn small quiet" data-cite>+ cite a reference</button>`}</div>
      <div class="dfoot"><button class="btn primary mine" data-save>Save to my knowledge</button><span class="dim">Kept word for word, marked as yours; no trait is derived from it.</span></div></div>`;
    out.innerHTML = h;
    out.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const id = b.dataset.s; this.off.has(id) ? this.off.delete(id) : this.off.add(id); this.subjects.add(id); this.update(); });
    out.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { this.kind = b.dataset.k; this.update(); });
    out.querySelector('#adPlace').onchange = e => { this.place = e.target.value || null; };
    out.querySelector('[data-cite]')?.addEventListener('click', () => { this.cite = { text: '', url: '' }; this.update(); });
    out.querySelectorAll('[data-new]').forEach(b => b.onclick = () => { const p = planAddPlant(kb, b.dataset.new); if (p.status === 'new' && A_.commit(p.event, `Added ${p.event.entity.name}`)) { this.subjects.add(p.event.entity.id); this.update(); } });
    const inp = out.querySelector('#adSubj'); const sug = out.querySelector('#adSug');
    inp.oninput = () => { const r = kb.searchEntities(inp.value, { limit: 8, types: ['plant', 'cultivar', 'topic', 'planting_system', 'list'] }); sug.hidden = !inp.value.trim() || !r.length;
      sug.innerHTML = r.map(x => `<button data-id="${esc(x.id)}">${sci(x.name)}<span class="t">${esc(x.type)}</span></button>`).join('');
      sug.querySelectorAll('button').forEach(b => b.onclick = () => { this.subjects.add(b.dataset.id); this.off.delete(b.dataset.id); this.update(); }); };
    out.querySelector('[data-save]').onclick = () => {
      const subjects = ids.filter(id => !this.off.has(id));
      const cite = this.cite ? { text: out.querySelector('#adCite')?.value.trim(), url: out.querySelector('#adCiteUrl')?.value.trim() } : null;
      let ev; try { ev = makeNote(kb, { text, subjectIds: subjects, kind, place: out.querySelector('#adPlace').value || null }); } catch (e) { A_.toast(e.message); return; }
      if (cite?.text || cite?.url) ev.record.cites = cite;
      if (A_.commit(ev, 'Saved to your knowledge')) { this.close(); A_.select({ kind: 'record', id: ev.record.id }); }
    };
  }

  // ---- lists and tables ----
  list(out, text) {
    const rows = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(x => [x]);
    this.table = { name: 'pasted list', columns: ['plant name'], rows }; this.tableView(out, true);
  }
  tableView(out, isList = false) {
    const A_ = this.app; const t = this.table; if (!t) { out.innerHTML = ''; return; }
    const nc = this.nameCol && t.columns.includes(this.nameCol) ? this.nameCol : guessNameColumn(t.columns);
    out.innerHTML = `<div class="understood"><h4>Understood: ${t.rows.length} rows${t.columns.length > 1 ? ` · ${t.columns.length} columns (${t.columns.map(esc).join(', ')})` : ''}</h4>
      <div class="form" style="grid-template-columns:1fr 1fr;display:grid;gap:12px">
        <label>Title of this ${isList ? 'list' : 'table'} <b style="color:var(--mine-ink)">*</b><input id="tTitle" value="${esc(this.tTitle ?? '')}" placeholder="e.g. Perennials for dry slopes (my practice)"></label>
        <label>Where it comes from <b style="color:var(--mine-ink)">*</b><input id="tSrc" value="${esc(this.tSrc ?? '')}" placeholder="e.g. my nursery list 2025 · or a book, a lecture"></label>
        ${t.columns.length > 1 ? `<label>Column with plant names<select id="tName">${t.columns.map(c => `<option ${c === nc ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
        <label>It is<select id="tMode"><option value="list">a named list (membership only)</option>${t.columns.length > 1 ? `<option value="observations" ${this.tMode === 'observations' ? 'selected' : ''}>observations / measurements (values kept as typed)</option>` : ''}</select></label></div>
      <div id="tPrev"></div>
      <div class="dfoot"><button class="btn primary mine" id="tGo" disabled>Import</button><span class="dim" id="tHint">A title and where it comes from are needed — they stay with every row.</span></div></div>`;
    const prev = () => {
      this.tTitle = out.querySelector('#tTitle').value; this.tSrc = out.querySelector('#tSrc').value; this.tMode = out.querySelector('#tMode').value; this.nameCol = out.querySelector('#tName')?.value || t.columns[0];
      const plan = planTableImport(A_.kb, { fileName: t.name, columns: t.columns, rows: t.rows, nameColumn: this.nameCol, mode: this.tMode, title: this.tTitle.trim() || t.name, sourceName: this.tSrc.trim() });
      const c = { matched: 0, fresh: 0, un: plan.unmatched.length, dup: 0 }; for (const p of plan.preview) { if (p.status?.startsWith('matched')) c.matched++; else if (p.status?.startsWith('new (provisional')) c.fresh++; if (/same plant as row/.test(p.status || '')) c.dup++; }
      out.querySelector('#tPrev').innerHTML = `<p style="font-size:12px;margin:12px 0 4px">${c.matched} rows link to plants already known · ${c.fresh} become new provisional plants · ${c.un ? `<b>${c.un} not linked</b> (kept in the table, not counted as knowledge)` : '0 not linked'}${c.dup ? ` · ${c.dup} name another row's plant (one membership, both rows kept)` : ''}. ${this.tMode === 'list' ? 'Being on a list is recorded as membership only — never as compatibility or co-occurrence.' : 'Numeric columns are kept as typed; no score is computed.'}</p>
        <div class="prev"><table><thead><tr><th>#</th><th>${esc(this.nameCol)}</th><th>links to</th></tr></thead><tbody>${plan.preview.slice(0, 120).map(p => `<tr><td class="dim">${p.row + 1}</td><td>${esc(p.raw)}</td><td>${p.entityId ? `${sci(A_.kb.label(p.entityId))} <span class="dim">${esc(p.status)}</span>` : `<span class="mk mk-excl">${esc(p.status)}</span>${p.candidates?.length ? ` <span class="dim">(${p.candidates.map(id => esc(A_.kb.label(id))).join(' / ')})</span>` : ''}`}</td></tr>`).join('')}</tbody></table></div>`;
      const ok = this.tTitle.trim() && this.tSrc.trim(); out.querySelector('#tGo').disabled = !ok; out.querySelector('#tHint').hidden = !!ok;
      this.plan = plan;
    };
    ['#tTitle', '#tSrc'].forEach(s => out.querySelector(s).oninput = prev); ['#tName', '#tMode'].forEach(s => { const el = out.querySelector(s); if (el) el.onchange = prev; });
    prev();
    out.querySelector('#tGo').onclick = () => { const plan = this.plan; if (A_.commit(plan.events[0], `Imported ${this.tTitle.trim()}`)) { this.close(); const id = plan.listId || plan.datasetId; A_.select({ kind: 'entity', id }); } };
  }

  // ---- a document we cannot read here ----
  document(out) {
    const A_ = this.app; const f = this.file;
    if (!f) { out.innerHTML = ''; return; }
    out.innerHTML = `<div class="understood"><h4>${esc(f.name)} · ${Math.round(f.size / 1024)} KB</h4>${this.err ? `<p class="note warn">${esc(this.err)} — kept as a document instead.</p>` : ''}
      <p style="margin:0 0 8px;font-size:12px">Stored in this browser (and in your exports). Its contents are <b>not</b> extracted: no parser or AI service is connected here. Its name and your note become searchable.</p>
      <div class="form"><label>What it is and why it matters<input id="fNote" placeholder="e.g. Metro Vancouver drought plan 2023, section on irrigation"></label></div>
      <div class="dfoot"><button class="btn primary mine" id="fGo">Attach</button></div></div>`;
    out.querySelector('#fGo').onclick = async () => {
      const plan = planFile(A_.kb, f, { subjectIds: [...this.subjects], note: out.querySelector('#fNote').value.trim() });
      await A_.store.putFile({ id: plan.fileId, name: f.name, type: f.type, size: f.size, blob: f });
      if (A_.commit(plan.event, 'Document attached')) this.close();
    };
  }
}
