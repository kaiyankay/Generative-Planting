// Small shared UI helpers.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function layerBadge(r) {
  if (!r) return '';
  if (r._eff && !r._eff.active) return `<span class="lay inactive">${esc(r._eff.why === 'revised' ? 'revised by you' : r._eff.why === 'excluded' ? 'excluded by you' : r._eff.why)}</span>`;
  if (r.origin === 'user') return `<span class="lay user">${r.revises ? 'your revision' : 'yours'}</span>`;
  return `<span class="lay">base</span>`;
}

export function statusDot(st) {
  const cls = st === 'verified' ? 'verified' : st === 'documented' ? 'documented' : st === 'conflict' ? 'conflict' : st === 'none' ? 'none' : (st === 'personal' || st === 'personal revision' || st === 'imported') ? 'personal' : 'unverified';
  return `<span class="st ${cls}" title="${esc(st)}"></span>`;
}

export function sourceName(kb, r) {
  const s = r.sourceRefs?.[0]; if (!s) return '—';
  return kb.state.sources.get(s.sourceId)?.name || s.sourceId;
}

export function shortSource(kb, r) {
  const s = r.sourceRefs?.[0]; if (!s) return '—';
  const id = s.sourceId;
  if (id.startsWith('survey-r')) return 'survey ' + id.slice(7);
  const src = kb.state.sources.get(id);
  return src?.type === 'personal' ? 'you' : (id.length <= 14 ? id : (src?.name || id).slice(0, 22));
}

export function recCard(kb, r, { showSubject = false } = {}) {
  const v = kb.formatValue(r); const place = r.context?.place ? kb.label(r.context.place) : '';
  const subj = showSubject ? r.subjects.map(s => kb.label(s)).join(', ') + ' · ' : '';
  return `<div class="rec ${r.origin === 'user' ? 'mine' : ''} ${r._eff?.active ? '' : 'inactive'}" data-rec="${esc(r.id)}" tabindex="0" role="button">
    <div class="v">${statusDot(r.evidenceStatus)}${esc(subj)}${esc(v || r.predicate)}</div>
    <div class="s">${esc(trim(r.statement, 220))}</div>
    <div class="m">${layerBadge(r)}<span>${esc(shortSource(kb, r))}</span>${place ? `<span>· ${esc(place)}</span>` : ''}${r.extraction === 'not_run' ? '<span class="flag">not extracted</span>' : ''}</div></div>`;
}

export function trim(s, n) { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

export function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export function fmtTime(iso) { try { return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } }
