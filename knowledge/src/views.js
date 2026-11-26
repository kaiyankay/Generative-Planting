// Matrix and Table views. Both read the same effective state as the graph and select into the same inspector.
import { esc, statusDot, layerBadge, shortSource, trim } from './ui.js';
import { MONTHS, tokens } from './kb.js';

export const LENSES = {
  water: { label: 'Water & soil', cols: ['water_drainage', 'soil_type', 'resistances', 'exposure', '__mine'],
    note: 'Values as each source states them (place in brackets). “Drought” in Tolerates is a source statement about established plants, not a water-saving figure. Metro Vancouver watering rules are a topic of their own (search “watering”).' },
  ecology: { label: 'Ecology & pollinators', cols: ['ecological_value', 'has_observation', 'listed_in', 'invasive_status', '__mine'],
    note: 'Observation counts are what each study recorded (Robertson 1929: insect taxa listed as flower visitors near Carlinville, Illinois — presence lists, not visit rates). No composite score is computed.' },
  season: { label: 'Season (flowering)', special: 'months',
    note: 'One bar per record that gives flowering months, labelled with its source and place. Records from different places are not merged; a month absent from every record is unknown, not “no flowers”.' },
  form: { label: 'Size & form', cols: ['mature_height', 'mature_spread', 'form', 'habit', 'growth_rate'],
    note: 'Ranges as recorded; non-overlapping ranges from different sources are marked as a conflict and both are kept.' },
  practice: { label: 'Practice & experience', cols: ['landscape_use', 'maintenance_level', 'selection_reason', 'behaviour_with_others', '__mine'],
    note: 'Survey reasons and your notes are experience or preference — leads for design, not measured plant traits.' },
  roles: { label: 'Roles in recipes', special: 'roles',
    note: 'Drawing roles from the Oudolf Garden Detroit plan legends. A role belongs to one recipe; the same species can play different roles elsewhere. Ecological roles are unknown unless a record says so.' },
};

export class MatrixView {
  constructor(el, app) {
    this.el = el; this.app = app;
    el.innerHTML = `<div class="vhead"><h2>Matrix</h2>
      <select class="sel" id="mxLens" aria-label="Topic">${Object.entries(LENSES).map(([k, l]) => `<option value="${k}">${esc(l.label)}</option>`).join('')}</select>
      <select class="sel" id="mxRows" aria-label="Rows"></select><span class="sub" id="mxSub"></span></div><div class="scroll" id="mxScroll"></div>`;
    el.querySelector('#mxLens').onchange = e => { app.lens = e.target.value; if (app.lens === 'roles' && !app.rows.startsWith('system:')) app.rows = 'system:mix.A-block'; app.syncUrl(); this.render(); };
    el.querySelector('#mxRows').onchange = e => { app.rows = e.target.value; app.syncUrl(); this.render(); };
  }

  rowSets(kb) {
    const S = kb.state; const opts = [['base', 'Base plants (10) + mine']];
    opts.push(['robertson', 'Plants with Robertson 1929 records']);
    for (const e of S.entities.values()) if (e.type === 'planting_system') opts.push(['system:' + e.spatialRecipeId, 'Recipe: ' + e.name]);
    for (const e of S.entities.values()) if (e.type === 'list' || (e.type === 'dataset' && e.origin === 'user')) opts.push(['set:' + e.id, (e.type === 'list' ? 'List: ' : 'Table: ') + e.name]);
    if (this.app.q) opts.push(['search', `Search: “${this.app.q}”`]);
    return opts;
  }

  rowIds(kb) {
    const S = kb.state; const R = this.app.rows;
    if (R === 'robertson') return [...S.records.values()].filter(r => r._eff.active && r.id.startsWith('obs:robertson-1929:')).map(r => r.subjects[0]);
    if (R.startsWith('system:')) {
      const sys = 'system:' + R.slice(7); const out = [];
      for (const r of S.records.values()) if (r._eff.active && r.predicate === 'fills_role' && (r.objects[0] || '').startsWith('role:' + R.slice(7) + ':')) for (const s of r.subjects) if (!out.includes(s)) out.push(s);
      return out.length ? out : (S.entities.has(sys) ? [] : []);
    }
    if (R.startsWith('set:')) { const id = R.slice(4); const out = []; for (const r of S.records.values()) if (r._eff.active && (r.objects || []).includes(id)) for (const s of r.subjects) if (!out.includes(s)) out.push(s); return out; }
    if (R === 'search') return this.app.kb.searchEntities(this.app.q, { limit: 40, types: ['plant', 'cultivar'] }).map(x => x.id).filter(id => S.entities.has(id));
    const base = [...S.entities.values()].filter(e => e.seedSet === 'planting-db-10' || (e.origin === 'user' && ['plant', 'cultivar'].includes(e.type)));
    return base.map(e => e.id);
  }

