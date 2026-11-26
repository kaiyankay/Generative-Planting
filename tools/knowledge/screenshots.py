#!/usr/bin/env python3
"""Screenshots of the real Knowledge page along the Phase 02A demo path (no mock-ups, no staged data).

  python3 -I tools/knowledge/screenshots.py [--out docs/screenshots/knowledge]

Serves the repository on a free port, opens knowledge/ in headless Chrome with a throw-away test database, and performs the
demo through the page's own code paths (the same planners and commit() the dialogs and buttons call). Each step is captured
after the views have re-rendered from the effective state. With --private, the P57 course lists from private-inputs/ are
imported too and those shots go to private-inputs/screenshots/ (never to docs/).
"""
import argparse, functools, json, os, sys, tempfile, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from cdp import Chrome  # noqa: E402


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", default=os.path.join(ROOT, "docs", "screenshots", "knowledge")); ap.add_argument("--private", action="store_true")
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    tmp = tempfile.mkdtemp(); os.symlink(ROOT, os.path.join(tmp, "Generative-Planting"))
    h = functools.partial(SimpleHTTPRequestHandler, directory=tmp); h.log_message = None
    class Q(SimpleHTTPRequestHandler):
        def log_message(self, *x): pass
    h = functools.partial(Q, directory=tmp)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}/Generative-Planting/knowledge/"
    log = []
    with Chrome(width=1440, height=900, scale=2) as c:
        def shot(name, note, toast=False):
            time.sleep(0.35)
            if not toast: c.eval("document.getElementById('toast').hidden = true")
            c.screenshot(os.path.join(a.out, name + ".png")); log.append({"file": name + ".png", "shows": note}); print(name)
        def js(code): return c.eval("(async () => { const A = window.GPKApp; const I = await import('./src/ingest.js'); " + code + " })()")
        c.goto(base + "index.html?db=gp-knowledge-test-shots&fresh=1"); c.wait_for("document.documentElement.dataset.ready === '1'")
        shot("01-overview-base", "Load: Base snapshot from planting-db d577104 — ten plants, Detroit recipes, Robertson dataset, Metro Vancouver water topics; counts pill says base only")
        js("A.setFocus('arctostaphylos-uva-ursi'); A.select({ kind: 'entity', id: 'arctostaphylos-uva-ursi' });")
        shot("02-kinnikinnick-graph-inspector", "Kinnikinnick neighbourhood from its 72 claims; concept groups collapsed; inspector with records grouped by kind")
        js("const e = [...A.kb.state.edges.values()].find(e => e.from === 'arctostaphylos-uva-ursi' && e.to === 'stress:drought'); A.expanded.add('arctostaphylos-uva-ursi|resists'); A.graph.render(); A.select({ kind: 'edge', id: e.id });")
        shot("03-drought-edge-evidence", "Clicking the Kinnikinnick → drought link: the records behind it (MOBOT, RHS, USDA …) with source and place")
        # T02 add a plant
        js("A.openAdd('plant', { name: 'Acer griseum' });")
        shot("04-add-plant-dialog", "Add plant: Acer griseum is not in the base → provisional, attributes unknown")
        js("document.querySelector('#apGo').click();")
        shot("05-acer-griseum-added", toast=True, note="After adding: plant node with no links (no knowledge yet); inspector says every attribute is unknown; pill mine +1")
        # T03 Yarrow note
        js("A.openAdd('note', { text: 'I use Yarrow in Vancouver projects and prefer it for low-irrigation plantings. 我在温哥华项目中更偏好用于低灌溉种植。', kind: 'preference' }); document.querySelector('#anText').dispatchEvent(new Event('input')); document.querySelector('#anPlace').value = 'place:vancouver';")
        shot("06-note-dialog-yarrow", "Note: Yarrow recognised by alias, kept verbatim; no AI extraction connected (said plainly)")
        js("document.querySelector('#anGo').click(); A.setFocus('achillea-millefolium');")
        shot("07-yarrow-note-in-graph", toast=True, note="The note appears as your record node on Achillea millefolium; inspector shows scope, place, 'not extracted'")
        # T04 revise Kinnikinnick MOBOT claim
        js("const ev = I.makeRevision(A.kb, 'arctostaphylos-uva-ursi:resistances:mobot01', { valueText: 'drought tolerant only once established; needs summer water for the first two years', statement: 'In my Vancouver projects it needed summer water for its first two years; drought tolerant only once established.', why: 'own observation', place: 'place:vancouver' }); A.commit(ev, 'Revision saved'); A.select({ kind: 'record', id: ev.record.id });")
        shot("08-revision-inspector", "Revision of the MOBOT drought claim: your copy in effect, original kept and restorable, source still cited")
        js("A.lens = 'water'; A.rows = 'base'; A.setView('matrix'); A.select({ kind: 'cell', entity: 'arctostaphylos-uva-ursi', predicate: 'resistances' });")
        shot("09-matrix-water-cell", "Matrix (Water & soil): the same change in the Kinnikinnick cell (marked yours); striped cells = sources disagree; Acer griseum row = not recorded")
        js("A.table.mode = 'records'; A.table.filter = { text: '', origin: 'all', state: 'any', pred: '' }; A.layer = 'mine'; A.syncLayer(); A.setView('table');")
        shot("10-table-mine", "Table, layer Mine: everything you added or changed, with the revised original shown as history")
        js("A.layer = 'all'; A.syncLayer();")
        # T05 list import (public mechanism fixture)
        js("const t = I.parseCSV(await fetch('fixtures/list_names_mechanism.csv').then(r => r.text())); A.openAdd('table'); A.add.table = { name: 'list_names_mechanism.csv', ...t }; A.add.tableCfg(document.querySelector('#atCfg')); document.querySelector('#atName').value = 'plant name'; document.querySelector('#atName').dispatchEvent(new Event('change'));")
        shot("11-import-preview", "Import preview: Achillea matched, ‘Yarrow’ row → same plant, Eurybia new (provisional), ‘irrigation’ ambiguous → kept, not linked; only listed_in will be created")
        js("document.querySelector('#atGo').click();")
        shot("12-list-in-graph", toast=True, note="After import: the list node with listed_in links only — no co-occurrence or compatibility links")
        # datasets, season, roles
        js("A.showDataset('ds:robertson-1929');")
        shot("13-robertson-dataset", "Robertson 1929 visitor lists: rows as published (via GloBI), chart of listed visitor taxa per plant, unit stated, no score")
        js("A.lens = 'season'; A.rows = 'base'; A.setView('matrix'); A.select(null);")
        shot("14-season-lens", "Season lens: flowering months per record with source and place (St. Louis ≠ UK ≠ Metro Vancouver); nothing merged")
        js("A.lens = 'roles'; A.rows = 'system:mix.B-block'; A.setView('matrix');")
        shot("15-roles-lens", "Roles lens: drawing roles per Detroit recipe; the same taxon can hold different roles in different recipes; ecological role unknown")
        js("A.setView('table'); A.table.mode = 'records'; A.table.filter = { text: 'watering restrictions', origin: 'all', state: 'active', pred: '' }; A.table.render(); A.select({ kind: 'record', id: 'mvw:trees-shrubs-flowers' });")
        shot("16-water-rule-record", "Metro Vancouver rule as a record without a plant subject; verbatim quote, place and conditions; no water-saving figure")
        # T09 retrieval before / after
        c.eval("window.__q = 'Kinnikinnick drought water'")
        js("A.setView('graph'); A.setFocus('arctostaphylos-uva-ursi'); A.select(null); const tr = A.kb.events.slice(); const base = new (await import('./src/kb.js')).KB(A.kb.seed, A.kb.speciesMap); const o = base.searchKnowledge({ query: window.__q, limit: 15, projectContext: { place: 'place:metro_vancouver' } }); const t = { id: 'trace-base-demo', query: o.query, projectContext: o.projectContext, activeRevision: o.activeRevision, at: o.at, returnedRecordIds: o.returnedRecordIds, snapshot: o.results.map(r => ({ id: r.recordId, v: r.valueText, s: r.statement })) }; A.kb.traces.push(t); A._rq = { query: window.__q, place: 'place:metro_vancouver' }; A.openRetrieval(); document.querySelector('#rqCmp').value = 'trace-base-demo'; document.querySelector('#rqGo').click();")
        shot("17-retrieval-diff", "Retrieval: same query on the Base (trace) vs now — revision in, original out; ids, values, sources, place flags; no generated answer")
        js("document.querySelector('#retrieval').hidden = true; A.openChanges();")
        shot("18-changes-drawer", "What your knowledge changed: Base vs in effect, the event log with undo/redo, export / import")
        if a.private:
            pdir = os.path.join(ROOT, "private-inputs", "screenshots"); os.makedirs(pdir, exist_ok=True)
            js("document.querySelector('#changes').hidden = true; for (const [f, title, key] of [['p57_perennials_to_overseed_into_planted_mixes.csv', 'Perennials to overseed into planted mixes (Rainer, P57)', 'p57a'], ['p57_forbs_to_seed_into_cool_season_grasses.csv', 'Forbs to seed into existing cool-season grasses (Rainer, P57)', 'p57b']]) { const t = I.parseCSV(await fetch('../private-inputs/' + f).then(r => r.text())); A.commit(I.planTableImport(A.kb, { fileName: f, columns: t.columns, rows: t.rows, nameColumn: 'species', mode: 'list', title, key }).events[0], 'imported'); } A.setView('graph'); A.setFocus('achillea-millefolium'); A.select({ kind: 'entity', id: 'achillea-millefolium' });")
            time.sleep(0.4); c.screenshot(os.path.join(pdir, "p57-yarrow-two-lists.png")); print("private p57 shot")
    json.dump(log, open(os.path.join(a.out, "index.json"), "w"), indent=1, ensure_ascii=False)
    srv.shutdown()


if __name__ == "__main__":
    main()
