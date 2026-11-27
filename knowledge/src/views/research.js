// Research: original datasets and literature kept with their method, place and time.
//   Flower visitors — Robertson 1929 presence lists (name-match leads, rows as in the source)
//   Curated databases — which professional database documents which plant, and where it is from
//   Design literature — functional layers, height bands and spatial functions with their citations
import * as A from '../analysis.js';
import { esc, sci, plantVisual, trim, fmtN } from '../ui.js';
import { bindCommon } from './common.js';

export function head(app) {
  const kb = app.kbv();
  if (app.view === 'databases') return { title: 'Curated databases', lede: 'Professional plant databases behind the Plant Library — each documents plants for its own region (UK, St. Louis, North America, Pacific Northwest, BC). Cells count records.', scope: `<b>${A.sourceMatrix(kb, libIds(kb)).length}</b> sources · 10 plants` };
  if (app.view === 'literature') return { title: 'Design literature', lede: 'Functional layers, height bands and spatial functions as the planting-design literature states them (Robinson 2016; Rainer & West 2015; Oudolf & Kingsbury 2013). Plant placements are derived from height records by rule, and marked so.', scope: `<b>${A.literature(kb).length}</b> cited relations` };
  const rob = A.robertson(kb);
  return { title: 'Flower visitors · Robertson 1929', lede: 'Insect taxa Charles Robertson listed as flower visitors near Carlinville, Illinois (c. 1884–1916), digitised by S. E. Miller (2015). Presence lists: no visit counts, no dates per row. Plant names matched to ours by spelling only — research leads until checked taxonomically.',
    scope: `<b>${rob.length}</b> plants · ${fmtN(kb.getDataset('ds:robertson-1929')?.rows.length)} rows<br>of ${fmtN(kb.getDataset('ds:robertson-1929')?.rowsInSource)} in the source` };
}
const libIds = kb => [...kb.state.entities.values()].filter(e => e.seedSet === 'planting-db-10').map(e => e.id);
export function contains(app, sel) { return sel?.kind === 'entity' && (app.view === 'visitors' ? A.robertson(app.kbv()).some(r => r.id === sel.id) : libIds(app.kbv()).includes(sel.id)); }

export function render(host, app) {
  const kb = app.kbv();
  host.innerHTML = app.view === 'databases' ? databases(app, kb) : app.view === 'literature' ? literature(app, kb) : visitors(app, kb);
  bindCommon(host, app);
}

function visitors(app, kb) {
  const rob = A.robertson(kb); const mx = Math.max(...rob.map(r => r.taxa)); const W = 360;
  const sel = app.sel?.kind === 'entity' ? rob.find(r => r.id === app.sel.id) : null;
  const ds = kb.getDataset('ds:robertson-1929');
  let h = `<div class="pad"><div class="cols2" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)"><div class="chart"><h3>Visitor taxa listed per plant</h3><p class="cap">Bars are dashed because every match is by name only. ● in the Plant Library · ▲ in a Detroit recipe (species or one of its cultivars).</p>
    <svg width="${W + 250}" height="${rob.length * 18 + 30}"><g class="grid">${[0, .25, .5, .75, 1].map(t => `<line x1="${210 + W * t}" x2="${210 + W * t}" y1="0" y2="${rob.length * 18}"/><text class="ax" x="${210 + W * t}" y="${rob.length * 18 + 14}" text-anchor="middle">${Math.round(mx * t)}</text>`).join('')}</g>
    ${rob.map((r, i) => `<g class="row ${sel?.id === r.id ? 'sel' : ''}" data-ent="${esc(r.id)}" data-key="${esc(r.id)}"><rect class="bg" x="0" y="${i * 18}" width="${W + 250}" height="18"/><text x="0" y="${i * 18 + 13}" font-style="italic">${esc(trim(r.name, 30))}</text>
      <text x="190" y="${i * 18 + 13}" fill="var(--ink-2)" font-size="10">${r.library ? '●' : ''}${r.recipes.length ? '▲' : ''}</text><rect class="bar lead" x="210" y="${i * 18 + 4}" width="${W * r.taxa / mx}" height="10"/><text class="ax" x="${210 + W * r.taxa / mx + 5}" y="${i * 18 + 13}">${r.taxa}</text></g>`).join('')}</svg></div>`;
  // original rows for the selected plant
  const rows = sel ? ds.rows.filter(row => row[ds.columns.indexOf('sourceTaxonName')] === sel.name) : [];
  const cols = ['targetTaxonName', 'interactionTypeName', 'referenceCitation'].filter(c => ds.columns.includes(c));
  h += `<div class="chart"><h3>${sel ? `Rows for <i>${esc(sel.name)}</i>` : 'Original rows'}</h3><p class="cap">${sel ? `${rows.length} rows exactly as in the digitised table (${esc(ds.columns.length + ' columns; three shown')}).` : 'Select a plant to read its rows as they are in the source table.'} The digitised table has no licence file: kept for local research, not for publication.</p>
    ${sel ? `<div style="max-height:560px;overflow:auto"><table class="tbl"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 300).map(r => `<tr>${cols.map(c => `<td>${esc(trim(r[ds.columns.indexOf(c)], 80))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}</div></div></div>`;
  return h;
}

function databases(app, kb) {
  const ids = libIds(kb); const M = A.sourceMatrix(kb, ids); const max = Math.max(...M.flatMap(m => [...m.counts.values()]));
  const cw = 66;
  let h = `<div class="pad"><div class="chart"><h3>Records per source and plant</h3><p class="cap">Square area = number of records a source holds about a plant. Empty = the source says nothing about it here — a gap, not a negative. Survey answers and your own knowledge are counted elsewhere.</p>
    <table class="cmp" style="width:auto"><thead><tr><th>Source<small>where it describes plants</small></th>${ids.map(id => { const e = kb.state.entities.get(id); return `<th style="width:${cw}px;text-align:center;white-space:normal;vertical-align:bottom" data-ent="${esc(id)}"><div style="display:flex;justify-content:center">${plantVisual(e, 34)}</div><small style="font-size:10px;line-height:1.15;color:var(--ink)">${esc(e.commonName)}</small></th>`; }).join('')}<th>Total</th></tr></thead><tbody>`;
  for (const m of M) {
    const s = m.source; const geo = s.geo_specificity || '';
    h += `<tr><td style="min-width:220px"><b style="font-weight:600">${esc(trim(s.name, 48))}</b><br><span class="dim">${esc(s.type || '')}${geo ? ' · ' + esc(geo.replace(/_/g, ' ')) : ''}</span></td>
      ${ids.map(id => { const n = m.counts.get(id) || 0; const r = n ? 3 + 11 * Math.sqrt(n / max) : 0; return `<td class="c" style="text-align:center" ${n ? `data-cell="${esc(id)}|src:${esc(s.id)}"` : ''}>${n ? `<svg width="30" height="30" style="display:block;margin:auto"><rect x="${15 - r}" y="${15 - r}" width="${2 * r}" height="${2 * r}" fill="var(--botanic)"/></svg><span class="num dim">${n}</span>` : '<span class="gap">·</span>'}</td>`; }).join('')}
      <td class="num">${m.total}</td></tr>`;
  }
  return h + `</tbody></table></div></div>`;
}

function literature(app, kb) {
  const L = A.literature(kb); const S = kb.state;
  const layers = ['layer:canopy', 'layer:understorey', 'layer:shrub', 'layer:ground'];
  const rel = (p, from) => L.filter(r => r.predicate === p && r.from === from);
  const occ = new Map(); for (const r of S.relations.values()) if (r.predicate === 'occupies_layer' && r._eff.active) { if (!occ.has(r.to)) occ.set(r.to, []); occ.get(r.to).push(r); }
  const cite = b => b ? esc(trim(b.replace(/^brief [\d-]+; /, ''), 90)) : '';
  let h = `<div class="pad"><h2 class="section-h">Functional layers</h2><p class="section-cap">How the literature describes the vertical structure of a planting, and which Plant Library plants fall in each layer. Plant placements are <span class="mk mk-der">derived</span> from mature-height records by a rule (planting-db KG), not stated by a source.</p><div class="comp">`;
  for (const l of layers) {
    const forms = rel('typically_formed_by', l); const bands = rel('corresponds_to', l); const ps = (occ.get(l) || []).map(r => r.from);
    h += `<div class="stratum" style="grid-template-columns:200px 260px minmax(0,1fr)"><div class="rl"><b>${esc(kb.label(l))}</b><span>${bands.map(b => esc(b.toName)).join(' · ')}</span></div>
      <div style="padding:12px 16px 10px 0;font-size:12px"><span class="dim">typically formed by</span><br>${forms.map(f => esc(f.toName)).join(', ') || '—'}<br><span class="dim" style="font-size:10.5px">${cite(forms[0]?.basis || bands[0]?.basis)}</span></div>
      <div class="mem">${ps.map(id => { const e = S.entities.get(id); return `<button class="m" data-ent="${esc(id)}" data-key="${esc(id)}">${plantVisual(e, 38)}<span class="nm">${esc(e.commonName || e.name)}</span></button>`; }).join('') || '<span class="dim" style="padding:12px">no plant placed</span>'}</div></div>`;
  }
  h += `</div><h2 class="section-h">Spatial functions</h2><p class="section-cap">What a design function asks of plants, as cited. Landscape-use labels from the plant databases (e.g. KPU “Screening”) map onto these terms.</p><table class="tbl"><thead><tr><th>Function</th><th>Requires</th><th>Database labels mapped to it</th><th>Basis</th></tr></thead><tbody>`;
  const fns = [...new Set(L.filter(r => r.predicate === 'requires_trait' || r.predicate === 'maps_to').map(r => r.predicate === 'maps_to' ? r.to : r.from))];
  for (const f of fns) { const req = L.filter(r => r.predicate === 'requires_trait' && r.from === f); const mp = L.filter(r => r.predicate === 'maps_to' && r.to === f);
    h += `<tr><td><b style="font-weight:600">${esc(kb.label(f))}</b></td><td>${req.map(r => esc(r.toName)).join(' · ') || '<span class="dim">—</span>'}</td><td>${mp.map(r => esc(r.fromName)).join(' · ') || '<span class="dim">—</span>'}</td><td class="dim" style="font-size:11px">${[...new Set(req.map(r => cite(r.basis)))].join('; ')}</td></tr>`; }
  return h + `</tbody></table></div>`;
}
