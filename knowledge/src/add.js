// "+ Add knowledge": one entry, four inputs. Every path shows what will change before it saves.
import { esc, trim } from './ui.js';
import { planAddPlant, detectSubjects, makeNote, NOTE_KINDS, parseCSV, parseJSONTable, guessNameColumn, planTableImport, planFile } from './ingest.js';

export class AddDialog {
  constructor(dlg, app) { this.d = dlg; this.app = app; this.tab = 'plant'; this.ctx = {}; }

  open(tab = 'plant', ctx = {}) {
    this.tab = tab; this.ctx = ctx; this.table = null; this.extraSubjects = new Set(ctx.subjects || []); this.offSubjects = new Set();
    this.render();
    if (!this.d.open) this.d.showModal();
    this.d.querySelector('[autofocus]')?.focus();
  }
  close() { this.d.close(); }

  render() {
    const T = { plant: 'Plant name', note: 'Note / experience', table: 'Table (CSV / JSON)', file: 'Document' };
    this.d.innerHTML = `<div class="ihead"><span class="kind">Add knowledge</span><button class="x" aria-label="Close">×</button><h3>${esc({ plant: 'Add a plant', note: 'Add what you know', table: 'Import a table', file: 'Attach a document' }[this.tab])}</h3></div>
      <div class="addtabs seg small" role="group">${Object.entries(T).map(([k, l]) => `<button data-t="${k}" aria-pressed="${k === this.tab}">${l}</button>`).join('')}</div>
      <div class="ibody" id="addBody"></div>`;
    this.d.querySelector('.x').onclick = () => this.close();
    this.d.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.render(); });
    const body = this.d.querySelector('#addBody');
    ({ plant: () => this.plant(body), note: () => this.note(body), table: () => this.tableTab(body), file: () => this.file(body) })[this.tab]();
  }

  plant(body) {
    const A = this.app;
    body.innerHTML = `<div class="form"><label>Scientific or common name<input id="apName" autofocus placeholder="e.g. Acer griseum, Yarrow, Kinnikinnick" value="${esc(this.ctx.name || '')}"></label>
      <div id="apRes"></div><div class="iactions"><button class="btn primary" id="apGo" disabled>Add plant</button></div>
      <div class="muted" style="font-size:12px">Names are matched against every scientific name, synonym and common name already in the base. A new name becomes a <b>provisional</b> plant with no attributes: nothing is looked up or invented. You can then add notes, tables or sources to it.</div></div>`;
    const inp = body.querySelector('#apName'); const res = body.querySelector('#apRes'); const go = body.querySelector('#apGo');
    const upd = () => {
      const p = planAddPlant(A.kb, inp.value); this.plan = p; go.disabled = p.status !== 'new';
      if (p.status === 'empty') res.innerHTML = '';
      else if (p.status === 'exists') res.innerHTML = `<div class="okbox">Already in the knowledge base as <a href="#" data-open="${esc(p.entity.id)}"><i>${esc(p.entity.name)}</i></a> (${esc(p.entity.status)}${p.entity.origin === 'user' ? ', yours' : ''}). Nothing new will be created.</div>`;
      else if (p.status === 'ambiguous') res.innerHTML = `<div class="warnbox">“${esc(inp.value)}” names more than one plant: ${p.matches.map(m => `<a href="#" data-open="${esc(m.id)}"><i>${esc(m.name)}</i></a>`).join(', ')}. Not guessing — open the one you mean or type the scientific name.</div>`;
      else res.innerHTML = `<div class="okbox">Not in the base. Will add <b><i>${esc(p.event.entity.name)}</i></b> as a provisional ${esc(p.event.entity.type)} (id <span class="mono">${esc(p.event.entity.id)}</span>). All attributes stay unknown until a record supports them.</div>`;
      res.querySelectorAll('[data-open]').forEach(a => a.onclick = ev => { ev.preventDefault(); this.close(); A.select({ kind: 'entity', id: a.dataset.open }); A.setFocus(a.dataset.open); });
    };
    inp.oninput = upd; upd();
    inp.onkeydown = e => { if (e.key === 'Enter' && !go.disabled) go.click(); };
    go.onclick = () => { if (this.plan?.status !== 'new') return; const e = A.commit(this.plan.event, `Added ${this.plan.event.entity.name}`); if (e) { this.close(); A.setFocus(this.plan.event.entity.id); A.select({ kind: 'entity', id: this.plan.event.entity.id }); } };
  }

  note(body) {
    const A = this.app; const kb = A.kb;
    const places = [...kb.state.entities.values()].filter(e => e.facet === 'place');
    body.innerHTML = `<div class="form">
      <label>What do you know? (saved word for word)<textarea id="anText" autofocus placeholder="e.g. I use Yarrow in Vancouver projects; I prefer it for low-irrigation plantings.">${esc(this.ctx.text || '')}</textarea></label>
      <div><div class="muted" style="font-size:11.5px;margin-bottom:3px">About <span class="faint">— names found in your text are suggested; click to include or leave out</span></div><div id="anSubj"></div>
        <div class="search" style="margin-top:6px;max-width:320px"><input id="anAdd" placeholder="Add a subject…" style="padding-left:10px"><div class="suggest" id="anSug" hidden></div></div></div>
      <label>Kind<select id="anKind">${Object.entries(NOTE_KINDS).map(([k, l]) => `<option value="${k}" ${k === (this.ctx.kind || 'practice') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label>Applies to<select id="anScope"><option value="personal">my practice in general (personal layer)</option><option value="project">one project only</option></select></label>
      <label id="anProjL" hidden>Project name<input id="anProj" placeholder="e.g. False Creek courtyard"></label>
      <label>Place (optional)<select id="anPlace"><option value="">not stated</option>${places.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
      <div class="warnbox">No AI extraction is connected in this phase. Your text is stored verbatim and linked only to the subjects you confirm above; it is marked “not extracted”, and no plant trait is derived from it.</div>
      <div class="iactions"><button class="btn primary" id="anGo">Save to my knowledge</button></div></div>`;
    const ta = body.querySelector('#anText'); const sj = body.querySelector('#anSubj');
    const drawSubj = () => {
      const det = detectSubjects(kb, ta.value);
      this.detected = det.subjects.map(x => x.entity.id);
      const all = [...new Set([...this.detected, ...this.extraSubjects])];
      sj.innerHTML = (all.length ? all.map(id => `<button class="chip ${this.offSubjects.has(id) ? '' : 'mine'}" data-s="${esc(id)}" style="border:0;cursor:pointer" title="${this.offSubjects.has(id) ? 'left out — click to include' : 'included — click to leave out'}">${this.offSubjects.has(id) ? '○' : '●'} ${esc(kb.label(id))}</button>`).join('') : '<span class="faint">no subject yet — the note can stand alone</span>')
        + (det.ambiguous.length ? `<div class="faint" style="font-size:11.5px">Not linked (ambiguous): ${det.ambiguous.map(a => esc(a.name)).join(', ')}</div>` : '');
      sj.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const id = b.dataset.s; this.offSubjects.has(id) ? this.offSubjects.delete(id) : this.offSubjects.add(id); drawSubj(); });
    };
    ta.oninput = drawSubj; drawSubj();
    const add = body.querySelector('#anAdd'); const sug = body.querySelector('#anSug');
    add.oninput = () => { const r = kb.searchEntities(add.value, { limit: 8, types: ['plant', 'cultivar', 'topic', 'planting_system', 'list', 'dataset'] });
      sug.hidden = !r.length || !add.value.trim(); sug.innerHTML = r.map(x => `<button data-id="${esc(x.id)}"><i>${esc(x.name)}</i><span class="t">${esc(x.type)}</span></button>`).join('');
      sug.querySelectorAll('button').forEach(b => b.onclick = () => { this.extraSubjects.add(b.dataset.id); this.offSubjects.delete(b.dataset.id); add.value = ''; sug.hidden = true; drawSubj(); }); };
    const sc = body.querySelector('#anScope'); sc.onchange = () => { body.querySelector('#anProjL').hidden = sc.value !== 'project'; };
    body.querySelector('#anGo').onclick = () => {
      const subjects = [...new Set([...this.detected, ...this.extraSubjects])].filter(id => !this.offSubjects.has(id));
      let ev;
      try { ev = makeNote(kb, { text: ta.value, subjectIds: subjects, kind: body.querySelector('#anKind').value, scope: sc.value, project: body.querySelector('#anProj')?.value, place: body.querySelector('#anPlace').value || null, revisesId: this.ctx.about }); }
      catch (e) { this.app.toast(e.message); return; }
      const e = A.commit(ev, 'Saved to your knowledge'); if (e) { this.close(); A.select({ kind: 'record', id: ev.record.id }); }
    };
  }

  tableTab(body) {
    body.innerHTML = `<div class="form">
      <label>CSV or JSON file<input type="file" id="atFile" accept=".csv,.tsv,.json,text/csv,application/json"></label>
      <label>…or paste CSV<textarea id="atPaste" placeholder="name,notes&#10;Achillea millefolium,…"></textarea></label>
      <div id="atCfg"></div></div>`;
    const load = (name, text) => {
      try { const t = /\.json$/i.test(name) || /^\s*[[{]/.test(text) ? parseJSONTable(text) : parseCSV(/\.tsv$/i.test(name) ? text.replace(/\t/g, ',') : text); this.table = { name, ...t }; this.tableCfg(body.querySelector('#atCfg')); }
      catch (e) { body.querySelector('#atCfg').innerHTML = `<div class="warnbox">${esc(e.message)}</div>`; }
    };
    body.querySelector('#atFile').onchange = async e => { const f = e.target.files[0]; if (f) load(f.name, await f.text()); };
    body.querySelector('#atPaste').oninput = e => { if (e.target.value.trim()) load('pasted table', e.target.value); };
  }

  tableCfg(host) {
    const A = this.app; const t = this.table; const nc = guessNameColumn(t.columns);
    host.innerHTML = `<div class="okbox">${t.rows.length} rows · ${t.columns.length} columns: ${t.columns.map(esc).join(', ')}</div>
      <label>Title<input id="atTitle" value="${esc(t.name.replace(/\.(csv|tsv|json)$/i, ''))}"></label>
      <label>Source (who published it, where it came from)<input id="atSrc" placeholder="e.g. Rainer & West lecture, 2024 — local copy"></label>
      <label>Source link (optional)<input id="atUrl" placeholder="https://…"></label>
      <label>Column with plant names<select id="atName">${t.columns.map(c => `<option ${c === nc ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label>What is it?<select id="atMode"><option value="list">A named plant list (membership only)</option><option value="observations">Observations / measurements (one row per plant)</option></select></label>
      <label>Scope / notes<input id="atNote" placeholder="e.g. lists by site habitat; eastern US practice"></label>
      <div id="atPrev"></div><div class="iactions"><button class="btn primary" id="atGo">Import</button></div>`;
    const prev = () => {
      const plan = this.planTable(host);
      const c = { matched: 0, new: 0, amb: 0 }; for (const p of plan.preview) { if (p.status === 'matched') c.matched++; else if (p.status?.startsWith('new')) c.new++; else if (p.status === 'ambiguous') c.amb++; }
      host.querySelector('#atPrev').innerHTML = `<div class="muted" style="font-size:12px;margin-top:4px">${c.matched} rows match existing entities · ${c.new} become provisional plants · ${c.amb} ambiguous (kept, not linked). ${host.querySelector('#atMode').value === 'list' ? 'Each row becomes one <b>listed_in</b> record. Being on the same list is <b>not</b> recorded as co-occurrence or compatibility.' : `Numeric columns kept as typed: ${plan.numericCols.map(esc).join(', ') || 'none'}. No score is computed.`}</div>
        <div class="prev"><table><thead><tr><th>#</th><th>${esc(host.querySelector('#atName').value)}</th><th>→</th></tr></thead><tbody>${plan.preview.slice(0, 80).map(p => `<tr><td class="faint">${p.row + 1}</td><td>${esc(p.raw)}</td><td>${p.status === 'matched' ? `<b>${esc(A.kb.label(p.entityId))}</b>` : p.status?.startsWith('new') ? `<span style="color:var(--mine)">${esc(p.status)}</span>` : `<span class="flag">${esc(p.status)}</span>`}</td></tr>`).join('')}</tbody></table></div>`;
    };
    ['#atName', '#atMode'].forEach(s => host.querySelector(s).onchange = prev); prev();
    host.querySelector('#atGo').onclick = () => {
      const plan = this.planTable(host);
      const e = A.commit(plan.events[0], `Imported ${t.rows.length} rows`);
      if (e) { this.close(); const id = plan.listId || plan.datasetId; A.rows = 'set:' + id; A.setFocus(id); A.select({ kind: 'entity', id }); }
    };
  }

  planTable(host) {
    const t = this.table;
    return planTableImport(this.app.kb, { fileName: t.name, columns: t.columns, rows: t.rows, nameColumn: host.querySelector('#atName').value, mode: host.querySelector('#atMode').value,
      title: host.querySelector('#atTitle').value.trim() || t.name, sourceName: host.querySelector('#atSrc').value.trim(), sourceUrl: host.querySelector('#atUrl').value.trim(), note: host.querySelector('#atNote').value.trim() });
  }

  file(body) {
    body.innerHTML = `<div class="form"><label>Document (PDF, image, Word…)<input type="file" id="afFile" autofocus></label>
      <label>What is it / why it matters<input id="afNote" placeholder="e.g. Metro Vancouver drinking water conservation plan, 2021"></label>
      <div class="warnbox">The file is stored in this browser only (and in exports). No parser or AI service is connected here, so its contents are <b>not</b> extracted; only its name and your note become searchable.</div>
      <div class="iactions"><button class="btn primary" id="afGo">Attach</button></div></div>`;
    body.querySelector('#afGo').onclick = async () => {
      const f = body.querySelector('#afFile').files[0]; if (!f) return this.app.toast('Choose a file first');
      const plan = planFile(this.app.kb, f, { subjectIds: this.ctx.subjects || [], note: body.querySelector('#afNote').value.trim() });
      await this.app.store.putFile({ id: plan.fileId, name: f.name, type: f.type, size: f.size, blob: f });
      if (this.app.commit(plan.event, 'Document attached')) this.close();
    };
  }
}
