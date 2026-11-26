// Graph view: an SVG projection of the effective state. Positions are layout only — they are never data.
import { esc } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const TYPE_STYLE = {
  plant: { fill: '#DCE3CF', stroke: '#6F8A4C', shape: 'circle', r: 9 },
  cultivar: { fill: '#EEF2E6', stroke: '#6F8A4C', shape: 'circle', r: 7 },
  concept: { fill: '#EBE6D9', stroke: '#8A8D7E', shape: 'square', r: 6 },
  dataset: { fill: '#DCE7EE', stroke: '#3F6E8C', shape: 'rect', r: 8 },
  list: { fill: '#E8E2F0', stroke: '#6B5B8C', shape: 'rect', r: 8 },
  planting_system: { fill: '#F2E6CC', stroke: '#A9762A', shape: 'hex', r: 10 },
  role: { fill: '#F7EEDC', stroke: '#A9762A', shape: 'diamond', r: 7 },
  topic: { fill: '#D9EBE6', stroke: '#2F7A6A', shape: 'pill', r: 9 },
  record: { fill: '#F6E3D8', stroke: '#C2552B', shape: 'note', r: 7 },
  group: { fill: '#F3EFE5', stroke: '#8A8D7E', shape: 'square', r: 8 },
};
const GROUP_ORDER = ['relation', 'system', 'list', 'ecology', 'water', 'personal', 'place', 'source', 'taxonomy', 'derived', 'edge', 'condition', 'form', 'time', 'practice', 'ontology'];
const HIDE_BY_DEFAULT = new Set(['part_of', 'narrower_than']);
const PER_GROUP = 6; const CONCEPT_COLLAPSE = 3;

export class GraphView {
  constructor(el, app) {
    this.el = el; this.app = app; this.t = { x: 0, y: 0, k: 1 };
    el.innerHTML = `<div class="vhead"><h2 id="gTitle"></h2><span class="sub" id="gSub"></span></div>
      <svg id="gsvg" role="img" aria-label="Knowledge graph"><g id="gview"></g></svg>
      <div class="legend" id="glegend"></div>
      <div class="gtools"><button class="btn small" id="gOverview" title="Back to the overview">Overview</button><button class="btn small" id="gFit">Fit</button></div>`;
    this.svg = el.querySelector('svg'); this.g = el.querySelector('#gview');
    el.querySelector('#gFit').onclick = () => this.fit();
    el.querySelector('#gOverview').onclick = () => app.setFocus(null);
    this.bindPanZoom();
    this.legend();
  }

  legend() {
    const sw = (cls, dash, col) => `<svg width="26" height="8"><line x1="0" y1="4" x2="26" y2="4" stroke="${col || '#9AA08C'}" stroke-width="${cls === 'mine' ? 2 : 1.3}" ${dash ? `stroke-dasharray="${dash}"` : ''}/></svg>`;
    const nd = t => { const s = TYPE_STYLE[t]; return `<svg width="12" height="12" viewBox="-7 -7 14 14">${shapePath(s.shape, 5.5, s.fill, s.stroke)}</svg>`; };
    this.el.querySelector('#glegend').innerHTML =
      `<span>${sw('', '')}documented</span><span>${sw('', '5 4')}derived by a rule</span><span>${sw('', '1.5 3.5', '#A9762A')}candidate (not verified)</span><span>${sw('mine', '', '#C2552B')}your knowledge</span>` +
      ['plant', 'concept', 'group', 'dataset', 'list', 'planting_system', 'role', 'topic', 'record'].map(t => `<span>${nd(t)}${{ group: 'grouped concepts', record: 'your note', planting_system: 'recipe' }[t] || t.replace('_', ' ')}</span>`).join('');
  }

  bindPanZoom() {
    let drag = null;
    this.svg.addEventListener('pointerdown', e => { if (e.target.closest('.g-node, .g-hit')) return; drag = { x: e.clientX, y: e.clientY, t: { ...this.t } }; this.svg.setPointerCapture(e.pointerId); this.svg.classList.add('panning'); });
    this.svg.addEventListener('pointermove', e => { if (!drag) return; this.t.x = drag.t.x + e.clientX - drag.x; this.t.y = drag.t.y + e.clientY - drag.y; this.applyT(); });
    const end = () => { drag = null; this.svg.classList.remove('panning'); };
    this.svg.addEventListener('pointerup', end); this.svg.addEventListener('pointercancel', end);
    this.svg.addEventListener('wheel', e => {
      e.preventDefault();
      const r = this.svg.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.min(4, Math.max(0.25, this.t.k * Math.exp(-e.deltaY * 0.0015)));
      this.t.x = mx - (mx - this.t.x) * k / this.t.k; this.t.y = my - (my - this.t.y) * k / this.t.k; this.t.k = k; this.applyT();
    }, { passive: false });
  }
  applyT() { this.g.setAttribute('transform', `translate(${this.t.x},${this.t.y}) scale(${this.t.k})`); }

