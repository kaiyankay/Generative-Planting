// Plant Library: Network (shared records), Profiles (plates), Compare, Seasons — over one scope chosen by four
// independent dimensions (coverage · origin · identity · contribution). Counts are per stable entity id.
import * as A from '../analysis.js';
import { esc, sci, plantVisual, fmtN, mark, glyph, THEME_COLOR, trim } from '../ui.js';
import { bindCommon, h01, convexHull, smoothClosed, textW } from './common.js';
import { compareTable } from './compare.js';
import { seasonsView } from './seasons.js';

const DIMS = [
  ['coverage', 'Coverage', A.COVERAGE_LEVEL],
  ['origin', 'Origin', { library: 'Plant Library', detroit: 'Detroit plan', survey: 'Survey', robertson: 'Robertson 1929', lists: 'My lists', mine: 'Added by me' }],
  ['status', 'Identity', { established: 'Established', provisional: 'Provisional', candidate: 'Unconfirmed', placeholder: 'Placeholder' }],
  ['contrib', 'Contribution', { preset: 'Preset', added: 'Added by me', annotated: 'With my knowledge' }],
];

export function scope(app) {
  const kb = app.kbv(); const facts = A.allPlants(kb);
  let list = A.filterPlants(facts, app.lib);
  if (app.lib.withMine && app.layer !== 'preset') { const have = new Set(list.map(f => f.id)); for (const f of facts) if (!have.has(f.id) && (f.contrib.has('added') || f.contrib.has('annotated'))) list.push(f); }
  const rank = { full: 0, partial: 1, names: 2 };
  list.sort((a, b) => rank[a.coverage.level] - rank[b.coverage.level] || (b.mine - a.mine) || (a.entity.commonName || a.entity.name).localeCompare(b.entity.commonName || b.entity.name));
  return { facts, list };
}

export function head(app) {
  const { list } = scope(app); const t = A.plantTally(list);
  const ledes = {
    network: 'Plants linked through what their sources record — water, tolerance, ecology, light. Every line is one or more records; a shared attribute is not compatibility.',
    profiles: 'One plate per plant. The strip shows which kinds of professional knowledge exist for it; hatched = known only for its species.',
    compare: 'The same questions across plants, drawn as values. Open any cell for the records behind it.',
    seasons: 'Flowering months by source and place, side by side.',
  };
  return { title: 'Plant Library', lede: ledes[app.view] || '',
    scope: `<b>${fmtN(list.length)}</b> in view · ${fmtN(t.species)} species · ${fmtN(t.cultivars)} cultivars${t.candidates ? ` · ${t.candidates} unconfirmed` : ''}${t.placeholders ? ` · ${t.placeholders} placeholders` : ''}<br>${fmtN(t.records)} records about them` };
}

export function contains(app, sel) { return sel?.kind === 'entity' && A.isPlant(app.kbv().state.entities.get(sel.id)); }

export function render(host, app) {
  const { facts, list } = scope(app);
  const bar = filterBar(app, facts);
  const ids = list.map(f => f.id);
  if (app.view === 'network') return network(host, app, list, bar);
  host.innerHTML = bar + layerNote(app, list) + (app.view === 'profiles' ? profiles(app, list) : app.view === 'compare' ? `<div class="pad" style="padding-top:4px">${compareTable(app, app.mineMode ? ids.filter(id => list.find(f => f.id === id).contrib.size > 1 || list.find(f => f.id === id).contrib.has('added')) : ids.slice(0, 80), { empty: app.mineMode ? 'You have not added or changed knowledge about any plant in this scope yet.' : '' })}${ids.length > 80 && !app.mineMode ? `<p class="section-cap">Showing the first 80 of ${ids.length}; narrow the scope with the filters above.</p>` : ''}</div>`
    : seasonsView(app, ids.slice(0, 120)));
  bindFilters(host, app); bindCommon(host, app, { more: () => { app._plates = 1e9; app.renderBody(); } });
}

function layerNote(app, list) {
  if (app.layer === 'preset') return `<div class="layer-note">Preset — the prepared knowledge exactly as migrated. Your additions and edits are not shown.</div>`;
  if (app.mineMode) { const n = list.filter(f => f.contrib.has('added') || f.contrib.has('annotated')).length; return `<div class="layer-note mine"><b>◆ My knowledge</b> — ${n ? `${n} plant${n > 1 ? 's' : ''} you added or wrote about, against their preset context` : 'nothing of yours in this scope yet'}.</div>`; }
  return '';
}

