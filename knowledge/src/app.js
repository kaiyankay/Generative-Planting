// Dynamic Knowledge Canvas — app shell. One KB (Base + personal events), three views, one inspector.
import { KB } from './kb.js';
import { Store, exportWorkspace, importWorkspace } from './store.js';
import { GraphView } from './graph.js';
import { MatrixView, TableView } from './views.js';
import { Inspector } from './inspector.js';
import { AddDialog } from './add.js';
import { esc, download, fmtTime, trim } from './ui.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);

class App {
  async init() {
    const [seed, sm] = await Promise.all([fetch('data/seed.json').then(r => r.json()), fetch('data/species_map.json').then(r => r.json())]);
    this.kb = new KB(seed, sm);
    this.kbBase = new KB(seed, sm);                  // the read-only Base, for the "Base" layer and diffs
    this.store = await new Store(/^gp-knowledge-test[\w-]*$/.test(params.get('db') || '') ? params.get('db') : undefined).init();
    if (params.get('fresh') === '1' && this.store.name !== 'gp-knowledge') await this.store.clearAll();   // only test databases can be wiped from a URL
    this.kb.setEvents(await this.store.loadEvents());
    this.kb.traces = await this.store.loadTraces();
    this.kb.onChange(info => { if (info.type === 'trace') this.store.saveTrace(info.trace); });
    Object.assign(this, { view: params.get('view') || 'graph', layer: params.get('layer') || 'all', focus: params.get('focus') || null, sel: null, lens: params.get('lens') || 'water',
      rows: params.get('rows') || 'base', q: params.get('q') || '', expanded: new Set(), fresh: { nodes: new Set(), edges: new Set() }, dataset: 'ds:robertson-1929' });
    if (params.get('sel')) this.sel = { kind: params.get('selkind') || 'entity', id: params.get('sel') };
    if (params.get('cell')) { const [entity, predicate] = params.get('cell').split('|'); this.sel = { kind: 'cell', entity, predicate }; }
    this.graph = new GraphView($('#graph'), this);
    this.matrix = new MatrixView($('#matrix'), this);
    this.table = new TableView($('#table'), this);
    this.inspector = new Inspector($('#inspector'), this);
    this.add = new AddDialog($('#add'), this);
    this.bindChrome();
    this.setView(this.view, true);
    this.inspector.render();
    this.renderCounts();
    $('#loading').remove();
    window.GPK = this.publicApi();
    window.GPKApp = this;
    document.documentElement.dataset.ready = '1';
  }

  kbView() { return this.layer === 'base' ? this.kbBase : this.kb; }

  publicApi() {
    const kb = this.kb;
    const api = {
      getEntity: id => kb.getEntity(id), searchEntities: (q, o) => kb.searchEntities(q, o), getRecords: o => kb.getRecords(o), searchKnowledge: o => kb.searchKnowledge(o),
      getDataset: id => kb.getDataset(id), getEvidence: ids => kb.getEvidence(ids), getNeighborhood: o => kb.getNeighborhood(o), resolveSpecies: o => kb.resolveSpecies(o),
      get activeRevision() { return kb.activeRevision; }, get baseVersion() { return kb.baseVersion; }, traces: () => kb.traces.slice(), counts: () => kb.counts(), diff: () => kb.diff(),
      about: 'Read-only query interface over the effective knowledge (Base + this browser\'s personal layer). Returns record ids, values, sources, context, status and gaps. No LLM is connected.',
    };
    return Object.freeze(api);
  }

