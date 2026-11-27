// Planting recipes: a recipe's real members, drawn by the roles of its plan legend (emergent, group, matrix, bulbs …).
// Strata are the legend's drawing roles in their documented order — not heights, densities or ecological functions.
import * as A from '../analysis.js';
import { esc, sci, glyph, plantVisual, fmtN, mark } from '../ui.js';
import { bindCommon } from './common.js';
import { compareTable } from './compare.js';
import { seasonsView } from './seasons.js';

const ROLE_NOTE = { matrix: 'a continuous ground layer in the plan', meadow: 'sown or planted meadow mix', bulb: 'below the ground line: bulbs' };
const FIELD = new Set(['matrix', 'meadow']);

export function head(app) {
  const kb = app.kbv(); const c = A.recipeComposition(kb, app.sub);
  if (!c) return { title: 'Planting recipes', lede: '' };
  const t = c.tally;
  return { title: esc(c.system.name), lede: `Oudolf Garden Detroit · ${esc(c.system.version || '')} · roles as drawn in the plan legend (how a plant is shown in this recipe — not its ecological role).`,
    scope: `<b>${t.total}</b> members · ${t.species} species · ${t.cultivars} cultivars${t.placeholders ? ` · ${t.placeholders} placeholders` : ''}<br>${c.roles.reduce((a, R) => a + R.legends.length, 0)} legend entries` };
}
export function contains(app, sel) { if (sel?.kind !== 'entity') return false; const c = A.recipeComposition(app.kbv(), app.sub); return !!c?.members.includes(sel.id); }

export function render(host, app) {
  const kb = app.kbv(); const c = A.recipeComposition(kb, app.sub);
  if (!c) { host.innerHTML = '<div class="empty">Choose a recipe on the left.</div>'; return; }
  if (!c.members.length) { host.innerHTML = `<div class="empty"><b>${esc(c.system.name)}</b> has no legend entries in the spatial model's recipe list, so it has no members here. Nothing is filled in.</div>`; return; }
  const roleOf = id => c.roles.filter(R => R.members.some(m => m.id === id)).map(R => R.role).join(', ');
  if (app.view === 'compare') host.innerHTML = `<div class="pad" style="padding-top:4px">${compareTable(app, c.members, { roleOf })}<p class="section-cap">Members of this recipe only. For a cultivar, values known only for its species are dashed and marked “via species”.</p></div>`;
  else if (app.view === 'seasons') host.innerHTML = seasonsView(app, c.members, { title: `Flowering of the ${c.members.length} members`, note: 'Most members are cultivars without their own flowering records; where the species has records they are shown dashed, as species knowledge.' });
  else host.innerHTML = composition(app, kb, c);
  bindCommon(host, app);
}