function filterBar(app, facts) {
  const f = app.lib;
  const count = (dim, k) => A.filterPlants(facts, { ...f, [dim]: new Set([k]) }).length;
  const active = DIMS.flatMap(([dim, label, opts]) => [...f[dim]].map(k => `<button class="chip" data-f="${dim}|${k}" title="remove">${esc(label)}: ${esc(opts[k])} ×</button>`));
  const mineAdded = app.lib.withMine && app.layer !== 'preset' && facts.some(x => (x.contrib.has('added') || x.contrib.has('annotated')) && !A.filterPlants([x], f).length);
  const summary = `<div class="fbar" style="gap:6px 12px"><span class="dim">Scope</span>${active.join('') || '<span>all plants</span>'}${mineAdded ? '<span class="mk mk-mine"><b>◆</b> + my plants</span>' : ''}
    <button class="btn small quiet" data-f="toggle" aria-expanded="${!!f.open}">${f.open ? 'Hide filters' : 'Filter by coverage, origin, identity, contribution'}</button>${active.length ? '<button class="btn small quiet" data-f="clear">Clear</button>' : ''}</div>`;
  if (!f.open) return summary;
  return summary + `<div class="fbar" style="background:var(--wash)">${DIMS.map(([dim, label, opts]) => `<div class="fgrp"><span>${label}</span>${Object.entries(opts).map(([k, l]) => `<button class="fopt ${dim === 'contrib' && k !== 'preset' ? 'mine' : ''}" data-f="${dim}|${k}" aria-pressed="${f[dim].has(k)}">${l} <span class="num">${count(dim, k)}</span></button>`).join('')}</div>`).join('')}
    <span class="dim" style="font-size:10.5px">Independent dimensions: one plant can be a full profile, in a Detroit recipe and carry your notes at once. Counts are plants (one per stable identity), not records.</span></div>`;
}
function bindFilters(host, app) {
  host.querySelectorAll('[data-f]').forEach(b => b.onclick = ev => {
    ev.stopPropagation();
    if (b.dataset.f === 'toggle') { app.lib.open = !app.lib.open; app.renderBody(); return; }
    if (b.dataset.f === 'clear') { for (const k of ['coverage', 'origin', 'status', 'contrib']) app.lib[k] = new Set(); }
    else { const [d, k] = b.dataset.f.split('|'); const s = app.lib[d]; s.has(k) ? s.delete(k) : s.add(k); }
    app.renderHead(); app.renderBody();
  });
}

// ---------- Profiles ----------
function profiles(app, list) {
  const kb = app.kbv(); const lim = app._plates || 120;
  const show = app.mineMode ? list.filter(f => f.contrib.has('added') || f.contrib.has('annotated')) : list;
  const key = `<div class="covkey"><span>Knowledge strip:</span>${A.KTYPES.map(([, l]) => esc(l)).join(' · ')}<span style="margin-left:10px"><i style="background:var(--botanic)"></i>recorded</span><span><i style="background:repeating-linear-gradient(135deg,var(--botanic) 0 1.5px,transparent 1.5px 4px)"></i>species only</span><span><i style="background:repeating-linear-gradient(90deg,var(--ink-3) 0 1px,transparent 1px 3px)"></i>name-match lead</span><span><i style="background:var(--mine)"></i>mine</span></div>`;
  if (!show.length) return key + `<div class="empty">${app.mineMode ? 'No plant in this scope carries your knowledge yet. Use <b>Add knowledge</b>, or open a plant and write what you know.' : 'No plant matches these filters.'}</div>`;
  return key + `<div class="plates">${show.slice(0, lim).map(f => plate(kb, f, app)).join('')}</div>${show.length > lim ? `<div class="pad"><button class="btn box" data-act="more">Show all ${fmtN(show.length)}</button></div>` : ''}`;
}
function plate(kb, f, app) {
  const e = f.entity; const c = f.coverage;
  const strip = A.KTYPES.map(([k]) => { const d = c.direct[k] || 0; const v = c.via[k] || 0; const leadOnly = k === 'research' && d && A.activeOf(kb, f.id).filter(r => A.ktypeOf(r) === 'research').every(A.isLead);
    const cls = k === 'mine' ? (d ? 'mine' : '') : d ? (leadOnly ? 'lead' : 'on') : v ? 'via' : ''; return `<i class="${cls}" title="${esc(A.KTYPES.find(x => x[0] === k)[1])}: ${d}${v ? ` · species ${v}` : ''}"></i>`; }).join('');
  const st = f.status === 'candidate' ? mark.candidate() : f.status === 'placeholder' ? mark.placeholder() : f.status === 'provisional' ? mark.provisional() : '';
  const orig = [...f.origins].map(o => ({ library: 'Library', detroit: 'Detroit plan', survey: 'Survey', robertson: 'Robertson', lists: 'My list', mine: 'Mine' }[o])).join(' · ');
  const fresh = app.fresh.ids.has(f.id);
  return `<button class="plate ${f.mine || f.contrib.has('added') ? 'mine-touched' : ''}" data-ent="${esc(f.id)}" data-key="${esc(f.id)}" ${fresh ? 'style="box-shadow:inset 0 0 0 1.5px var(--mine)"' : ''}>
    <div class="vis">${plantVisual(e, 104)}</div>
    <div>${e.commonName ? `<span class="pl-c">${esc(e.commonName)}</span><span class="pl-s">${sci(e.name)}</span>` : `<span class="pl-s solo">${sci(e.name)}</span>`}</div>
    <div class="cov">${strip}</div>
    <div class="tags"><span>${esc(A.COVERAGE_LEVEL[c.level])}${c.species && c.attrsVia ? ` · species ${c.attrsVia}/6` : ''}</span><span>${esc(orig)}</span>${st}${f.mine ? `<span class="mk mk-mine"><b>◆</b> ${f.mine}</span>` : ''}</div></button>`;
}