  render() {
    const A = this.app; const kb = A.kbView(); const S = kb.state;
    const lensSel = this.el.querySelector('#mxLens'); lensSel.value = A.lens;
    const rs = this.rowSets(kb); if (!rs.some(([k]) => k === A.rows)) A.rows = 'base';
    this.el.querySelector('#mxRows').innerHTML = rs.map(([k, l]) => `<option value="${esc(k)}" ${k === A.rows ? 'selected' : ''}>${esc(l)}</option>`).join('');
    let rows = this.rowIds(kb).filter(id => S.entities.has(id));
    if (A.layer === 'mine') rows = rows.filter(id => S.entities.get(id).origin === 'user' || kb.recordsOf(id).some(r => r.origin === 'user'));
    const L = LENSES[A.lens];
    const sc = this.el.querySelector('#mxScroll');
    this.el.querySelector('#mxSub').textContent = `${rows.length} rows · click a cell for its records`;
    if (!rows.length) { sc.innerHTML = `<div class="empty">No rows in this set${A.layer === 'mine' ? ' carry your knowledge yet' : ''}.</div>`; return; }
    const rowHead = id => { const e = S.entities.get(id); return `<th scope="row" data-ent="${esc(id)}"><span class="nm">${esc(e.name)}</span>${e.commonName ? `<span class="cm">${esc(e.commonName)}</span>` : ''}${e.origin === 'user' ? '<span class="cm" style="color:var(--mine)">yours · ' + esc(e.status) + '</span>' : e.status === 'candidate' ? '<span class="cm">survey candidate</span>' : ''}</th>`; };
    let html;
    if (L.special === 'months') html = this.months(kb, rows, rowHead);
    else if (L.special === 'roles') html = this.roles(kb, rows, rowHead);
    else {
      html = `<table class="mx"><thead><tr><th>${esc(rows.length)} ${A.rows === 'base' ? 'plants' : 'rows'}</th>${L.cols.map(c => `<th>${esc(c === '__mine' ? 'My knowledge' : kb.predicates[c]?.label || c)}</th>`).join('')}</tr></thead><tbody>`;
      for (const id of rows) {
        html += `<tr>${rowHead(id)}`;
        for (const c of L.cols) html += c === '__mine' ? this.mineCell(kb, id) : this.cellHtml(kb, id, c);
        html += '</tr>';
      }
      html += '</tbody></table>';
    }
    sc.innerHTML = html + `<div class="mxnote">${esc(L.note)} <span class="faint">Legend:</span> ${statusDot('verified')}verified ${statusDot('documented')}documented ${statusDot('unverified')}unverified ${statusDot('conflict')}sources disagree ${statusDot('personal')}yours · “not recorded” = no record, not a negative.</div>`;
    sc.querySelectorAll('td.cell').forEach(td => td.onclick = () => A.select({ kind: 'cell', entity: td.dataset.ent, predicate: td.dataset.pred }));
    sc.querySelectorAll('th[data-ent]').forEach(th => { th.style.cursor = 'pointer'; th.onclick = () => A.select({ kind: 'entity', id: th.dataset.ent }); });
    this.markSel();
  }

  markSel() {
    const s = this.app.sel || {};
    this.el.querySelectorAll('td.cell').forEach(td => td.classList.toggle('sel', s.kind === 'cell' && td.dataset.ent === s.entity && td.dataset.pred === s.predicate));
  }

  cellHtml(kb, id, pred) {
    const c = kb.cell(id, pred);
    const attrs = `class="cell ${c.state === 'none' ? 'none' : ''} ${c.state === 'conflict' ? 'conflict' : ''} ${c.user ? 'user' : ''}" data-ent="${esc(id)}" data-pred="${esc(pred)}"`;
    if (c.state === 'none') return `<td ${attrs} title="No active record">${c.history.length ? `<span class="faint">${c.history.length} inactive</span>` : 'not recorded'}</td>`;
    const vals = c.records.slice(0, 4).map(r => {
      const place = r.context?.place ? kb.label(r.context.place).replace(/,.*$/, '') : '';
      let v = kb.formatValue(r);
      if (r.predicate === 'has_observation' && r.value?.data?.listed_visitor_taxa != null) v = `<span class="bar" style="width:${Math.min(110, r.value.data.listed_visitor_taxa / 2)}px"></span>${r.value.data.listed_visitor_taxa} visitor taxa`;
      else v = esc(trim(v, 60));
      return `<span class="chip ${r.origin === 'user' ? 'mine' : ''}" title="${esc(shortSource(kb, r))}${place ? ' · ' + esc(place) : ''}">${v}<span class="faint"> ${esc(shortSource(kb, r))}</span></span>`;
    }).join('');
    const more = c.records.length > 4 ? `<span class="faint">+${c.records.length - 4}</span>` : '';
    return `<td ${attrs}>${statusDot(c.state)}${vals}${more}</td>`;
  }

  mineCell(kb, id) {
    const recs = kb.recordsOf(id).filter(r => r.origin === 'user');
    const attrs = `class="cell ${recs.length ? 'user' : 'none'}" data-ent="${esc(id)}" data-pred="__mine"`;
    if (!recs.length) return `<td ${attrs}>—</td>`;
    return `<td ${attrs}>${recs.slice(0, 3).map(r => `<span class="chip mine">${esc(trim(r.predicate === 'listed_in' ? 'in ' + (r.value?.data?.list || 'list') : r.statement, 48))}</span>`).join('')}${recs.length > 3 ? `<span class="faint">+${recs.length - 3}</span>` : ''}</td>`;
  }

  months(kb, rows, rowHead) {
    let html = `<table class="mx"><thead><tr><th>Plant</th><th><div class="mrow"><span>source · place</span><div class="mhead">${MONTHS.map(m => `<span>${m[0]}</span>`).join('')}</div></div></th><th>Recorded without months</th></tr></thead><tbody>`;
    for (const id of rows) {
      const recs = kb.recordsOf(id).filter(r => r.subjects.includes(id) && r.predicate === 'seasonal_interest');
      const withM = recs.filter(r => r.value?.data?.flowering_months?.length);
      const without = recs.length - withM.length;
      html += `<tr>${rowHead(id)}<td class="cell ${withM.length ? '' : 'none'} ${withM.some(r => r.origin === 'user') ? 'user' : ''}" data-ent="${esc(id)}" data-pred="seasonal_interest">`;
      html += withM.length ? withM.map(r => { const ms = new Set(r.value.data.flowering_months);
        return `<div class="mrow"><span>${esc(shortSource(kb, r))}${r.context?.place ? ' · ' + esc(kb.label(r.context.place).replace(/,.*$/, '').slice(0, 14)) : ''}</span><div class="months">${MONTHS.map((_, i) => `<i class="${ms.has(i + 1) ? 'on' : ''} ${r.origin === 'user' ? 'mine' : ''}"></i>`).join('')}</div></div>`; }).join('')
        : 'no flowering months recorded';
      html += `</td><td class="cell ${without ? '' : 'none'}" data-ent="${esc(id)}" data-pred="seasonal_interest">${without ? `${without} season record${without > 1 ? 's' : ''}` : '—'}</td></tr>`;
    }
    return html + '</tbody></table>';
  }

  roles(kb, rows, rowHead) {
    const S = kb.state; const systems = [...S.entities.values()].filter(e => e.type === 'planting_system');
    let html = `<table class="mx"><thead><tr><th>Taxon</th>${systems.map(s => `<th title="${esc(s.name)}">${esc(s.name.replace(/ — .*$/, ''))}<br><span class="faint">${esc(s.name.replace(/^.* — /, ''))}</span></th>`).join('')}<th>Robertson visitors</th></tr></thead><tbody>`;
    for (const id of rows) {
      html += `<tr>${rowHead(id)}`;
      for (const s of systems) {
        const recs = kb.recordsOf(id).filter(r => r.predicate === 'fills_role' && r.subjects.includes(id) && (r.objects[0] || '').startsWith('role:' + s.spatialRecipeId + ':'));
        html += recs.length ? `<td class="cell" data-ent="${esc(id)}" data-pred="fills_role">${[...new Set(recs.map(r => r.value.data.drawingRole))].map(x => `<span class="chip">${esc(x)}</span>`).join('')}</td>` : `<td class="cell none" data-ent="${esc(id)}" data-pred="fills_role">—</td>`;
      }
      html += this.cellHtml(kb, id, 'has_observation') + '</tr>';
    }
    return html + '</tbody></table>';
  }
}