function composition(app, kb, c) {
  const members = c.members.map(id => A.plantFacts(kb, id));
  const known = k => members.filter(f => (f.coverage.direct[k] || 0) > 0).length;
  const via = k => members.filter(f => !(f.coverage.direct[k]) && (f.coverage.via[k] || 0) > 0).length;
  let firstBulb = true;
  let h = `<div class="pad"><div class="comp">`;
  for (const R of c.roles) {
    const isBulb = R.role.startsWith('bulb'); const gl = isBulb && firstBulb; if (isBulb) firstBulb = false;
    const types = new Map(); for (const m of R.members) { const t = m.plantType || 'type not listed'; types.set(t, (types.get(t) || 0) + 1); }
    const mix = [...types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${n} ${t}${n > 1 && t !== 'type not listed' ? 's' : ''}`).join(', ');
    h += `<div class="stratum ${FIELD.has(R.role) ? 'field' : ''} ${gl ? 'ground-line' : ''}"><div class="rl"><b>${esc(R.role.replace('bulb-', 'bulbs · '))}</b><span>${R.legends.length} legend entr${R.legends.length === 1 ? 'y' : 'ies'} · ${R.members.length} taxa<br>${esc(mix)}${ROLE_NOTE[R.role] ? '<br>' + ROLE_NOTE[R.role] : gl ? '<br>below the ground line' : ''}</span></div><div class="mem">`;
    for (const m of R.members) {
      const e = kb.state.entities.get(m.id); const f = A.plantFacts(kb, m.id); const cov = f.coverage;
      const profile = cov.level === 'full' ? 'on' : m.species && A.plantFacts(kb, m.species)?.coverage.level === 'full' ? 'via' : '';
      const flower = m.flowering.rows.length ? (m.flowering.via ? 'via' : 'on') : '';
      const designers = cov.direct.designers ? 'on' : cov.via.designers ? 'via' : '';
      const lead = m.robertson ? 'lead' : '';
      const mine = m.mine ? 'mine' : '';
      const dim = app.mineMode && !m.mine ? 'dim' : '';
      h += `<button class="m ${e.status === 'placeholder' ? 'placeholder' : ''} ${dim}" data-ent="${esc(m.id)}" data-key="${esc(m.id)}" title="${esc(e.name)} · legend ${esc(m.legend)}">
        ${plantVisual(e, 34)}<span class="nm">${short(e)}</span>
        <span class="kn" aria-label="knowledge"><i class="${profile}" title="profile${profile === 'via' ? ' (species)' : ''}"></i><i class="${flower}" title="flowering${flower === 'via' ? ' (species)' : ''}"></i><i class="${designers}" title="designer survey${designers === 'via' ? ' (species)' : ''}"></i><i class="${lead}" title="Robertson 1929 lead${m.robertson === 'species' ? ' (species)' : ''}"></i><i class="${mine}" title="my knowledge"></i></span></button>`;
    }
    h += `</div></div>`;
  }
  h += `</div><div class="covkey" style="padding:10px 0 0">Under each plant: <i style="border:1px solid var(--botanic);background:var(--botanic)"></i>profile · flowering · designer survey · Robertson lead · mine <span style="margin-left:12px"><i style="background:repeating-linear-gradient(135deg,var(--botanic) 0 1px,transparent 1px 2.5px);border:1px solid var(--botanic)"></i>known for the species only</span><span><i style="border:1px dotted var(--ink-2)"></i>name match only</span> · Plant symbols show the type listed in the plan's species list; heights and spreads are not drawn because they are not recorded.</div>`;
  // what this recipe's members are known for — the coverage, counted honestly
  const rows = [['Full profile (Plant Library)', members.filter(f => f.coverage.level === 'full').length, members.filter(f => f.coverage.level !== 'full' && f.coverage.species && A.plantFacts(kb, f.coverage.species)?.coverage.level === 'full').length],
    ['Flowering months', members.filter(f => A.flowering(kb, f.id).length).length, members.filter(f => !A.flowering(kb, f.id).length && A.floweringOf(kb, f.id).via).length],
    ['Designer survey', known('designers'), via('designers')], ['Robertson 1929 (name match)', members.filter(f => A.activeOf(kb, f.id).some(r => r.datasetId === 'ds:robertson-1929')).length, members.filter(f => !A.activeOf(kb, f.id).some(r => r.datasetId === 'ds:robertson-1929') && f.coverage.species && A.activeOf(kb, f.coverage.species).some(r => r.datasetId === 'ds:robertson-1929')).length],
    ['Ecological role', 0, 0], ['My knowledge', members.filter(f => f.mine).length, 0]];
  const N = members.length; const W = 300;
  h += `<div class="cols2" style="margin-top:26px"><div class="chart"><h3>What the ${N} members are known for</h3><p class="cap">Count of members with at least one record of each kind. Hatched: known only for the species of a cultivar. Ecological role is unknown for every member: the plan records drawing roles only.</p>
    <svg width="${W + 220}" height="${rows.length * 24 + 24}"><g class="grid">${[0, .25, .5, .75, 1].map(t => `<line x1="${200 + W * t}" x2="${200 + W * t}" y1="0" y2="${rows.length * 24}"/><text class="ax" x="${200 + W * t}" y="${rows.length * 24 + 14}" text-anchor="middle">${Math.round(N * t)}</text>`).join('')}</g>
    ${rows.map(([l, d, v], i) => `<text x="0" y="${i * 24 + 15}">${esc(l)}</text><rect x="200" y="${i * 24 + 6}" width="${W * d / N}" height="12" fill="${l === 'My knowledge' ? 'var(--mine)' : 'var(--botanic)'}"/><rect x="${200 + W * d / N}" y="${i * 24 + 6}" width="${W * v / N}" height="12" fill="url(#hatch)"/><text class="ax" x="${200 + W * (d + v) / N + 6}" y="${i * 24 + 16}">${d}${v ? ' + ' + v : ''}</text>`).join('')}
    <defs><pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" stroke="var(--botanic)" stroke-width="1.4"/></pattern></defs></svg></div>`;
  // Robertson leads among the members
  const rob = [];
  for (const id of c.members) { const own = A.activeOf(kb, id).find(r => r.datasetId === 'ds:robertson-1929'); const sp = A.speciesOf(kb, id); const vr = !own && sp ? A.activeOf(kb, sp).find(r => r.datasetId === 'ds:robertson-1929') : null; const r = own || vr; if (r) rob.push({ id, name: kb.label(id), taxa: r.value.data.listed_visitor_taxa, via: !own, recordId: r.id }); }
  rob.sort((a, b) => b.taxa - a.taxa);
  const mx = Math.max(1, ...rob.map(x => x.taxa));
  h += `<div class="chart"><h3>Flower visitors listed by Robertson (1929)</h3><p class="cap">Insect taxa Robertson listed on each plant near Carlinville, Illinois (c. 1884–1916). Presence lists, not visit counts. Names are matched by spelling only and are not checked taxonomically: research leads, not evidence about these plantings.</p>
    ${rob.length ? `<svg width="${W + 220}" height="${rob.length * 20 + 22}">${rob.map((x, i) => `<g class="row" data-rec="${esc(x.recordId)}"><rect class="bg" x="0" y="${i * 20}" width="${W + 220}" height="20"/><text x="0" y="${i * 20 + 14}">${esc(x.name.length > 30 ? x.name.slice(0, 29) + '…' : x.name)}</text><rect class="bar lead" x="200" y="${i * 20 + 4}" width="${W * x.taxa / mx}" height="11"/><text class="ax" x="${200 + W * x.taxa / mx + 6}" y="${i * 20 + 14}">${x.taxa}${x.via ? ' · species' : ''}</text></g>`).join('')}</svg>` : '<p class="dim">No member matches a Robertson plant name.</p>'}</div></div></div>`;
  return h;
}
function short(e) {
  const n = e.name; const m = n.match(/^([A-Z])[a-z]+ ([a-z-]+)(.*)$/);
  return m ? `<i class="sci">${m[1]}. ${esc(m[2])}</i>${esc(m[3]).replace(/&#39;([^&]+)&#39;/, '<br>‘$1’')}` : sci(n);
}
