// Connections: the open knowledge graph, explored from any object — a plant, a research dataset, a recipe, a place,
// the designer survey or your own knowledge. Neighbours are grouped by the kind of relation that grounds them
// (records or relations); nothing is linked for layout's sake. Double-click (or "Centre here") walks on.
import * as A from '../analysis.js';
import { esc, sci, glyph, trim, THEME_COLOR } from '../ui.js';
import { h01, textW } from './common.js';

const ORDER = ['My knowledge', 'Added by me', 'My records about', 'Left out by me', 'Identity', 'Planting recipes', 'Designers (survey)', 'Research', 'Local data', 'Where it was recorded', 'Applies in', 'Places', 'Recipe',
  'Plants', 'Plants recorded here', 'Topics & rules', 'Topics', 'Sources'];
const PER_GROUP = 12;
const QUICK = [['achillea-millefolium', 'Yarrow'], ['ds:robertson-1929', 'Robertson 1929'], ['system:mix.B-matrix', 'B beds recipe'], ['src:survey', 'Designer survey'], ['place:vancouver', 'Metro Vancouver'], ['me', 'My knowledge']];

export function render(host, app) {
  const kb = app.kbv();
  const focus = app.focus || 'achillea-millefolium';
  const center = A.nodeInfo(kb, focus);
  const items = A.neighbours(kb, focus);
  host.classList.add('fill');
  const groups = new Map();
  for (const it of items) { if (!groups.has(it.group)) groups.set(it.group, []); groups.get(it.group).push(it); }
  const gkeys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  app._open = app._open || new Set();
  const shown = new Map();
  for (const g of gkeys) {
    const all = groups.get(g).sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || b.weight - a.weight || String(a.id).localeCompare(String(b.id)));
    const open = app._open.has(focus + '|' + g);
    // attribute groups are folded into one node by default (common ground stays reachable: click to unfold)
    if (g.startsWith('Attributes · ') && !open && all.length > 1) { const rids = [...new Set(all.flatMap(x => x.recordIds))]; shown.set(g, [{ id: 'agg:' + g, group: g, agg: true, label: `${all.length} attributes · click to unfold`, recordIds: rids, weight: rids.length, mine: all.some(x => x.mine) }]); continue; }
    shown.set(g, open ? all : all.slice(0, PER_GROUP));
  }
  const total = items.length; const recs = new Set(items.flatMap(i => i.recordIds)).size;
  const crumbs = app.trail.slice(-5).map(id => `<button data-go="${esc(id)}">${nameOf(kb, id)}</button><span class="dim">›</span>`).join('');
  host.innerHTML = `<div class="netwrap">
    <div class="netbar"><div class="crumbs">${crumbs}<span class="cur">${nameOf(kb, focus)}</span></div>
      <span class="dim">${total} connected objects · ${recs} records behind them · click to inspect, double-click to centre</span>${[...app._open].some(k => k.startsWith(focus + '|')) ? '<button class="btn small quiet" data-fold>Fold groups</button>' : ''}
      <span style="margin-left:auto" class="crumbs"><span class="dim">Start from</span>${QUICK.map(([id, l]) => `<button data-go="${esc(id)}">${esc(l)}</button>`).join('')}</span></div>
    <div class="netcanvas" id="cc"></div>
    <div class="netbar legend" style="border-top:1px solid var(--rule);border-bottom:0"><span><span class="sw"></span>stated in records (thicker = more records)</span><span><span class="sw dashed"></span>listed together by a designer</span><span><span class="sw dotted"></span>name match only (research lead) · identity link</span>${app.layer !== 'preset' ? '<span><span class="sw mine"></span>◆ my knowledge</span>' : ''}
      <span>${shapeKey()}</span></div></div>`;
  const cc = host.querySelector('#cc');
  const W = Math.max(520, cc.clientWidth), H = Math.max(360, cc.clientHeight);
  if (!items.length) { cc.innerHTML = `<div class="empty"><b>${nameOf(kb, focus)}</b> has no recorded connections${app.layer === 'preset' && focus === 'me' ? ' in the Preset (your knowledge is not part of it)' : ''}.${focus === 'me' ? ' Add a plant, a note or a list and it will appear here.' : ''}</div>`; bindBar(host, app); return; }
  const cx = W / 2, cy = H / 2; const R = Math.min(W * .36, H * .38);
  const weights = gkeys.map(g => Math.max(2.4, shown.get(g).length + 1.6 + (!shown.get(g)[0]?.agg && groups.get(g).length > shown.get(g).length ? 1 : 0)));
  const sum = weights.reduce((a, b) => a + b, 0);
  let ang = -Math.PI / 2 - Math.PI * weights[0] / sum;
  let s = `<svg class="net" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  const nodesSvg = []; const labels = [];
  gkeys.forEach((g, gi) => {
    const span = 2 * Math.PI * weights[gi] / sum; const list = shown.get(g); const more = list[0]?.agg ? 0 : groups.get(g).length - list.length;
    const a0 = ang + span * .5 / (list.length + 1.6 + (more ? 1 : 0)) * 1.6 / 2;
    const step = span / (list.length + 1.6 + (more ? 1 : 0));
    const mid = ang + span / 2;
    const gl = [cx + (R + 46) * Math.cos(mid), cy + (R + 46) * Math.sin(mid) + 4];
    labels.push(list[0]?.agg ? '' : `<text class="grp-l" x="${gl[0].toFixed(1)}" y="${gl[1].toFixed(1)}" text-anchor="${Math.cos(mid) > .3 ? 'start' : Math.cos(mid) < -.3 ? 'end' : 'middle'}">${esc(g)} · ${groups.get(g).length}</text>`);
    list.forEach((it, i) => {
      const a = ang + step * (i + 1.3); const r = R * (list.length > 3 ? (i % 2 ? .8 : 1) : .92) + (h01(String(it.id)) - .5) * 10;
      const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      const info = it.agg ? { id: it.id, kind: 'agg', name: `${it.group.replace('Attributes · ', '')} · ${groups.get(it.group).length}` } : it.kind === 'record' ? { id: it.id, kind: 'record', name: it.name || 'note', mine: true } : A.nodeInfo(kb, it.id);
      const w = Math.min(5, .8 + Math.sqrt(it.weight) * .55);
      const style = it.style === 'dashed' ? 'dashed' : it.style === 'dotted' ? 'dotted' : it.style === 'identity' ? 'identity' : it.style === 'excluded' ? 'dashed' : '';
      const theme = it.group.startsWith('Attributes · ') ? themeOf(it.group) : null;
      const dim = app.mineMode && !it.mine ? 'dim' : '';
      s += `<line class="edge ${style} ${it.mine && app.layer !== 'preset' ? 'mine' : ''} ${dim}" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${theme ? THEME_COLOR[theme] : 'var(--ink-4)'}" stroke-width="${w.toFixed(2)}"/><line class="hit" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" data-edge="${esc(g)}|${esc(it.id)}"/>`;
      nodesSvg.push(nodeSvg(kb, info, x, y, a, dim, it, theme));
    });
    if (more) { const a = ang + step * (list.length + 1.3); const x = cx + R * .92 * Math.cos(a), y = cy + R * .92 * Math.sin(a);
      nodesSvg.push(`<g class="node" data-more="${esc(g)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="13" fill="var(--paper)" stroke="var(--ink-3)" stroke-dasharray="2 2"/><text y="4" text-anchor="middle" class="num" style="font:500 10px var(--f-mono)">+${more}</text></g>`); }
    ang += span;
  });
  s += labels.join('') + nodesSvg.join('');
  s += centerSvg(kb, center, cx, cy, app);
  s += `</svg><div class="tip" hidden></div>`;
  cc.innerHTML = s;
  const svg = cc.querySelector('svg'); const tip = cc.querySelector('.tip');
  svg.addEventListener('click', ev => {
    const g = ev.target.closest('.node'); const hit = ev.target.closest('.hit');
    if (g?.dataset.more) { app._open.add(focus + '|' + g.dataset.more); app.renderBody(); return; }
    if (g?.dataset.id?.startsWith('agg:')) { app._open.add(focus + '|' + g.dataset.id.slice(4)); app.renderBody(); return; }
    if (g?.dataset.id) return selectNode(app, g.dataset.id);
    if (hit) { const [grp, id] = hit.dataset.edge.split('|'); const it = items.find(x => x.group === grp && String(x.id) === id);
      if (it) app.select({ kind: 'evidence', title: `${nameText(kb, focus)} — ${it.label} — ${nameText(kb, id)}`, sub: `${it.recordIds.length} record${it.recordIds.length === 1 ? '' : 's'} behind this link${it.style === 'identity' ? ' (an identity link: records about one are not copied to the other)' : ''}.`, recordIds: it.recordIds, key: 'edge:' + id }); return; }
    if (!g) app.select(null);
  });
  svg.addEventListener('dblclick', ev => { const g = ev.target.closest('.node'); if (g?.dataset.id && !/^(rn|agg):/.test(g.dataset.id)) app.explore(g.dataset.id); });
  svg.addEventListener('mouseover', ev => { const g = ev.target.closest('.node[data-id]'); if (!g) return; const it = items.find(x => String(x.id) === g.dataset.id);
    const r = g.getBoundingClientRect(); const pr = cc.getBoundingClientRect(); tip.innerHTML = `<b>${nameOf(kb, g.dataset.id)}</b><br>${esc(it ? it.label : 'centre')}${it ? ` · ${it.weight} record${it.weight === 1 ? '' : 's'}` : ''}`; tip.hidden = false; tip.style.left = Math.min(pr.width - 300, r.right - pr.left + 6) + 'px'; tip.style.top = (r.top - pr.top) + 'px'; });
  svg.addEventListener('mouseout', ev => { if (!ev.relatedTarget?.closest?.('.node')) tip.hidden = true; });
  bindBar(host, app);
  app.markSelection();
}
function bindBar(host, app) { host.querySelector('[data-fold]')?.addEventListener('click', () => { app._open = new Set([...app._open].filter(k => !k.startsWith(app.focus + '|'))); app.renderBody(); }); host.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const id = b.dataset.go; const i = app.trail.indexOf(id); if (i >= 0) app.trail = app.trail.slice(0, i); app.focus = null; app.explore(id); }); }
export function mark(app) { const id = app.sel?.id; if (!id) return; document.querySelectorAll(`#cc .node[data-id="${CSS.escape(id)}"]`).forEach(n => n.classList.add('sel')); }