// ---------- Network: shared records among the plants in scope ----------
const AREA = ['#EEF2EF', '#F4F2EB', '#EDF1F4', '#F3EEF1', '#F0F2EA'];
function network(host, app, list, bar) {
  const kb = app.kbv();
  const usable = list.filter(f => f.coverage.attrs > 0 || f.contrib.has('added') || f.mine).slice(0, 36);
  const ids = usable.map(f => f.id);
  const net = A.sharedNetwork(kb, ids, { themes: app.lib.themes, expandCommon: app.lib.expandCommon });
  host.classList.add('fill');
  const T = A.THEMES;
  const mineN = app.layer !== 'preset' ? usable.filter(f => f.mine || f.contrib.has('added')) : [];
  host.innerHTML = `<div class="netwrap">${bar}${layerNote(app, list)}<div class="netbody" style="display:grid;grid-template-rows:auto 1fr auto">
    <div class="netbar"><div class="legend"><span>Shared records</span>${Object.entries(T).map(([k, t]) => `<button data-theme="${k}" aria-pressed="${app.lib.themes.includes(k)}"><span class="sq" style="background:${THEME_COLOR[k]}"></span>${esc(t.label)}</button>`).join('')}
      <span><span class="sw" style="border-top-width:1px"></span><span class="sw" style="border-top-width:3px;width:12px"></span>more sources</span><span><span class="sw dashed"></span>listed together by a designer</span>${app.layer !== 'preset' ? '<span><span class="sw mine"></span>◆ includes my knowledge</span>' : ''}</div>
      <span class="dim" style="margin-left:auto">click a plant or attribute to inspect · double-click a plant to explore its connections${list.length > usable.length ? ` · ${list.length - usable.length} plants without attribute records are in Profiles` : ''}</span></div>
    <div class="netcanvas" id="nc"></div>
    ${band(app, kb, net, usable)}</div></div>`;
  const nc = host.querySelector('#nc');
  const W = Math.max(480, nc.clientWidth), H = Math.max(320, nc.clientHeight);
  if (!ids.length) { nc.innerHTML = `<div class="empty">No plant in this scope has attribute records to share. Widen the filters, or open <b>Profiles</b>.</div>`; bindFilters(host, app); return; }
  const L = layout(net, ids, W, H);
  const mineMode = app.mineMode;
  const fresh = app.fresh.ids;
  let s = `<svg class="net" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Network of shared records">`;
  // exploratory groups as areas (never links)
  net.groups.forEach((g, i) => {
    const pts = []; for (const p of g.plants) { const q = L.pos.get(p); for (let a = 0; a < 12; a++) pts.push([q[0] + 74 * Math.cos(a * Math.PI / 6), q[1] + 8 + 66 * Math.sin(a * Math.PI / 6)]); }
    const hull = convexHull(pts); const left = hull.reduce((m, p) => p[0] < m[0] ? p : m, hull[0]);
    s += `<path class="area" d="${smoothClosed(hull)}" fill="${AREA[i % AREA.length]}"/><text class="grp-l" x="${Math.max(4, left[0] + 8)}" y="${left[1] - 30}" text-anchor="start">group ${i + 1}</text>`;
  });
  for (const c of net.colisted) { const a = L.pos.get(c.a), b = L.pos.get(c.b); if (!a || !b) continue; const mx = (a[0] + b[0]) / 2 + (a[1] - b[1]) * .12, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * .12;
    s += `<path class="edge dashed ${mineMode ? 'dim' : ''}" d="M${a[0]},${a[1]}Q${mx},${my} ${b[0]},${b[1]}" stroke="var(--ink-3)" stroke-width="1" data-p="${esc(c.a)} ${esc(c.b)}"/><path class="hit" d="M${a[0]},${a[1]}Q${mx},${my} ${b[0]},${b[1]}" data-ev="co|${esc(c.recordId)}"/>`; }
  for (const h of net.hubs) { const hp = L.pos.get(h.id); for (const l of h.links) { const p = L.pos.get(l.plant); if (!p) continue;
    const w = Math.min(4.5, 0.7 + 0.85 * (l.sources - 1)); const cls = `edge ${l.mine ? 'mine' : ''} ${mineMode && !l.mine ? 'dim' : ''}`;
    s += `<line class="${cls}" x1="${p[0]}" y1="${p[1]}" x2="${hp[0]}" y2="${hp[1]}" stroke="${THEME_COLOR[h.theme]}" stroke-width="${w.toFixed(2)}" data-p="${esc(l.plant)}" data-h="${esc(h.id)}"/>`
      + `<line class="hit" x1="${p[0]}" y1="${p[1]}" x2="${hp[0]}" y2="${hp[1]}" data-ev="${esc(l.plant)}|${esc(h.id)}"/>`; } }
  for (const h of net.hubs) { const [x, y] = L.pos.get(h.id); const w = textW(h.label) + 26; const n = h.plants.length;
    s += `<g class="node hub ${mineMode && !h.mine ? 'fade' : ''}" data-key="hub:${esc(h.id)}" data-hub="${esc(h.id)}" transform="translate(${x},${y})"><rect class="box" x="${-w / 2}" y="-9" width="${w}" height="18"/><line class="tick" x1="${-w / 2 + 2}" x2="${-w / 2 + 2}" y1="-6" y2="6" stroke="${THEME_COLOR[h.theme]}"/><text x="${-w / 2 + 9}" y="4">${esc(h.label)}</text><text class="n" x="${w / 2 - 3}" y="4" text-anchor="end">${n}</text></g>`; }
  for (const id of ids) { const p = L.pos.get(id); if (!p) continue; const f = usable.find(x => x.id === id); const e = f.entity; const [x, y] = p;
    const isMine = f.mine || f.contrib.has('added');
    s += `<g class="node plant ${mineMode && !isMine ? 'fade' : ''} ${isMine && app.layer !== 'preset' ? 'mine' : ''}" data-key="${esc(id)}" data-ent="${esc(id)}" transform="translate(${x},${y})">
      <circle class="ring" r="33" ${fresh.has(id) ? 'style="stroke:var(--mine);stroke-width:2"' : ''}/>${e.seedSet === 'planting-db-10' ? `<image href="art/${esc(id)}.webp" x="-27" y="-31" width="54" height="58" preserveAspectRatio="xMidYMid meet"/>` : `<g transform="translate(-15,-17) scale(1.25)" class="glyph">${glyph(e.plantType || 'unknown', 24).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`}
      <text class="lab-c halo-t" y="49" text-anchor="middle">${esc(e.commonName || '')}</text><text class="lab-s halo-t" y="${e.commonName ? 62 : 49}" text-anchor="middle">${esc(e.name)}</text>
      ${isMine && app.layer !== 'preset' ? `<text class="mine-t halo-t" x="27" y="-24">◆${f.mine ? ' ' + f.mine : ''}</text>` : ''}</g>`; }
  s += `</svg><div class="tip" hidden></div>`;
  nc.innerHTML = s;
  const svg = nc.querySelector('svg'); const tip = nc.querySelector('.tip');
  const hl = (pid, hid) => {
    svg.querySelectorAll('.edge').forEach(el => { const on = (pid && (el.dataset.p || '').split(' ').includes(pid)) || (hid && el.dataset.h === hid); el.classList.toggle('fade', !!(pid || hid) && !on); });
    svg.querySelectorAll('.node').forEach(el => { const id = el.dataset.ent || el.dataset.hub; const on = !pid && !hid ? true : id === pid || id === hid || (pid && net.hubs.find(h => h.id === id)?.plants.includes(pid)) || (hid && net.hubs.find(h => h.id === hid)?.plants.includes(id)); el.classList.toggle('fade', !on && !(mineMode && el.classList.contains('fade'))); });
  };
  svg.addEventListener('mouseover', ev => {
    const g = ev.target.closest('.node'); if (!g) return;
    if (g.dataset.ent) { const f = usable.find(x => x.id === g.dataset.ent); const hubs = net.hubs.filter(h => h.plants.includes(f.id)).length; const uq = (net.unique.get(f.id) || []).length;
      showTip(tip, g, `<b>${esc(f.entity.commonName || f.entity.name)}</b><br>${f.active} records · ${hubs} shared attributes${uq ? ` · ${uq} carried by no other plant here` : ''}${f.mine ? `<br><span style="color:var(--mine-ink)">◆ ${f.mine} of mine</span>` : ''}`); hl(f.id, null); }
    else if (g.dataset.hub) { const h = net.hubs.find(x => x.id === g.dataset.hub); showTip(tip, g, `<b>${esc(h.label)}</b> · ${esc(A.THEMES[h.theme].label)}<br>${h.plants.length} plants · ${h.links.reduce((a, l) => a + l.records.length, 0)} records`); hl(null, h.id); }
  });
  svg.addEventListener('mouseout', ev => { if (!ev.relatedTarget?.closest?.('.node')) { tip.hidden = true; hl(null, null); } });
  svg.addEventListener('click', ev => {
    const hit = ev.target.closest('.hit'); const g = ev.target.closest('.node');
    if (g?.dataset.ent) return app.select({ kind: 'entity', id: g.dataset.ent });
    if (g?.dataset.hub) { const h = net.hubs.find(x => x.id === g.dataset.hub); return app.select({ kind: 'hub', id: h.id, plants: h.plants, key: 'hub:' + h.id }); }
    if (hit) { const [a, b] = hit.dataset.ev.split('|');
      if (a === 'co') return app.select({ kind: 'record', id: b });
      const h = net.hubs.find(x => x.id === b); const l = h.links.find(x => x.plant === a);
      return app.select({ kind: 'evidence', title: `${kb.label(a)} — ${h.label}`, sub: `${l.records.length} record${l.records.length > 1 ? 's' : ''} from ${l.sources} source${l.sources > 1 ? 's' : ''}. A shared attribute does not make two plants compatible.`, recordIds: l.records, key: 'ev:' + a + '|' + b }); }
    if (!g && !hit) app.select(null);
  });
  svg.addEventListener('dblclick', ev => { const g = ev.target.closest('.node'); if (g?.dataset.ent) app.explore(g.dataset.ent); });
  host.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { const t = b.dataset.theme; const th = app.lib.themes; app.lib.themes = th.includes(t) ? th.filter(x => x !== t) : [...th, t]; app.renderBody(); });
  host.querySelector('[data-common]')?.addEventListener('click', () => { app.lib.expandCommon = !app.lib.expandCommon; app.renderBody(); });
  bindFilters(host, app);
  host.querySelectorAll('.band [data-ent]').forEach(b => b.onclick = () => app.select({ kind: 'entity', id: b.dataset.ent }));
  host.querySelectorAll('.band [data-uniq]').forEach(b => b.onclick = () => { const u = net.unique.get(b.dataset.uniq) || []; app.select({ kind: 'evidence', title: `Only ${kb.label(b.dataset.uniq)} carries these here`, sub: 'Attributes recorded for this plant and for no other plant in the current scope. Unique knowledge stays visible even without a shared link.', recordIds: [...new Set(u.flatMap(h => h.links.flatMap(l => l.records)))], key: 'uq:' + b.dataset.uniq }); });
  if (app.sel) app.markSelection();
}
function showTip(tip, g, html) { const r = g.getBoundingClientRect(); const pr = tip.parentElement.getBoundingClientRect(); tip.innerHTML = html; tip.hidden = false; tip.style.left = Math.min(pr.width - 300, r.right - pr.left + 8) + 'px'; tip.style.top = (r.top - pr.top) + 'px'; }