  fit() {
    const b = this.bounds; if (!b) return;
    const r = this.svg.getBoundingClientRect(); const insp = document.getElementById('inspector');
    const W = (r.width || 1000) - (insp && !insp.hidden && r.width > 900 ? insp.offsetWidth + 20 : 0), H = r.height || 700;
    const pad = 70, top = 46;
    const k = Math.min(1.6, (W - 2 * pad) / Math.max(60, b.x1 - b.x0), (H - pad - top - 40) / Math.max(60, b.y1 - b.y0));
    this.t = { k, x: W / 2 - k * (b.x0 + b.x1) / 2, y: top + (H - top - 40) / 2 - k * (b.y0 + b.y1) / 2 }; this.applyT();
  }

  // ------------------------------------------------------------------
  render() {
    const A = this.app; const kb = A.kbView(); const S = kb.state;
    const focus = A.focus && S.entities.has(A.focus) ? A.focus : null;
    const model = focus ? this.focusModel(kb, focus) : this.overviewModel(kb);
    this.model = model;
    this.el.querySelector('#gTitle').textContent = focus ? S.entities.get(focus).name : 'Overview';
    this.el.querySelector('#gSub').innerHTML = model.sub;
    this.draw(model);
    if (!this._fitted || this._lastFocus !== focus) { this.fit(); this._fitted = true; this._lastFocus = focus; }
  }

  visibleEdge(e) {
    const A = this.app;
    if (A.layer === 'mine' && !e.userTouched) return false;
    return true;
  }

  focusModel(kb, focus) {
    const A = this.app; const S = kb.state; const fe = S.entities.get(focus);
    const edges = (S.adj.get(focus) || []).filter(e => this.visibleEdge(e) && (fe.type === 'concept' || !HIDE_BY_DEFAULT.has(e.predicate)));
    const byNeighbor = new Map();
    for (const e of edges) {
      const o = e.from === focus ? e.to : e.from;
      if (!byNeighbor.has(o)) byNeighbor.set(o, []);
      byNeighbor.get(o).push(e);
    }
    const groups = new Map();
    for (const [o, es] of byNeighbor) {
      es.sort((a, b) => (b.userTouched - a.userTouched) || (a.formation === 'documented' ? -1 : 1));
      const pred = es[0].predicate;
      const key = (es[0].from === focus ? '' : '←') + pred;
      if (!groups.has(key)) groups.set(key, { key, pred, inbound: es[0].from !== focus, items: [] });
      groups.get(key).items.push({ id: o, edges: es, deg: (S.adj.get(o) || []).length, user: es.some(x => x.userTouched) || S.entities.get(o)?.origin === 'user' });
    }
    const gpri = g => { const grp = kb.predicates[g.pred]?.group || 'edge'; const i = GROUP_ORDER.indexOf(grp); return i < 0 ? 99 : i; };
    const glist = [...groups.values()].sort((a, b) => gpri(a) - gpri(b) || b.items.length - a.items.length || a.key.localeCompare(b.key));
    const nodes = [{ id: focus, focus: true, x: 0, y: 0 }]; const links = []; const sectors = [];
    let slots = 0;
    for (const g of glist) {
      g.items.sort((a, b) => (b.user - a.user) || ((S.entities.get(a.id)?.type === 'concept') - (S.entities.get(b.id)?.type === 'concept')) || b.deg - a.deg || a.id.localeCompare(b.id));
      const open = A.expanded.has(focus + '|' + g.key);
      const conceptOnly = g.items.every(it => S.entities.get(it.id)?.type === 'concept');
      if (conceptOnly && !open && g.items.length > CONCEPT_COLLAPSE) {
        g.shown = g.items.filter(it => it.user);                       // your changes always stay visible
        g.collapsed = g.items.length - g.shown.length;
      } else g.shown = open ? g.items.slice(0, 40) : g.items.slice(0, PER_GROUP);
      g.more = g.collapsed ? 0 : g.items.length - g.shown.length;
      slots += g.shown.length + (g.more || g.collapsed ? 1 : 0) + 0.6;
    }
    const n = Math.max(slots, 6); const R = Math.max(200, Math.min(420, n * 14)); let s = 0;
    for (const g of glist) {
      const a0 = (s / n) * Math.PI * 2 - Math.PI / 2;
      g.shown.forEach((it, i) => {
        const a = ((s + i) / n) * Math.PI * 2 - Math.PI / 2; const rr = R * (g.shown.length > 3 && i % 2 ? 0.8 : 1);
        nodes.push({ id: it.id, x: Math.cos(a) * rr, y: Math.sin(a) * rr, a, user: it.user });
        for (const e of it.edges) links.push(e);
      });
      s += g.shown.length;
      if (g.collapsed) { const a = (s / n) * Math.PI * 2 - Math.PI / 2; const lbl = kb.predicates[g.pred]?.label || g.pred.replace(/_/g, ' ');
        nodes.push({ id: 'grp:' + g.key, groupNode: true, group: g.key, label: `${lbl} · ${g.collapsed}`, sample: g.items.slice(0, 3).map(it => S.entities.get(it.id)?.name).join(', '), x: Math.cos(a) * R, y: Math.sin(a) * R, a });
        for (const it of g.items) for (const e of it.edges) links.push({ ...e, _to: 'grp:' + g.key, _from: focus });
        s += 1; }
      if (g.more) { const a = (s / n) * Math.PI * 2 - Math.PI / 2; nodes.push({ id: 'more:' + g.key, more: g.more, group: g.key, x: Math.cos(a) * R * 0.92, y: Math.sin(a) * R * 0.92, a }); s += 1; }
      const a1 = (s / n) * Math.PI * 2 - Math.PI / 2;
      if (!g.collapsed && g.items.length > 1) sectors.push({ label: (g.inbound ? '← ' : '') + (kb.predicates[g.pred]?.label || g.pred.replace(/_/g, ' ')), n: g.items.length, a: (a0 + a1) / 2 - Math.PI / n * 0.3 });
      s += 0.6;
    }
    const total = byNeighbor.size; const hidden = (S.adj.get(focus) || []).length - edges.length;
    const recs = kb.recordsOf(focus).length;
    return { nodes, links, sectors, R, sub: `${total} related ${total === 1 ? 'entity' : 'entities'} through ${glist.length} kinds of relation · ${recs} active records${hidden ? ` · ${hidden} ontology links hidden` : ''}. Click a node or line for its evidence; double-click to move the focus.` };
  }

