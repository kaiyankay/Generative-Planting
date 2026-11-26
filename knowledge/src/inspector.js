// One inspector for every view: entity, record, relation (graph edge) and matrix cell.
import { esc, recCard, layerBadge, statusDot, trim, fmtTime } from './ui.js';
import { makeRevision } from './ingest.js';

export class Inspector {
  constructor(el, app) { this.el = el; this.app = app; }

  close() { this.el.hidden = true; this.el.innerHTML = ''; }

  render() {
    const A = this.app; const s = A.sel;
    if (!s) return this.close();
    const kb = A.kbView();
    let h = '';
    try {
      if (s.kind === 'entity') h = this.entity(kb, s.id);
      else if (s.kind === 'record') h = this.record(kb, s.id);
      else if (s.kind === 'edge') h = this.edge(kb, s.id);
      else if (s.kind === 'cell') h = this.cell(kb, s.entity, s.predicate);
    } catch (e) { h = this.frame('Error', String(e), ''); }
    if (!h) return this.close();
    this.el.innerHTML = h; this.el.hidden = false;
    this.el.querySelector('.x').onclick = () => A.select(null);
    this.el.querySelectorAll('[data-rec]').forEach(x => { x.onclick = ev => { ev.preventDefault(); if (ev.target.closest('button')) return; A.select({ kind: 'record', id: x.dataset.rec }); }; x.onkeydown = ev => { if (ev.key === 'Enter') x.click(); }; });
    this.el.querySelectorAll('[data-ent]').forEach(x => x.onclick = ev => { ev.preventDefault(); A.select({ kind: 'entity', id: x.dataset.ent }); });
    this.el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => this.act(b.dataset.act, b.dataset));
  }

  frame(kind, title, body) {
    return `<div class="ihead"><span class="kind">${esc(kind)}</span><button class="x" aria-label="Close inspector">×</button><h3>${title}</h3></div><div class="ibody">${body}</div>`;
  }

  entity(kb, id) {
    const S = kb.state; const e = S.entities.get(id); if (!e) return null;
    const recs = kb.recordsOf(id, { includeHistory: true });
    const active = recs.filter(r => r._eff.active); const hist = recs.filter(r => !r._eff.active);
    const sm = this.app.kb.speciesMap?.species.filter(r => r.entityId === id) || [];
    const byPred = new Map();
    for (const r of active) { const k = r.subjects.includes(id) ? r.predicate : '← ' + (r.edgePredicate || r.predicate); if (!byPred.has(k)) byPred.set(k, []); byPred.get(k).push(r); }
    const userE = e.origin === 'user';
    let b = `<dl class="kv">
      ${e.scientificName && e.scientificName !== e.name ? `<dt>Scientific</dt><dd><i>${esc(e.scientificName)}</i></dd>` : ''}
      ${e.commonName ? `<dt>Common</dt><dd>${esc(e.commonName)}</dd>` : ''}
      ${e.aliases?.length ? `<dt>Also called</dt><dd>${esc(e.aliases.slice(0, 8).join(' · '))}${e.aliases.length > 8 ? ` · +${e.aliases.length - 8}` : ''}</dd>` : ''}
      <dt>Type</dt><dd>${esc(e.type)}${e.level && e.type === 'concept' ? ' · ' + esc(e.level) : ''}${e.facet ? ' · ' + esc(e.facet) : ''}</dd>
      <dt>Status</dt><dd>${esc(e.status)} ${userE ? '<span class="lay user">yours</span>' : `<span class="lay">${esc(e.layer || 'base')}</span>`}</dd>
      ${e.definition ? `<dt>Definition</dt><dd>${esc(e.definition)}</dd>` : ''}
      ${e.note ? `<dt>Note</dt><dd>${esc(e.note)}</dd>` : ''}
      ${sm.length ? `<dt>Spatial model</dt><dd>${sm.map(r => `<span class="mono">${esc(r.spatialId)}</span> (${esc(r.status)})`).join(', ')}<br><span class="faint">a knowledge entity is not a 3D instance</span></dd>` : ''}
      ${e.rawName && e.rawName !== e.name ? `<dt>Typed as</dt><dd>${esc(e.rawName)}</dd>` : ''}
      ${e.at ? `<dt>Added</dt><dd>${esc(fmtTime(e.at))}</dd>` : ''}
      ${e.legacyRef ? `<dt>Origin</dt><dd class="mono">${esc(e.legacyRef)}</dd>` : ''}
    </dl>
    <div class="iactions"><button class="btn small" data-act="focus" data-id="${esc(id)}">Focus in graph</button><button class="btn small" data-act="note" data-id="${esc(id)}">Add knowledge about it</button>
      <button class="btn small" data-act="table" data-id="${esc(id)}">Records in table</button>${userE && e.eventId ? `<button class="btn small warn" data-act="undo" data-ev="${esc(e.eventId)}">Undo adding</button>` : ''}</div>`;
    if (['plant', 'cultivar'].includes(e.type) && !active.length) b += `<div class="warnbox">No records yet: every attribute of this ${esc(e.type)} is unknown. Add a note, import a table, or cite a source.</div>`;
    b += `<h4>${active.length} records in effect${hist.length ? ` · ${hist.length} in history` : ''}</h4>`;
    const keys = [...byPred.keys()].sort((a, b) => (byPred.get(b).some(r => r.origin === 'user') - byPred.get(a).some(r => r.origin === 'user')) || a.localeCompare(b));
    for (const k of keys) {
      const rs = byPred.get(k); const pk = k.replace(/^← /, '');
      b += `<details class="grp" ${rs.some(r => r.origin === 'user') || keys.length <= 4 ? 'open' : ''}><summary>${esc((k.startsWith('←') ? '← ' : '') + (kb.predicates[pk]?.label || pk))}<span class="n">${rs.length}</span></summary>${rs.slice(0, 30).map(r => recCard(kb, r, { showSubject: k.startsWith('←') })).join('')}${rs.length > 30 ? `<div class="faint">+${rs.length - 30} more in the table</div>` : ''}</details>`;
    }
    if (hist.length) b += `<details class="grp"><summary>History (not in effect)<span class="n">${hist.length}</span></summary>${hist.slice(0, 40).map(r => recCard(kb, r)).join('')}</details>`;
    return this.frame(e.type === 'concept' ? 'Concept' : e.type.replace('_', ' '), `${['plant', 'cultivar'].includes(e.type) ? '<i>' : ''}${esc(e.name)}${['plant', 'cultivar'].includes(e.type) ? '</i>' : ''}`, b);
  }

  record(kb, id) {
    const S = kb.state; const r = S.records.get(id); if (!r) return null;
    const src = r.sourceRefs?.[0]; const so = src ? S.sources.get(src.sourceId) : null;
    const eff = r._eff; const pl = kb.predicates[r.predicate]?.label || r.predicate;
    const ai = this.app.kb.aiChecks[id];
    let b = '';
    if (!eff.active) b += `<div class="warnbox">${eff.why === 'revised' ? `Not in effect: your revision <a href="#" data-rec="${esc(eff.by)}">${esc(eff.by)}</a> replaces it. The original stays here unchanged.` : eff.why === 'excluded' ? `Excluded from your effective knowledge${eff.reason ? ': “' + esc(eff.reason) + '”' : ''}. This does not say the source is wrong; it only leaves it out of your current view and of retrieval.` : 'Not in effect: ' + esc(eff.why) + '. Kept as history.'}</div>`;
    if (r.revises) { const o = S.records.get(r.revises); b += `<div class="okbox">Your revision of <a href="#" data-rec="${esc(r.revises)}">${esc(r.revises)}</a>${r.why ? ' — ' + esc(r.why) : ''}. Original kept below.</div>`; if (o) b += `<div class="orig"><b>Original:</b> ${esc(kb.formatValue(o))}<br><span class="muted">${esc(o.statement)}</span><br><span class="faint">${esc(o.sourceRefs?.[0]?.sourceId || '')}</span></div>`; }
    const vtxt = kb.formatValue(r) || '—';
    b += (vtxt.trim() === String(r.statement || '').trim() ? '' : `<p style="font-weight:600;margin:4px 0 2px">${esc(vtxt)}</p>`) + `<p style="margin:2px 0 8px">${esc(r.statement)}</p>`;
    if (r.quote) b += `<div class="quote">“${esc(r.quote)}”</div>`;
    b += `<dl class="kv">
      <dt>About</dt><dd>${r.subjects.length ? r.subjects.map(s => `<a href="#" data-ent="${esc(s)}">${esc(kb.label(s))}</a>`).join(', ') : '<span class="faint">no subject (general knowledge)</span>'}</dd>
      ${r.objects?.length ? `<dt>${esc(kb.predicates[r.edgePredicate || r.predicate]?.label || r.edgePredicate || r.predicate)}</dt><dd>${r.objects.map(s => `<a href="#" data-ent="${esc(s)}">${esc(kb.label(s))}</a>`).join(', ')}</dd>` : ''}
      ${r.concepts?.length ? `<dt>Concepts</dt><dd>${r.concepts.map(c => `<a href="#" data-ent="${esc(c)}">${esc(kb.label(c))}</a>`).join(', ')}</dd>` : ''}
      <dt>Kind</dt><dd>${esc(pl)} · ${esc(r.knowledgeKind || '')}</dd>
      <dt>Source</dt><dd>${so?.url ? `<a href="${esc(so.url)}" target="_blank" rel="noopener">${esc(so.name || src.sourceId)}</a>` : esc(so?.name || src?.sourceId || '—')}${src?.url && src.url !== so?.url ? ` · <a href="${esc(src.url)}" target="_blank" rel="noopener">page</a>` : ''}<br><span class="faint">${esc(src?.locator || '')}${src?.accessed ? ' · accessed ' + esc(src.accessed) : ''}</span></dd>
      ${so?.licence ? `<dt>Licence</dt><dd>${esc(trim(so.licence, 200))}</dd>` : ''}
      <dt>Context</dt><dd>${esc(r.context?.text || '—')}</dd>
      <dt>Place</dt><dd>${r.context?.place ? `<a href="#" data-ent="${esc(r.context.place)}">${esc(kb.label(r.context.place))}</a>` : '<span class="faint">not stated</span>'}</dd>
      ${r.context?.time?.length ? `<dt>Time</dt><dd>${esc(r.context.time.join(', '))}</dd>` : ''}
      ${r.context?.conditions?.length ? `<dt>Conditions</dt><dd>${esc(r.context.conditions.join(', '))}</dd>` : ''}
      ${r.context?.cultivar ? `<dt>Cultivar</dt><dd>${esc(r.context.cultivar)}</dd>` : ''}
      <dt>Evidence</dt><dd>${statusDot(r.evidenceStatus)}${esc(r.evidenceStatus)}${r.verificationScope ? ` <span class="faint">(verification scope: ${esc(r.verificationScope)} — the wording is accurate; the botany is not thereby checked)</span>` : ''}${r.confidence != null ? ` · confidence ${esc(r.confidence)}` : ''}</dd>
      <dt>Layer</dt><dd>${layerBadge(r)} ${r.layer ? `<span class="faint">${esc(r.layer)}</span>` : ''}${r.at ? ` · ${esc(fmtTime(r.at))}` : ''}</dd>
      ${r.extraction === 'not_run' ? `<dt>Extraction</dt><dd><span class="flag">not run</span> saved verbatim; no AI extraction is connected in this phase</dd>` : ''}
      ${r.legacyRef ? `<dt>Original id</dt><dd class="mono">${esc(r.legacyRef)}</dd>` : ''}
      <dt>Record id</dt><dd class="mono">${esc(r.id)}</dd>
    </dl>`;
    if (r.datasetId) b += `<div class="iactions"><button class="btn small" data-act="dataset" data-id="${esc(r.datasetId)}">Open dataset rows</button></div>`;
    b += `<div class="iactions">
      ${eff.active ? `<button class="btn small" data-act="revise" data-id="${esc(id)}">Revise (my copy)</button><button class="btn small" data-act="exclude" data-id="${esc(id)}">Exclude from my knowledge</button>` : ''}
      ${eff.why === 'excluded' ? `<button class="btn small" data-act="include" data-id="${esc(id)}">Restore</button>` : ''}
      ${eff.why === 'revised' ? `<button class="btn small" data-act="restore-rev" data-id="${esc(id)}">Restore original</button>` : ''}
      <button class="btn small" data-act="note-on-record" data-id="${esc(id)}">Add a note</button>
      ${r.origin === 'user' && r.eventId ? `<button class="btn small warn" data-act="undo" data-ev="${esc(r.eventId)}">Undo</button>` : ''}</div>
      <div id="reviseForm"></div>`;
    if (ai) b += `<details class="grp"><summary>AI source check (not verification)</summary><div class="s muted" style="font-size:12px">An AI model (${esc(ai.model || '?')}, ${esc(ai.reviewed_at || '')}) read the cited source: <b>${esc(ai.result)}</b>${ai.risk ? ' · risk ' + esc(ai.risk) : ''}. ${esc(trim(ai.explanation, 500))}</div></details>`;
    if (r.raw) b += `<details class="grp"><summary>Imported row as typed</summary><pre class="json">${esc(JSON.stringify(r.raw, null, 1))}</pre></details>`;
    if (r.legacy) b += `<details class="grp"><summary>Original fields not shown above</summary><pre class="json">${esc(JSON.stringify(r.legacy.fields, null, 1))}</pre></details>`;
    return this.frame('Record · ' + pl, `${esc(r.subjects.map(s => kb.label(s)).join(', ') || 'General knowledge')}`, b);
  }

  edge(kb, id) {
    const S = kb.state; const e = S.edges.get(id); if (!e) return null;
    const pl = kb.predicates[e.predicate]?.label || e.predicate;
    let b = `<p><a href="#" data-ent="${esc(e.from)}">${esc(kb.label(e.from))}</a> — <b>${esc(pl)}</b> → <a href="#" data-ent="${esc(e.to)}">${esc(kb.label(e.to))}</a></p>
      <dl class="kv"><dt>Formed by</dt><dd>${esc(e.formation)}${e.formation === 'derived' ? ' (computed by a rule from records; not stated by a source)' : e.formation === 'candidate' ? ' (inferred, not verified — never shown as fact)' : ' (stated in records)'}</dd>
      <dt>Supported by</dt><dd>${e.recordIds.length} record(s)${e.relationIds.length ? `, ${e.relationIds.length} rule/ontology relation(s)` : ''}</dd></dl>`;
    if (kb.predicates[e.predicate]?.note) b += `<div class="warnbox">${esc(kb.predicates[e.predicate].note)}</div>`;
    for (const rid of e.relationIds) {
      const rel = S.relations.get(rid); if (!rel) continue;
      b += `<div class="orig" style="margin:6px 0"><b>${esc(rel.rule || rel.formation)}</b>${rel.verdict ? ' · ' + esc(rel.verdict) : ''}${rel.note ? '<br>' + esc(rel.note) : ''}<br><span class="faint mono">${esc(rel.legacyRef || rel.id)}</span>
        ${rel.supportingRecordIds?.length ? `<br>${rel.supportingRecordIds.length} supporting record(s); ${(rel._eff.liveSupport || rel.supportingRecordIds).length} in effect` : ''}
        <div class="iactions"><button class="btn small" data-act="exclude" data-id="${esc(rid)}">Exclude this relation</button></div></div>`;
      for (const sid of (rel.supportingRecordIds || []).slice(0, 12)) { const r = S.records.get(sid); if (r) b += recCard(kb, r); }
    }
    b += `<h4>Records</h4>` + e.recordIds.slice(0, 40).map(rid => recCard(kb, S.records.get(rid))).join('');
    return this.frame('Relation', esc(pl), b);
  }

  cell(kb, ent, pred) {
    const S = kb.state; const e = S.entities.get(ent); if (!e) return null;
    if (pred === '__mine') {
      const recs = kb.recordsOf(ent).filter(r => r.origin === 'user');
      return this.frame('Matrix cell · My knowledge', `<i>${esc(e.name)}</i>`, (recs.length ? recs.map(r => recCard(kb, r)).join('') : '<p class="muted">Nothing of yours yet.</p>') +
        `<div class="iactions"><button class="btn small" data-act="note" data-id="${esc(ent)}">Add knowledge about it</button></div>`);
    }
    const c = kb.cell(ent, pred); const pl = kb.predicates[pred]?.label || pred;
    const expl = { none: 'Not recorded: no active record. This is a gap, not a negative.', conflict: 'Sources disagree. All values are kept side by side; none is averaged or preferred.',
      verified: 'At least one record was verified in the source database.', documented: 'Documented by the cited source.', unverified: 'Recorded from a source, not verified.' }[c.state];
    let b = `<p>${statusDot(c.state)}${esc(expl)}</p>` + c.records.map(r => recCard(kb, r)).join('');
    if (c.history.length) b += `<details class="grp"><summary>History<span class="n">${c.history.length}</span></summary>${c.history.map(r => recCard(kb, r)).join('')}</details>`;
    b += `<div class="iactions"><button class="btn small" data-act="note" data-id="${esc(ent)}">Add knowledge about ${esc(e.name)}</button></div>`;
    return this.frame('Matrix cell · ' + pl, `<i>${esc(e.name)}</i>`, b);
  }

  act(a, d) {
    const A = this.app;
    if (a === 'focus') { A.setView('graph'); A.setFocus(d.id); }
    else if (a === 'note') A.openAdd('note', { subjects: [d.id] });
    else if (a === 'note-on-record') { const r = A.kb.state.records.get(d.id); A.openAdd('note', { subjects: r ? r.subjects.slice() : [], about: d.id }); }
    else if (a === 'table') A.showInTable(d.id);
    else if (a === 'dataset') A.showDataset(d.id);
    else if (a === 'undo') A.commit({ type: 'undo', target: d.ev }, 'Undone');
    else if (a === 'exclude') this.excludeForm(d.id);
    else if (a === 'include') A.commit({ type: 'include', target: d.id, label: 'Restored ' + d.id }, 'Restored');
    else if (a === 'restore-rev') {
      const by = A.kb.state.supersededBy.get(d.id); const rev = A.kb.state.records.get(by);
      if (rev?.eventId) A.commit({ type: 'undo', target: rev.eventId, label: 'Restored original ' + d.id }, 'Original restored');
    }
    else if (a === 'revise') this.reviseForm(d.id);
  }

  excludeForm(id) {
    const host = this.el.querySelector('#reviseForm') || this.el.querySelector('.ibody');
    const f = document.createElement('div'); f.className = 'form';
    f.innerHTML = `<label>Why leave it out? (optional, kept with the change)<input id="exWhy" placeholder="e.g. not relevant to coastal BC projects"></label>
      <div class="muted" style="font-size:12px">Excluding hides it from your effective knowledge and retrieval; the original and its source stay in history and can be restored.</div>
      <div class="iactions"><button class="btn small primary" id="exOk">Exclude</button><button class="btn small" id="exNo">Cancel</button></div>`;
    host.prepend(f);
    f.querySelector('#exOk').onclick = () => this.app.commit({ type: 'exclude', target: id, reason: f.querySelector('#exWhy').value.trim(), label: 'Excluded ' + id }, 'Excluded');
    f.querySelector('#exNo').onclick = () => f.remove();
    f.querySelector('#exWhy').focus();
  }

  reviseForm(id) {
    const A = this.app; const kb = A.kb; const r = kb.state.records.get(id);
    const host = this.el.querySelector('#reviseForm');
    const places = [...kb.state.entities.values()].filter(e => e.facet === 'place' || (e.id.startsWith('place:') && e.type === 'concept'));
    host.innerHTML = `<div class="form"><div class="okbox">You are writing your own copy. The original record and its source stay unchanged and can be restored.</div>
      <label>Value<input id="rvVal" value="${esc(kb.formatValue(r))}"></label>
      <label>Statement<textarea id="rvStmt">${esc(r.statement)}</textarea></label>
      <label>Context<input id="rvCtx" value="${esc(r.context?.text || '')}"></label>
      <label>Place<select id="rvPlace"><option value="">not stated</option>${places.map(p => `<option value="${esc(p.id)}" ${p.id === r.context?.place ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label>Why (kept with the revision)<input id="rvWhy" placeholder="e.g. in Vancouver gardens it needs summer water for the first two years"></label>
      <div class="iactions"><button class="btn small primary" id="rvOk">Save revision</button><button class="btn small" id="rvNo">Cancel</button></div></div>`;
    host.querySelector('#rvNo').onclick = () => { host.innerHTML = ''; };
    host.querySelector('#rvOk').onclick = () => {
      const ev = makeRevision(kb, id, { valueText: host.querySelector('#rvVal').value.trim(), statement: host.querySelector('#rvStmt').value.trim(),
        contextText: host.querySelector('#rvCtx').value.trim(), place: host.querySelector('#rvPlace').value || null, why: host.querySelector('#rvWhy').value.trim() });
      const e = A.commit(ev, 'Revision saved');
      if (e) A.select({ kind: 'record', id: ev.record.id });
    };
    host.querySelector('#rvVal').focus();
  }
}