function band(app, kb, net, usable) {
  const nm = id => { const e = kb.state.entities.get(id); return `<button data-ent="${esc(id)}">${e.commonName ? esc(e.commonName) : sci(e.name)}</button>`; };
  const groups = net.groups.length ? net.groups.map((g, i) => `<p class="it"><span class="sq" style="display:inline-block;width:9px;height:9px;background:${AREA[i % AREA.length]};border:1px solid var(--rule-2);margin-right:5px;vertical-align:-1px"></span><b>Group ${i + 1}</b> ${g.plants.map(nm).join(', ')}${g.sharedBy.length ? `<br><span class="dim">share ${g.sharedBy.map(h => esc(kb.label(h))).join(' · ')}</span>` : ''}</p>`).join('') : '<p class="it dim">No two plants share enough here to group.</p>';
  const uniq = [...net.unique].sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([p, hs]) => `<p class="it"><button data-uniq="${esc(p)}">${esc(kb.state.entities.get(p).commonName || kb.label(p))}</button> <span class="num dim">${hs.length}</span> <span class="dim">${esc(trim(hs.slice(0, 3).map(h => h.label).join(', '), 48))}</span></p>`).join('') || '<p class="it dim">Every recorded attribute here is shared.</p>';
  const common = net.common.length ? `<p class="it">${net.common.map(h => `${esc(h.label)} <span class="num dim">${h.plants.length}</span>`).join(' · ')}</p><p class="it"><button class="btn small" data-common>${app.lib.expandCommon ? 'Fold them again' : 'Draw them in the network'}</button></p>` : '<p class="it dim">None.</p>';
  const iso = net.isolated.length ? net.isolated.map(nm).join(', ') : '';
  const gapT = {}; for (const g of net.gaps) (gapT[g.theme] = gapT[g.theme] || []).push(g.plant);
  const gaps = Object.entries(gapT).filter(([, ps]) => ps.length < usable.length).map(([t, ps]) => `<p class="it">No ${esc(A.THEMES[t].label.toLowerCase())} record shared: ${ps.slice(0, 6).map(nm).join(', ')}${ps.length > 6 ? ` +${ps.length - 6}` : ''}</p>`).join('');
  return `<div class="band">
    <div><h5>Exploratory groups · from shared records</h5>${groups}<p class="it dim" style="font-size:10.5px">Computed now from the records in view (average linkage, Jaccard ≥ 0.25). Not ecological communities.</p></div>
    <div><h5>Carried by one plant only</h5>${uniq}</div>
    <div><h5>Common to ${net.cut === Infinity ? 'all' : `≥ ${net.cut} of ${net.n}`} · folded</h5>${common}</div>
    <div><h5>Not linked here${iso ? '' : ' · gaps'}</h5>${iso ? `<p class="it">${iso}</p><p class="it dim">No shared attribute record in this scope — still in the library and in retrieval.</p>` : ''}${gaps || (iso ? '' : '<p class="it dim">None.</p>')}</div></div>`;
}