  overviewModel(kb) {
    const S = kb.state; const A = this.app;
    const core = [...S.entities.values()].filter(e => e.seedSet === 'planting-db-10' || (e.origin === 'user' && e.type !== 'concept') || ['topic', 'dataset'].includes(e.type) || e.type === 'planting_system');
    const ids = new Set(core.map(e => e.id));
    const links = [];
    for (const e of S.edges.values()) if (ids.has(e.from) && ids.has(e.to) && this.visibleEdge(e)) links.push(e);
    // lists the user imported connect plants: include list nodes reached from core plants
    for (const e of S.edges.values()) if (e.predicate === 'listed_in' && ids.has(e.from) && !ids.has(e.to) && this.visibleEdge(e)) { ids.add(e.to); core.push(S.entities.get(e.to)); links.push(e); }
    // place nodes for the water topics
    for (const e of S.edges.values()) if (S.entities.get(e.from)?.type === 'topic' && !ids.has(e.to)) { ids.add(e.to); core.push(S.entities.get(e.to)); links.push(e); }
    if (A.layer === 'mine') { const keep = new Set(links.flatMap(l => [l.from, l.to])); for (const e of core) if (e.origin === 'user') keep.add(e.id); for (const e of [...core]) if (!keep.has(e.id)) ids.delete(e.id); }
    const nodes = core.filter(e => ids.has(e.id)).map((e, i, arr) => ({ id: e.id, x: Math.cos(i / arr.length * 6.283) * 260, y: Math.sin(i / arr.length * 6.283) * 200, user: e.origin === 'user' }));
    force(nodes, links.filter(l => ids.has(l.from) && ids.has(l.to)));
    const plants = nodes.filter(n => S.entities.get(n.id).type === 'plant').length;
    return { nodes, links: links.filter(l => ids.has(l.from) && ids.has(l.to)), sectors: [], sub: `Starting points: ${plants} plants (the ten planting-db plants${plants > 10 ? ' + yours' : ''}), recipes, datasets and topics, with the relations recorded between them. Search or double-click any node to explore its neighbourhood.` };
  }

  draw(m) {
    const A = this.app; const S = A.kbView().state;
    const pos = new Map(m.nodes.map(n => [n.id, n]));
    const g = this.g; g.textContent = '';
    const xs = m.nodes.map(n => n.x), ys = m.nodes.map(n => n.y);
    this.bounds = { x0: Math.min(...xs) - 120, x1: Math.max(...xs) + 120, y0: Math.min(...ys) - 30, y1: Math.max(...ys) + 30 };
    const el = (tag, attrs, parent = g) => { const x = document.createElementNS(NS, tag); for (const k in attrs) x.setAttribute(k, attrs[k]); parent.appendChild(x); return x; };
    for (const sct of m.sectors) {
      const r = m.R * 0.5; const t = el('text', { x: Math.cos(sct.a) * r, y: Math.sin(sct.a) * r, class: 'g-sector', 'text-anchor': 'middle' });
      t.textContent = `${sct.label} · ${sct.n}`;
    }
    const sel = A.sel || {};
    const drawn = new Set();
    for (const e of m.links) {
      let a = pos.get(e._to ? e._from : e.from), b = pos.get(e._to ? e._to : e.to); if (!a || !b) continue;
      if (e._to) { if (drawn.has(e._to)) continue; drawn.add(e._to); }
      const mx = (a.x + b.x) / 2 * 0.92, my = (a.y + b.y) / 2 * 0.92;
      const d = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
      const cls = ['g-edge', e.formation === 'derived' ? 'derived' : e.formation === 'candidate' ? 'candidate' : '', e.userTouched ? 'mine' : '',
        sel.kind === 'edge' && sel.id === e.id ? 'sel' : '', A.fresh.edges.has(e.id) ? 'fresh' : ''].join(' ');
      el('path', { d, class: cls });
      const hit = el('path', { d, class: 'g-hit' });
      hit.addEventListener('click', ev => { ev.stopPropagation(); if (e._to) { A.expanded.add(A.focus + '|' + e._to.slice(4)); this.render(); } else A.select({ kind: 'edge', id: e.id }); });
      const tt = document.createElementNS(NS, 'title'); tt.textContent = `${S.entities.get(e.from)?.name} — ${A.kb.predicates[e.predicate]?.label || e.predicate} → ${S.entities.get(e.to)?.name} (${e.recordIds.length + e.relationIds.length} supporting)`; hit.appendChild(tt);
    }
    for (const n of m.nodes) {
      const grp = el('g', { class: 'g-node', transform: `translate(${n.x},${n.y})`, tabindex: 0, role: 'button' });
      if (n.more) {
        grp.classList.add('g-more'); el('circle', { r: 11 }, grp);
        const t = el('text', { 'text-anchor': 'middle', dy: 4, class: 'small' }, grp); t.textContent = '+' + n.more;
        grp.setAttribute('aria-label', `show ${n.more} more`);
        grp.addEventListener('click', () => { A.expanded.add(A.focus + '|' + n.group); this.render(); });
        continue;
      }
      if (n.groupNode) {
        grp.innerHTML = shapePath('group', 9, '#F3EFE5', '#8A8D7E');
        const right = Math.cos(n.a) >= -0.01;
        const t = el('text', { x: right ? 14 : -14, y: 1, 'text-anchor': right ? 'start' : 'end' }, grp); t.textContent = n.label;
        const t2 = el('text', { x: right ? 14 : -14, y: 14, 'text-anchor': right ? 'start' : 'end', class: 'small' }, grp); t2.textContent = (n.sample.length > 44 ? n.sample.slice(0, 43) + '…' : n.sample) + ' — click to open';
        grp.setAttribute('aria-label', `open ${n.label}`);
        grp.addEventListener('click', ev => { ev.stopPropagation(); A.expanded.add(A.focus + '|' + n.group); this.render(); });
        grp.addEventListener('keydown', ev => { if (ev.key === 'Enter') grp.dispatchEvent(new Event('click')); });
        continue;
      }
      const ent = S.entities.get(n.id) || S.recNodes?.get(n.id); if (!ent) continue;
      const st = TYPE_STYLE[ent.type] || TYPE_STYLE.concept;
      const r = n.focus ? st.r * 1.7 : st.r;
      grp.innerHTML = shapePath(st.shape, r, st.fill, st.stroke);
      grp.classList.toggle('focus', !!n.focus);
      grp.classList.toggle('mine', ent.origin === 'user');
      grp.classList.toggle('sel', (sel.kind === 'entity' && sel.id === n.id) || (sel.kind === 'record' && ent.recordId === sel.id));
      grp.classList.toggle('fresh', A.fresh.nodes.has(n.id));
      const right = n.focus ? true : Math.cos(n.a ?? 0) >= -0.01 || n.a == null;
      const label = el('text', { x: n.focus ? 0 : right ? r + 5 : -(r + 5), y: n.focus ? r + 17 : 4, 'text-anchor': n.focus ? 'middle' : right ? 'start' : 'end' }, grp);
      label.textContent = shortName(ent);
      if (ent.type === 'plant' || ent.type === 'cultivar') label.setAttribute('font-style', 'italic');
      if (n.focus && ent.commonName) { const t2 = el('text', { y: r + 31, 'text-anchor': 'middle', class: 'small' }, grp); t2.textContent = ent.commonName; }
      if (ent.status === 'provisional' || ent.status === 'candidate') { const t3 = el('text', { x: right ? r + 5 : -(r + 5), y: 16, 'text-anchor': right ? 'start' : 'end', class: 'small' }, grp); t3.textContent = ent.status; }
      grp.setAttribute('aria-label', `${ent.name} (${ent.type})`);
      if (ent.type === 'record') { grp.addEventListener('click', ev => { ev.stopPropagation(); A.select({ kind: 'record', id: ent.recordId }); }); continue; }
      grp.addEventListener('click', ev => { ev.stopPropagation(); A.select({ kind: 'entity', id: n.id }); });
      grp.addEventListener('dblclick', ev => { ev.stopPropagation(); A.setFocus(n.id); });
      grp.addEventListener('keydown', ev => { if (ev.key === 'Enter') A.setFocus(n.id); if (ev.key === ' ') { ev.preventDefault(); A.select({ kind: 'entity', id: n.id }); } });
    }
  }
}

function shortName(e) {
  const n = e.name || e.id;
  return n.length > 46 ? n.slice(0, 44) + '…' : n;
}

export function shapePath(shape, r, fill, stroke) {
  const f = `fill="${fill}" stroke="${stroke}"`;
  switch (shape) {
    case 'note': return `<path d="M${-r},${-r} h${r * 1.4} l${r * 0.6},${r * 0.6} v${r * 1.4} h${-r * 2}Z" ${f}/>`;
    case 'group': return `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="3" ${f} stroke-dasharray="2 2"/><rect x="${-r + 3}" y="${-r + 3}" width="${2 * r - 6}" height="${2 * r - 6}" rx="1.5" ${f}/>`;
    case 'square': return `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="2" ${f}/>`;
    case 'rect': return `<rect x="${-r * 1.3}" y="${-r * 0.85}" width="${2.6 * r}" height="${1.7 * r}" rx="2" ${f}/>`;
    case 'pill': return `<rect x="${-r * 1.4}" y="${-r * 0.8}" width="${2.8 * r}" height="${1.6 * r}" rx="${r * 0.8}" ${f}/>`;
    case 'diamond': return `<path d="M0,${-r * 1.2} L${r * 1.2},0 L0,${r * 1.2} L${-r * 1.2},0Z" ${f}/>`;
    case 'hex': { const p = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; p.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`); } return `<path d="M${p.join('L')}Z" ${f}/>`; }
    default: return `<circle r="${r}" ${f}/>`;
  }
}

/** Small deterministic force layout for the overview (layout only). */
function force(nodes, links) {
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const L = links.map(l => [idx.get(l.from), idx.get(l.to)]).filter(([a, b]) => a != null && b != null);
  for (let it = 0; it < 320; it++) {
    const alpha = 1 - it / 320;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]; let dx = b.x - a.x, dy = b.y - a.y; let d2 = dx * dx + dy * dy || 1;
      const f = 26000 / d2 * alpha; const d = Math.sqrt(d2); dx /= d; dy /= d;
      a.x -= dx * f; a.y -= dy * f; b.x += dx * f; b.y += dy * f;
    }
    for (const [i, j] of L) {
      const a = nodes[i], b = nodes[j]; const dx = b.x - a.x, dy = b.y - a.y; const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - 170) * 0.02 * alpha; a.x += dx / d * f; a.y += dy / d * f; b.x -= dx / d * f; b.y -= dy / d * f;
    }
    for (const n of nodes) { n.x *= 0.995; n.y *= 0.995; }
  }
  for (const n of nodes) n.a = Math.atan2(n.y, n.x);
}

export { esc };