// ---------------------------------------------------------------------------------------------
export class TableView {
  constructor(el, app) {
    this.el = el; this.app = app; this.sort = { key: null, dir: 1 }; this.page = 0; this.mode = 'records'; this.filter = { text: '', origin: 'all', state: 'active', pred: '' };
    el.innerHTML = `<div class="vhead"><div class="seg small" id="tMode"><button data-m="records" aria-pressed="true">Records</button><button data-m="datasets" aria-pressed="false">Datasets</button></div>
      <div class="tfilters" id="tFilters"></div><span class="sub" id="tSub"></span></div><div class="scroll" id="tScroll"></div>`;
    el.querySelectorAll('#tMode button').forEach(b => b.onclick = () => { this.mode = b.dataset.m; this.page = 0; this.render(); });
  }

  render() {
    this.el.querySelectorAll('#tMode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === this.mode)));
    if (this.mode === 'datasets') return this.renderDatasets();
    const A = this.app; const kb = A.kbView(); const S = kb.state; const f = this.filter;
    const preds = [...new Set([...S.records.values()].map(r => r.predicate))].sort();
    const fl = this.el.querySelector('#tFilters');
    if (!fl.dataset.built || fl.dataset.built !== 'records') {
      fl.innerHTML = `<input type="search" id="tText" placeholder="Filter records…" aria-label="Filter records">
        <select class="sel" id="tOrigin"><option value="all">base + mine</option><option value="base">base only</option><option value="user">mine only</option></select>
        <select class="sel" id="tState"><option value="active">in effect</option><option value="history">history (inactive)</option><option value="any">all</option></select>
        <select class="sel" id="tPred"></select>`;
      fl.dataset.built = 'records';
      fl.querySelector('#tText').oninput = e => { f.text = e.target.value; this.page = 0; this.renderRows(); };
      fl.querySelector('#tOrigin').onchange = e => { f.origin = e.target.value; this.page = 0; this.renderRows(); };
      fl.querySelector('#tState').onchange = e => { f.state = e.target.value; this.page = 0; this.renderRows(); };
      fl.querySelector('#tPred').onchange = e => { f.pred = e.target.value; this.page = 0; this.renderRows(); };
    }
    fl.querySelector('#tPred').innerHTML = `<option value="">all kinds</option>` + preds.map(p => `<option value="${esc(p)}" ${p === f.pred ? 'selected' : ''}>${esc(kb.predicates[p]?.label || p)}</option>`).join('');
    fl.querySelector('#tText').value = f.text; fl.querySelector('#tOrigin').value = A.layer === 'mine' ? 'user' : f.origin; fl.querySelector('#tState').value = f.state;
    this.renderRows();
  }

  rowsFiltered() {
    const A = this.app; const kb = A.kbView(); const S = kb.state; const f = this.filter;
    let rows = [...S.records.values()];
    const origin = A.layer === 'mine' ? 'user' : f.origin;
    if (origin !== 'all') rows = rows.filter(r => (r.origin === 'user') === (origin === 'user'));
    if (f.state === 'active') rows = rows.filter(r => r._eff.active); else if (f.state === 'history') rows = rows.filter(r => !r._eff.active);
    if (f.pred) rows = rows.filter(r => r.predicate === f.pred);
    if (f.text.trim()) {
      const qt = tokens(f.text);
      rows = rows.filter(r => { const d = new Set(tokens(kb.docText(r, S))); return qt.every(t => d.has(t) || [...d].some(x => x.startsWith(t))); });
    }
    if (this.sort.key) { const k = this.sort.key; const v = r => k === 'subject' ? r.subjects.map(s => kb.label(s)).join() : k === 'value' ? kb.formatValue(r) : k === 'source' ? shortSource(kb, r) : k === 'kind' ? r.predicate : k === 'status' ? r.evidenceStatus : k === 'when' ? (r.at || '') : r.statement;
      rows.sort((a, b) => String(v(a)).localeCompare(String(v(b))) * this.sort.dir); }
    else rows.sort((a, b) => (b.origin === 'user') - (a.origin === 'user') || ((b.at || '') > (a.at || '') ? 1 : (b.at || '') < (a.at || '') ? -1 : 0));
    return rows;
  }

  renderRows() {
    const A = this.app; const kb = A.kbView(); const rows = this.rowsFiltered(); const P = 150;
    this.el.querySelector('#tSub').textContent = `${rows.length} records`;
    const pg = rows.slice(this.page * P, this.page * P + P);
    const cols = [['subject', 'Subject'], ['kind', 'Kind'], ['value', 'Value'], ['stmt', 'Statement'], ['source', 'Source · place'], ['status', 'Status'], ['layer', 'Layer']];
    let html = `<table class="tbl"><thead><tr>${cols.map(([k, l]) => `<th data-k="${k}">${l}${this.sort.key === k ? (this.sort.dir > 0 ? ' ▴' : ' ▾') : ''}</th>`).join('')}</tr></thead><tbody>`;
    for (const r of pg) {
      html += `<tr class="row ${r._eff.active ? '' : 'inactive'} ${A.sel?.kind === 'record' && A.sel.id === r.id ? 'sel' : ''}" data-rec="${esc(r.id)}">
        <td><i>${esc(r.subjects.map(s => kb.label(s)).join(', ') || '— (no subject)')}</i></td><td>${esc(kb.predicates[r.predicate]?.label || r.predicate)}</td>
        <td>${esc(trim(kb.formatValue(r), 70))}</td><td class="stmt"><span class="clip">${esc(r.statement)}</span></td>
        <td>${esc(shortSource(kb, r))}${r.context?.place ? '<br><span class="faint">' + esc(kb.label(r.context.place)) + '</span>' : ''}</td>
        <td>${statusDot(r.evidenceStatus)}${esc(r.evidenceStatus || '')}</td><td>${layerBadge(r)}</td></tr>`;
    }
    html += '</tbody></table>';
    const pages = Math.ceil(rows.length / P);
    if (pages > 1) html += `<div class="pager"><button class="btn small" id="pPrev" ${this.page ? '' : 'disabled'}>Previous</button>page ${this.page + 1} of ${pages}<button class="btn small" id="pNext" ${this.page + 1 < pages ? '' : 'disabled'}>Next</button></div>`;
    const sc = this.el.querySelector('#tScroll'); sc.innerHTML = html;
    sc.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; if (k === 'layer') return; this.sort = { key: k, dir: this.sort.key === k ? -this.sort.dir : 1 }; this.renderRows(); });
    sc.querySelectorAll('tr.row').forEach(tr => tr.onclick = () => A.select({ kind: 'record', id: tr.dataset.rec }));
    sc.querySelector('#pPrev')?.addEventListener('click', () => { this.page--; this.renderRows(); sc.scrollTop = 0; });
    sc.querySelector('#pNext')?.addEventListener('click', () => { this.page++; this.renderRows(); sc.scrollTop = 0; });
  }

  renderDatasets() {
    const A = this.app; const kb = A.kbView(); const S = kb.state;
    const ds = [...S.datasets.values()];
    const fl = this.el.querySelector('#tFilters'); fl.dataset.built = 'datasets';
    if (!ds.some(d => d.id === A.dataset)) A.dataset = ds[0]?.id;
    fl.innerHTML = `<select class="sel" id="tDs">${ds.map(d => `<option value="${esc(d.id)}" ${d.id === A.dataset ? 'selected' : ''}>${esc(d.title)}${d.origin === 'user' ? ' (yours)' : ''}</option>`).join('')}</select><select class="sel" id="tCol"></select>`;
    fl.querySelector('#tDs').onchange = e => { A.dataset = e.target.value; this.chartCol = null; this.render(); };
    const d = S.datasets.get(A.dataset); const sc = this.el.querySelector('#tScroll');
    if (!d) { sc.innerHTML = '<div class="empty">No datasets.</div>'; return; }
    const src = S.sources.get(d.sourceId);
    // records linked to each row (the row → record → entity chain is the evidence path)
    const rowRec = new Map();
    for (const r of S.records.values()) if (r.datasetId === d.id) for (const i of r.datasetRows || []) rowRec.set(i, r);
    // chart: one bar per record of numeric observations
    let chart = '';
    const obs = [...S.records.values()].filter(r => r._eff.active && r.datasetId === d.id && r.predicate === 'has_observation');
    let numericCols = [];
    if (d.id === 'ds:robertson-1929') {
      const items = obs.map(r => ({ r, v: r.value.data.listed_visitor_taxa })).sort((a, b) => b.v - a.v);
      const max = Math.max(...items.map(x => x.v), 1);
      fl.querySelector('#tCol').hidden = true;
      chart = `<div class="chart"><div class="sub muted" style="margin-bottom:6px">Insect taxa Robertson listed as flower visitors, per plant (count of rows; presence lists — not visit frequency, not a performance score). Unit: taxa.</div>
        ${items.map(x => `<div class="crow" data-rec="${esc(x.r.id)}"><span class="nm">${esc(kb.label(x.r.subjects[0]))}</span><span><span class="bar" style="width:${(x.v / max * 100).toFixed(1)}%"></span></span><span>${x.v} taxa</span></div>`).join('')}</div>`;
    } else if (obs.length) {
      numericCols = Object.keys(obs[0].value?.numeric || {});
      const col = this.chartCol && numericCols.includes(this.chartCol) ? this.chartCol : numericCols[0];
      const tc = fl.querySelector('#tCol'); tc.innerHTML = numericCols.map(c => `<option ${c === col ? 'selected' : ''}>${esc(c)}</option>`).join(''); tc.onchange = e => { this.chartCol = e.target.value; this.render(); };
      if (col) {
        const items = obs.map(r => ({ r, v: r.value.numeric[col], flag: r.value.flagged?.[col] })).filter(x => Number.isFinite(x.v)).sort((a, b) => b.v - a.v);
        const max = Math.max(...items.map(x => x.v), 1);
        chart = `<div class="chart"><div class="sub muted" style="margin-bottom:6px">${esc(col)} — values exactly as imported${src?.name ? ' from ' + esc(src.name) : ''}; units are those in the column header. No values are combined.</div>
          ${items.map(x => `<div class="crow" data-rec="${esc(x.r.id)}"><span class="nm">${esc(x.r.subjects.length ? kb.label(x.r.subjects[0]) : x.r.unresolvedName)}</span><span><span class="bar mine" style="width:${(x.v / max * 100).toFixed(1)}%"></span></span><span>${esc(x.flag || x.v)}</span></div>`).join('')}</div>`;
      }
    } else fl.querySelector('#tCol').hidden = true;
    const P = 200; const page = d.rows.slice(0, P);
    let html = `<div class="mxnote" style="padding-top:2px"><b>${esc(d.title)}</b> · ${d.rows.length} rows${d.rowsInSource ? ` (of ${d.rowsInSource} in the source file)` : ''} · source: ${esc(src?.name || d.sourceId)}${src?.licence ? ' · licence: ' + esc(trim(src.licence, 160)) : ''}${d.note ? '<br>' + esc(d.note) : ''}</div>${chart}
      <table class="tbl"><thead><tr><th>#</th>${d.columns.map(c => `<th>${esc(c)}</th>`).join('')}<th>Linked to</th></tr></thead><tbody>`;
    page.forEach((row, i) => { const r = rowRec.get(i);
      html += `<tr class="row" ${r ? `data-rec="${esc(r.id)}"` : ''}><td class="faint">${i + 1}</td>${row.map(v => `<td>${esc(trim(v, 60))}</td>`).join('')}<td>${r ? (r.subjects.length ? esc(r.subjects.map(s => kb.label(s)).join(', ')) : '<span class="flag">unresolved</span>') : '<span class="faint">—</span>'}</td></tr>`; });
    html += '</tbody></table>' + (d.rows.length > P ? `<div class="pager">first ${P} of ${d.rows.length} rows shown; all rows are searchable through their records</div>` : '');
    sc.innerHTML = html;
    this.el.querySelector('#tSub').textContent = '';
    sc.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => A.select({ kind: 'record', id: x.dataset.rec }));
  }
}