  bindChrome() {
    document.querySelectorAll('#views button').forEach(b => b.onclick = () => this.setView(b.dataset.v));
    document.querySelectorAll('#layers button').forEach(b => b.onclick = () => { this.layer = b.dataset.l; this.syncLayer(); this.refresh(); });
    this.syncLayer();
    $('#btnAdd').onclick = () => this.openAdd('plant');
    $('#counts').onclick = () => this.openChanges();
    $('#btnRetrieval').onclick = () => this.openRetrieval();
    const q = $('#q'); const sug = $('#suggest'); let on = -1; q.value = this.q;
    const pick = id => { sug.hidden = true; this.setFocus(id); this.select({ kind: 'entity', id }); };
    q.oninput = () => {
      const r = this.kb.searchEntities(q.value, { limit: 9 }); on = -1;
      const recHits = q.value.trim().length > 2 ? this.kb.searchKnowledge({ query: q.value, limit: 1, record: false }).results.length : 0;
      sug.hidden = !q.value.trim();
      sug.innerHTML = r.map(x => `<button data-id="${esc(x.id)}">${['plant', 'cultivar'].includes(x.type) ? `<i>${esc(x.name)}</i>` : esc(x.name)}${x.origin === 'user' ? ' <span class="lay user">yours</span>' : ''}<span class="t">${esc(x.type.replace('_', ' '))}${x.status && x.status !== 'established' ? ' · ' + esc(x.status) : ''}</span></button>`).join('')
        + (recHits ? `<button data-records="1">Search all records for “${esc(q.value)}” <span class="t">table</span></button>` : '') + (!r.length && !recHits ? '<div class="faint" style="padding:6px 8px">No match. Add it with “+ Add knowledge”.</div>' : '');
      sug.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => pick(b.dataset.id));
      sug.querySelector('[data-records]')?.addEventListener('click', () => { sug.hidden = true; this.q = q.value; this.table.mode = 'records'; this.table.filter.text = q.value; this.setView('table'); });
    };
    q.onkeydown = e => {
      const bs = [...sug.querySelectorAll('button')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = Math.max(0, Math.min(bs.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1))); bs.forEach((b, i) => b.classList.toggle('on', i === on)); }
      if (e.key === 'Enter') { (bs[on] || bs[0])?.click(); }
      if (e.key === 'Escape') sug.hidden = true;
    };
    document.addEventListener('click', e => { if (!e.target.closest('.search')) sug.hidden = true; });
    document.addEventListener('keydown', e => {
      if (e.key === '/' && !e.target.closest('input,textarea,select')) { e.preventDefault(); q.focus(); }
      if (e.key === 'Escape' && !$('#add').open) { if (!$('#changes').hidden) $('#changes').hidden = true; else if (!$('#retrieval').hidden) $('#retrieval').hidden = true; else this.select(null); }
    });
  }

  syncLayer() { document.querySelectorAll('#layers button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === this.layer))); }

  setView(v, initial = false) {
    this.view = v;
    document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === v));
    this[v].render();
    if (!initial) this.syncUrl();
  }

  setFocus(id) { this.focus = id; if (this.view === 'graph') this.graph.render(); this.syncUrl(); }

  select(sel) {
    this.sel = sel;
    this.inspector.render();
    if (this.view === 'graph') this.graph.render(); else if (this.view === 'matrix') this.matrix.markSel(); else this.table.render();
    this.syncUrl();
  }

  refresh() { this[this.view].render(); this.inspector.render(); this.renderCounts(); }

  syncUrl() {
    const p = new URLSearchParams();
    if (this.view !== 'graph') p.set('view', this.view);
    if (this.focus) p.set('focus', this.focus);
    if (this.layer !== 'all') p.set('layer', this.layer);
    if (this.view === 'matrix') { p.set('lens', this.lens); if (this.rows !== 'base') p.set('rows', this.rows); }
    if (this.sel?.kind === 'entity' || this.sel?.kind === 'record') { p.set('sel', this.sel.id); if (this.sel.kind !== 'entity') p.set('selkind', this.sel.kind); }
    if (this.sel?.kind === 'cell') p.set('cell', this.sel.entity + '|' + this.sel.predicate);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }

  /** Validate, persist and apply one event; highlight what changed. Returns the stored event or null. */
  commit(ev, msg) {
    const before = { nodes: new Set(this.kb.state.entities.keys()), edges: new Set(this.kb.state.edges.keys()) };
    let e;
    try { e = this.kb.apply(ev); } catch (err) { this.toast('Not saved: ' + err.message); return null; }
    this.store.appendEvent(e).catch(err => this.toast('Saved for this session only — browser storage failed: ' + err));
    const S = this.kb.state;
    this.fresh = { nodes: new Set([...S.entities.keys()].filter(k => !before.nodes.has(k))), edges: new Set([...S.edges.keys()].filter(k => !before.edges.has(k))) };
    for (const k of S.edges.keys()) if (!before.edges.has(k)) { const ed = S.edges.get(k); this.fresh.nodes.add(ed.from); this.fresh.nodes.add(ed.to); }
    const lost = [...before.edges].filter(k => !S.edges.has(k)).length;
    if (this.layer === 'base') { this.layer = 'all'; this.syncLayer(); }
    this.refresh();
    const addedEnt = [...S.entities.keys()].filter(k => !before.nodes.has(k)).length;
    const delta = `${addedEnt ? '+' + addedEnt + (addedEnt === 1 ? ' entity · ' : ' entities · ') : ''}+${this.fresh.edges.size} / −${lost} graph links`;
    this.toast(`${msg || 'Saved'} · ${delta}`, e.type === 'undo' ? null : () => this.commit({ type: 'undo', target: e.id }, 'Undone'));
    setTimeout(() => { this.fresh = { nodes: new Set(), edges: new Set() }; }, 4000);
    if (!$('#changes').hidden) this.openChanges();
    return e;
  }

  renderCounts() {
    const c = this.kb.counts(); const d = this.kb.diff();
    const mine = d.addedEntities.length + d.addedRecords.length + d.revised.length + d.excluded.length;
    $('#counts').innerHTML = `<span><b>${c.active.toLocaleString()}</b> records in effect · <b>${c.plants}</b> plants</span><span class="mine ${mine ? '' : 'zero'}" title="added entities / added records / revisions / exclusions">${mine ? `mine +${d.addedEntities.length + d.addedRecords.length} ~${d.revised.length} −${d.excluded.length}` : 'base only'}</span>`;
  }

  toast(msg, undo = null) {
    const t = $('#toast'); t.innerHTML = esc(msg) + (undo ? ' <button>Undo</button>' : ''); t.hidden = false;
    if (undo) t.querySelector('button').onclick = () => { t.hidden = true; undo(); };
    clearTimeout(this._tt); this._tt = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3500);
  }

  openAdd(tab, ctx) { this.add.open(tab, ctx); }

  showInTable(entityId) { this.table.mode = 'records'; this.table.filter.text = ''; this.table.filter.pred = ''; this.table.filter.text = this.kb.label(entityId); this.setView('table'); }
  showDataset(id) { this.table.mode = 'datasets'; this.dataset = id; this.setView('table'); }

  // ---------- changes drawer: diff vs Base, event log, undo/redo, export/import ----------
  openChanges() {
    const dr = $('#changes'); const kb = this.kb; const d = kb.diff(); const cb = this.kbBase.counts(); const c = kb.counts();
    const { undone } = kb.liveEvents();
    const evs = kb.events.slice().reverse();
    dr.innerHTML = `<div class="ihead"><span class="kind">Base + my knowledge</span><button class="x" aria-label="Close">×</button><h3>What your knowledge changed</h3></div><div class="ibody">
      <div class="diffnums"><div><b>${d.addedEntities.length}</b><span>entities added</span></div><div><b>${d.addedRecords.length}</b><span>records added</span></div><div><b>${d.revised.length}</b><span>records revised</span></div><div><b>${d.excluded.length}</b><span>excluded</span></div></div>
      <table class="tbl" style="margin-bottom:10px"><thead><tr><th></th><th>Base</th><th>In effect now</th></tr></thead><tbody>
        <tr><td>Records in effect</td><td>${cb.active}</td><td>${c.active}</td></tr><tr><td>Entities</td><td>${cb.entities}</td><td>${c.entities}</td></tr>
        <tr><td>Plants (excl. survey candidates)</td><td>${cb.plants}</td><td>${c.plants}</td></tr><tr><td>Ten seed plants + mine</td><td>${cb.seedSetPlusMine}</td><td>${c.seedSetPlusMine}</td></tr>
        <tr><td>Graph links</td><td>${cb.edges}</td><td>${c.edges}</td></tr>${d.relationsLost.length ? `<tr><td>Rule-derived links without support</td><td>0</td><td>${d.relationsLost.length}</td></tr>` : ''}</tbody></table>
      <div class="faint mono" style="font-size:10.5px">base ${esc(kb.baseVersion)} · planting-db ${esc(kb.seed.meta.plantingDb.sha.slice(0, 7))} · revision ${esc(kb.activeRevision)}</div>
      <div class="iactions" style="margin:12px 0"><button class="btn small" id="chExport">Export my knowledge</button><label class="btn small" style="display:inline-block">Import…<input type="file" id="chImport" accept=".json" hidden></label>
        <button class="btn small warn" id="chReset" ${kb.events.length ? '' : 'disabled'}>Clear my layer…</button></div>
      <h4>${evs.length} changes, newest first</h4>
      ${evs.length ? evs.map(e => `<div class="chg ${undone.has(e.id) ? 'undone' : ''}"><div>${esc(e.label || describe(kb, e))}<div class="when">${esc(fmtTime(e.at))} · ${esc(e.type)}${undone.has(e.id) ? ' · undone' : ''}</div></div>
        <div>${e.type !== 'undo' ? (undone.has(e.id) ? `<button class="btn small" data-redo="${esc(e.id)}">Redo</button>` : `<button class="btn small" data-undo="${esc(e.id)}">Undo</button>`) : ''}</div></div>`).join('') : '<p class="muted">Nothing yet. The Base is exactly the migrated snapshot.</p>'}
      </div>`;
    dr.hidden = false;
    dr.querySelector('.x').onclick = () => { dr.hidden = true; };
    dr.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => this.commit({ type: 'undo', target: b.dataset.undo }, 'Undone'));
    dr.querySelectorAll('[data-redo]').forEach(b => b.onclick = () => { const u = kb.events.filter(x => x.type === 'undo' && x.target === b.dataset.redo && !kb.liveEvents().undone.has(x.id)).pop(); if (u) this.commit({ type: 'undo', target: u.id }, 'Redone'); });
    dr.querySelector('#chExport').onclick = async () => { const ws = await exportWorkspace(kb, this.store); download(`my-planting-knowledge-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(ws, null, 1)); this.toast(`Exported ${ws.events.length} changes`); };
    dr.querySelector('#chImport').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const r = await importWorkspace(JSON.parse(await f.text()), kb, this.store, { mode: kb.events.length && !confirm('Replace your current layer with the file? (Cancel = merge)') ? 'merge' : 'replace' });
        this.refresh(); this.openChanges(); this.toast(`Imported ${r.events} changes${r.baseVersionMatches ? '' : ' (made on base ' + r.importedBase + ')'}`); }
      catch (err) { this.toast('Import failed: ' + err.message); }
    };
    dr.querySelector('#chReset').onclick = async () => { if (!confirm('Remove all your changes from this browser? Export first if you want to keep them.')) return; await this.store.clearAll(); kb.setEvents([]); kb.traces = []; this.refresh(); this.openChanges(); };
  }

  // ---------- retrieval drawer: the query an LLM tool would run, with its trace and a before/after diff ----------
  openRetrieval(prefill) {
    const dr = $('#retrieval'); const kb = this.kb;
    const places = [...kb.state.entities.values()].filter(e => e.facet === 'place');
    const last = this._rq || { query: prefill || 'Achillea millefolium water irrigation', place: 'place:metro_vancouver' };
    dr.innerHTML = `<div class="ihead"><span class="kind">LLM access · data retrieval only</span><button class="x" aria-label="Close">×</button><h3>Retrieval</h3></div><div class="ibody">
      <p class="muted" style="margin-top:0">Runs <span class="mono">searchKnowledge()</span> on the knowledge in effect — the same call a future LLM tool would make. It returns records with ids, values, sources and context; it does not write an answer, and no model is connected.</p>
      <div class="form"><label>Query<input id="rqQ" value="${esc(last.query)}"></label>
        <label>Project place (results from elsewhere are flagged, not hidden)<select id="rqP"><option value="">none</option>${places.map(p => `<option value="${esc(p.id)}" ${p.id === last.place ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <div class="iactions"><button class="btn primary" id="rqGo">Run query</button><select class="sel" id="rqCmp"><option value="">compare with…</option>${kb.traces.slice().reverse().map(t => `<option value="${esc(t.id)}">${esc(fmtTime(t.at))} · “${esc(trim(t.query, 28))}” · ${t.returnedRecordIds.length} ids</option>`).join('')}</select></div></div>
      <div id="rqOut"></div></div>`;
    dr.hidden = false;
    dr.querySelector('.x').onclick = () => { dr.hidden = true; };
    const run = () => {
      this._rq = { query: dr.querySelector('#rqQ').value, place: dr.querySelector('#rqP').value };
      const out = kb.searchKnowledge({ query: this._rq.query, projectContext: this._rq.place ? { place: this._rq.place } : null, limit: 15 });
      const tr = kb.traces.find(t => t.id === out.traceId); if (tr) { tr.snapshot = out.results.map(r => ({ id: r.recordId, v: r.valueText, s: r.statement })); this.store.saveTrace(tr); }
      this.renderRetrieval(out);
    };
    dr.querySelector('#rqGo').onclick = run;
    dr.querySelector('#rqQ').onkeydown = e => { if (e.key === 'Enter') run(); };
    dr.querySelector('#rqCmp').onchange = () => this._last && this.renderRetrieval(this._last);
  }

  renderRetrieval(out) {
    this._last = out; const dr = $('#retrieval'); const kb = this.kb;
    const cmpId = dr.querySelector('#rqCmp').value; const cmp = kb.traces.find(t => t.id === cmpId);
    const prevIds = new Set(cmp?.returnedRecordIds || []); const now = new Set(out.returnedRecordIds);
    const prevSnap = new Map((cmp?.snapshot || []).map(x => [x.id, x]));
    let h = `<div class="faint mono" style="font-size:10.5px;margin:10px 0 4px">revision ${esc(out.activeRevision)} · trace ${esc(out.traceId)} · ${out.results.length} records</div>`;
    if (cmp) {
      const added = out.returnedRecordIds.filter(id => !prevIds.has(id)); const removed = [...prevIds].filter(id => !now.has(id));
      const changed = out.results.filter(r => prevSnap.has(r.recordId) && (prevSnap.get(r.recordId).v !== r.valueText || prevSnap.get(r.recordId).s !== r.statement)).map(r => r.recordId);
      h += `<div class="${added.length || removed.length || changed.length ? 'okbox' : 'warnbox'}">Compared with ${esc(fmtTime(cmp.at))} (revision ${esc(cmp.activeRevision)}): +${added.length} new · −${removed.length} gone · ${changed.length} changed value${cmp.query !== out.query ? '<br>Note: the earlier query text was different.' : ''}</div>`;
      for (const id of removed) { const r = kb.state.records.get(id); h += `<div class="res removed"><span class="id">${esc(id)}</span><br>${esc(r ? trim(r.statement, 140) : '')} <span class="flag">${r && !r._eff.active ? esc(r._eff.why) : 'no longer returned'}</span></div>`; }
    }
    h += out.results.map(r => `<div class="res ${cmp && !prevIds.has(r.recordId) ? 'added' : ''}" data-rec="${esc(r.recordId)}" style="cursor:pointer"><span class="id">${esc(r.recordId)} · score ${r.score}</span><br><b>${esc(r.subjects.map(s => s.name).join(', ') || 'general')}</b> — ${esc(kb.predicates[r.predicate]?.label || r.predicate)}: ${esc(trim(r.valueText, 90))}
      <div class="muted" style="font-size:12px">${esc(trim(r.statement, 180))}</div><div>${r.sourceRefs.map(s => `<span class="flag" style="background:var(--paper-2);color:var(--ink-2)">${esc(trim(s.sourceName, 40))}</span>`).join('')}${r.placeMatch ? `<span class="flag">place: ${esc(r.placeMatch)}</span>` : ''}${r.flags.map(f => `<span class="flag">${esc(f)}</span>`).join('')}</div></div>`).join('');
    if (out.missing.length) h += `<h4>Known but empty</h4>` + out.missing.map(m => `<div class="res">${esc(m.name)} — ${esc(m.note)}</div>`).join('');
    h += `<details class="grp"><summary>Raw JSON returned</summary><pre class="json">${esc(JSON.stringify({ ...out, results: out.results.slice(0, 5) }, null, 1))}${out.results.length > 5 ? '\n… (' + (out.results.length - 5) + ' more results)' : ''}</pre></details>`;
    const o = dr.querySelector('#rqOut'); o.innerHTML = h;
    o.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => this.select({ kind: 'record', id: x.dataset.rec }));
  }
}

function describe(kb, e) {
  if (e.type === 'undo') return 'Undo of ' + e.target;
  if (e.type === 'exclude') return 'Excluded ' + e.target;
  if (e.type === 'include') return 'Restored ' + e.target;
  if (e.type === 'add_entity') return 'Added ' + e.entity.name;
  if (e.type === 'add_record') return 'Added: ' + trim(e.record.statement, 80);
  if (e.type === 'revise_record') return 'Revised ' + e.target;
  return e.type;
}

new App().init().catch(err => { const l = document.getElementById('loading'); if (l) l.textContent = 'Could not load the knowledge base: ' + err; console.error(err); });