function selectNode(app, id) {
  if (id.startsWith('rn:')) return app.select({ kind: 'record', id: id.slice(3) });
  if (id.startsWith('src:')) return app.select({ kind: 'source', id });
  if (id === 'me') return app.select({ kind: 'me', id });
  app.select({ kind: 'entity', id });
}
function rank(g) { if (g.startsWith('Role · ')) return 30; if (g.startsWith('Attributes · ')) return 40; const i = ORDER.indexOf(g); return i < 0 ? 50 : i; }
function themeOf(g) { const l = g.replace('Attributes · ', ''); return Object.entries(A.THEMES).find(([, t]) => t.label === l)?.[0] || null; }
function nameText(kb, id) { const n = A.nodeInfo(kb, id); return n.common || n.short || n.name; }
function nameOf(kb, id) { const n = A.nodeInfo(kb, id); return n.sci ? (n.common ? `${esc(n.common)} <span class="dim">${sci(n.name)}</span>` : sci(n.name)) : esc(n.short || n.name); }

function shape(kind, mine, r = 7) {
  switch (kind) {
    case 'record': return `<path d="M0 ${-r}L${r} 0 0 ${r} ${-r} 0Z" fill="var(--mine)"/>`;
    case 'concept': return `<circle r="${r * .55}" fill="currentColor"/>`;
    case 'place': return `<path d="M0 ${-r}L${r * .9} ${r * .7}H${-r * .9}Z" fill="var(--paper)" stroke="var(--ink-2)"/>`;
    case 'dataset': case 'list': return `<rect x="${-r}" y="${-r * .8}" width="${2 * r}" height="${1.6 * r}" fill="var(--paper)" stroke="${mine ? 'var(--mine)' : 'var(--ink-2)'}"/><path d="M${-r} ${-r * .25}H${r}M${-r} ${r * .3}H${r}" stroke="${mine ? 'var(--mine)' : 'var(--ink-2)'}" stroke-width=".8"/>`;
    case 'source': return `<rect x="${-r * .75}" y="${-r * .75}" width="${1.5 * r}" height="${1.5 * r}" fill="var(--paper)" stroke="var(--ink-2)"/>`;
    case 'survey': return `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" fill="var(--paper)" stroke="var(--ink-2)"/><circle cx="-3" cy="-3" r="1.2" fill="var(--ink-2)"/><circle cx="3" cy="-3" r="1.2" fill="var(--ink-2)"/><circle cx="-3" cy="3" r="1.2" fill="var(--ink-2)"/><circle cx="3" cy="3" r="1.2" fill="var(--ink-2)"/>`;
    case 'planting_system': { const p = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; p.push(`${(r * 1.1 * Math.cos(a)).toFixed(1)},${(r * 1.1 * Math.sin(a)).toFixed(1)}`); } return `<polygon points="${p.join(' ')}" fill="var(--paper)" stroke="var(--ink)"/>`; }
    case 'topic': case 'role': return `<rect x="${-r}" y="${-r * .6}" width="${2 * r}" height="${1.2 * r}" fill="var(--paper)" stroke="var(--ink-2)" stroke-dasharray="${kind === 'role' ? '2 1.5' : ''}"/>`;
    case 'me': return `<path d="M0 ${-r}L${r} 0 0 ${r} ${-r} 0Z" fill="var(--mine)"/>`;
    case 'agg': return `<circle r="${r * 1.5}" fill="var(--paper)" stroke="currentColor"/><circle cx="-3.5" r="1.6" fill="currentColor"/><circle r="1.6" fill="currentColor"/><circle cx="3.5" r="1.6" fill="currentColor"/>`;
    default: return `<circle r="${r * .6}" fill="var(--paper)" stroke="var(--ink-3)"/>`;
  }
}
function shapeKey() {
  const k = [['planting_system', 'recipe'], ['dataset', 'dataset'], ['survey', 'survey'], ['source', 'source'], ['place', 'place'], ['concept', 'attribute'], ['record', 'my note']];
  return k.map(([kind, l]) => `<svg width="16" height="14" style="vertical-align:-3px;margin:0 3px 0 8px;overflow:visible"><g transform="translate(8,7)" style="color:var(--ink-3)">${shape(kind, false, 5)}</g></svg>${l}`).join('');
}
function nodeSvg(kb, n, x, y, a, dim, it, theme) {
  const right = Math.cos(a) >= 0; const lx = right ? 1 : -1;
  const isP = n.kind === 'plant' || n.kind === 'cultivar';
  let body;
  if (isP) {
    const ent = kb.state.entities.get(n.id);
    body = n.art ? `<circle class="ring" r="22"/><image href="art/${esc(n.art)}.webp" x="-18" y="-21" width="36" height="39"/>` : `<circle class="ring" r="15"/><g transform="translate(-11,-12) scale(.92)" class="glyph">${glyph(ent?.plantType || 'unknown').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`;
  } else body = `<g style="color:${theme ? THEME_COLOR[theme] : 'var(--ink-2)'}">${shape(n.kind, n.mine || it.mine)}</g>`;
  const off = isP ? (n.art ? 27 : 20) : n.kind === 'agg' ? 16 : 11;
  const label = isP ? `<text class="lab-c halo-t" x="${lx * off}" y="-1" text-anchor="${right ? 'start' : 'end'}">${esc(trim(n.common || '', 26))}</text><text class="lab-s halo-t" x="${lx * off}" y="${n.common ? 12 : 4}" text-anchor="${right ? 'start' : 'end'}">${esc(trim(n.name, 34))}</text>`
    : `<text class="halo-t ${n.mine || it.mine ? 'mine-t' : ''}" x="${lx * off}" y="4" text-anchor="${right ? 'start' : 'end'}">${esc(trim(n.short || n.name, 34))}</text>`;
  return `<g class="node ${dim} ${it.mine ? 'mine' : ''}" data-id="${esc(n.id)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">${body}${label}</g>`;
}
function centerSvg(kb, n, x, y, app) {
  const isP = n.kind === 'plant' || n.kind === 'cultivar'; const ent = kb.state.entities.get(n.id);
  const body = isP ? (n.art ? `<circle class="ring" r="48" style="stroke:var(--ink)"/><image href="art/${esc(n.art)}.webp" x="-40" y="-44" width="80" height="86"/>` : `<circle class="ring" r="30" style="stroke:var(--ink)"/><g transform="translate(-22,-24) scale(1.85)" class="glyph">${glyph(ent?.plantType || 'unknown').replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`)
    : `<circle r="30" fill="var(--paper)" stroke="var(--ink)"/><g transform="scale(2.1)" style="color:var(--ink)">${shape(n.kind, n.mine)}</g>`;
  const off = isP ? (n.art ? 64 : 46) : 46;
  return `<g class="node center" data-id="${esc(n.id)}" transform="translate(${x},${y})">${body}<text class="lab-c halo-t" y="${off}" text-anchor="middle" style="font-size:14px">${esc(n.common || n.short || n.name)}</text>${n.common ? `<text class="lab-s halo-t" y="${off + 15}" text-anchor="middle">${esc(n.name)}</text>` : ''}</g>`;
}