const layoutCache = new Map();
function layout(net, ids, W, H) {
  const key = W + 'x' + H + '|' + ids.join(',') + '|' + net.hubs.map(h => h.id + h.plants.length).join(',') + '|' + net.groups.map(g => g.plants.join('+')).join('/');
  if (layoutCache.has(key)) return layoutCache.get(key);
  const pos = new Map(); const gOf = new Map(); net.groups.forEach((g, i) => g.plants.forEach(p => gOf.set(p, i)));
  const plants = ids.filter(id => !net.isolated.includes(id)).concat(net.isolated);
  const ungrouped = plants.filter(p => !gOf.has(p)); const ng = net.groups.length + (ungrouped.length ? 1 : 0) || 1; const cx = W / 2, cy = H / 2 - 6;
  const centres = [];
  for (let i = 0; i < ng; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / ng + (ng === 2 ? Math.PI / 2 : 0); centres.push(ng === 1 ? [cx, cy] : [cx + W * 0.27 * Math.cos(a), cy + H * 0.24 * Math.sin(a)]); }
  const members = new Map(); for (const p of plants) { const g = gOf.has(p) ? gOf.get(p) : net.groups.length; if (!members.has(g)) members.set(g, []); members.get(g).push(p); }
  for (const [g, ps] of members) { const r = ps.length === 1 ? 0 : 50 + 32 * Math.sqrt(ps.length); ps.forEach((p, i) => { const a = i * 2 * Math.PI / ps.length + h01(p) * .4; pos.set(p, [centres[g][0] + r * Math.cos(a), centres[g][1] + r * Math.sin(a)]); }); }
  for (const h of net.hubs) { let x = 0, y = 0; for (const p of h.plants) { x += pos.get(p)[0]; y += pos.get(p)[1]; } pos.set(h.id, [x / h.plants.length + (h01(h.id) - .5) * 40, y / h.plants.length + (h01(h.id + 'y') - .5) * 40]); }
  const isHub = new Map(net.hubs.map(h => [h.id, h]));
  const rad = id => isHub.has(id) ? Math.max(24, textW(isHub.get(id).label) / 2 + 16) : 64;
  const nodes = [...pos.keys()];
  for (let it = 0; it < 320; it++) {
    const cool = 1 - it / 340; const F = new Map(nodes.map(n => [n, [0, 0]]));
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]; const pa = pos.get(a), pb = pos.get(b);
      let dx = pa[0] - pb[0], dy = pa[1] - pb[1]; let d = Math.hypot(dx, dy) || .01; const min = rad(a) + rad(b);
      const f = (d < min * 1.25 ? (min * 1.25 - d) * .35 : 0) + 1400 / (d * d);
      F.get(a)[0] += dx / d * f; F.get(a)[1] += dy / d * f; F.get(b)[0] -= dx / d * f; F.get(b)[1] -= dy / d * f;
    }
    for (const h of net.hubs) for (const p of h.plants) { const ph = pos.get(h.id), pp = pos.get(p); const dx = pp[0] - ph[0], dy = pp[1] - ph[1]; const d = Math.hypot(dx, dy) || .01; const f = (d - 120) * .035;
      F.get(h.id)[0] += dx / d * f; F.get(h.id)[1] += dy / d * f; F.get(p)[0] -= dx / d * f * .4; F.get(p)[1] -= dy / d * f * .4; }
    for (const p of plants) { const g = gOf.has(p) ? gOf.get(p) : Math.min(net.groups.length, centres.length - 1); const c = centres[g]; const pp = pos.get(p); F.get(p)[0] += (c[0] - pp[0]) * .03; F.get(p)[1] += (c[1] - pp[1]) * .03; }
    for (const n of nodes) { const p = pos.get(n); const f = F.get(n); p[0] += Math.max(-12, Math.min(12, f[0])) * cool + (cx - p[0]) * .002; p[1] += Math.max(-12, Math.min(12, f[1])) * cool + (cy - p[1]) * .002;
      const r = isHub.has(n) ? rad(n) : 46; p[0] = Math.max(r + 6, Math.min(W - r - 6, p[0])); p[1] = Math.max(isHub.has(n) ? 18 : 40, Math.min(H - (isHub.has(n) ? 18 : 70), p[1])); }
  }
  // final pass: hub labels never sit on a plant drawing or its name
  for (let it = 0; it < 80; it++) for (const h of net.hubs) { const ph = pos.get(h.id); const hw = textW(h.label) / 2 + 16;
    for (const p of plants) { const pp = pos.get(p); const box = [pp[0] - 58, pp[1] - 38, pp[0] + 58, pp[1] + 68];
      if (ph[0] + hw > box[0] && ph[0] - hw < box[2] && ph[1] + 10 > box[1] && ph[1] - 10 < box[3]) { const up = ph[1] - box[1] + 10, dn = box[3] - ph[1] + 10; ph[1] += up < dn ? -Math.min(up, 6) : Math.min(dn, 6); ph[0] += ph[0] < pp[0] ? -2 : 2; } }
    for (const o of net.hubs) { if (o === h) continue; const po = pos.get(o.id); const ow = textW(o.label) / 2 + 16; if (Math.abs(ph[0] - po[0]) < hw + ow - 4 && Math.abs(ph[1] - po[1]) < 20) { ph[1] += ph[1] <= po[1] ? -2 : 2; } }
    ph[1] = Math.max(14, Math.min(H - 14, ph[1])); }
  const out = { pos }; layoutCache.set(key, out); return out;
}
