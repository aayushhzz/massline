# PROGRESS

One line per entry. Update after every unit. Write here before acting on any decision.

## done
- CP0 2026-12-05: repo scaffold (Vite+TS+Vitest), harness, SPEC/CHECKPOINTS/RULES skeleton/DECISIONS. checks.sh green.

## current
- CP1 research: fill docs/RULES.md (see open questions there).

## decisions
- See docs/DECISIONS.md.

## dead_ends
-

## blocked
-

## last_commit
-

## 2026-12-05 (CP1 status)
- Bangkok 2556 gazette not yet located. ratchakitcha.soc.go.th is behind a bot check. Vol.130 ตอนที่47ก is Nan province, not Bangkok.
- Decision (user): keep rule values as named variables in src/rules/table.ts, left as null until the gazette is read. Fill later.
- Quoted Reg. 33 values (23 m, 10 m / 12 m / 18 m road, FAR 10:1) are entered as provisional constants. Check them against the original gazette.

## 2026-12-05 (CP2 geometry core)
- unit cp2 projection: src/geometry/projection.ts, hand-written UTM 47N (Snyder series). Test checks Bangkok points against an independent Krueger n-series script (pyproj not installed). Green.
- unit cp2 areas: src/geometry/areas.ts (shoelace area, perimeter, edges). A5 geometry part. Unit square, L (75 m², 40 m), 40-gon closed form. Green. Hand error caught and fixed: L perimeter is 40 m, not 45 m.
- unit cp2 footprint: src/geometry/footprint.ts (setbackFootprint via polygon-clipping, approved by user). A2 "concave L plot" tests: 10 m L with 3 m → 0 m²; 20 m L with 3 m → 105 − 9π/4 ≈ 97.93 m² (grid check 97.93). Green.
- unit cp2 perf: src/perf.test.ts A7. 40-vertex concave plot, footprint + areas recompute 28.3 ms on this machine (limit 50 ms). Green.
- checks.sh (RUN_ID=cp2): test, typecheck, build PASS.
- Not done: the A2/A5 geometry tests against rules (rules engine is CP2 part 2).

## 2026-12-05 (CP2b assumed-rule envelope)
- unit cp2b rules+mesh: ASSUMED_RULES block added to src/rules/table.ts (nulls untouched); src/envelope/mesh.ts (ear-clip triangulation, prisms) + mesh.test.ts. Green.
- unit cp2b envelope: src/envelope/envelope.ts with rule toggles; envelope.test.ts covers hand volumes (full 19123.2 m³, FAR off 20136.96, road off 19077.12, sky off 17740.8, side off 18022.4, height cap 63360 → 157132.8), A4 step-back, and validation. Green.
- Finding: height cap does not bind on the test plot because FAR and sky plane stop the stack first. The A3 height check uses a variant with FAR and sky plane off.
- Tolerance: disc corners are 32-gons (about 0.01 m² each), so two volume asserts use ±0.5 m³. Spec allows ±0.5 m².
- Not done: no 3D view, no map UI. Mesh is a flat position/index array.

- escalate b1ef23e2-7fde-4543-b5b0-fafd6fed67b6: .buildApp (file:///Users/aayush/Desktop/Projects/general-machines-assignment/node_modules/vite/dist/node/chunks/node.js:35677:153) at async CAC.<anonymous> (file:///Users/aayush/Desktop/Projects/general-machines-assignment/node_modules/vite/dist/node/cli.js:1032:3) { errors: [Getter/Setter] }

## 2026-12-05 (CP3 map and site)
- unit cp3 state: src/state/validate.ts (A9 pure check: self-intersection, area 100–50,000 m²) and src/state/model.ts (draft, last valid plot, road widths). Tests green.
- unit cp3 site: src/site/overpass.ts (query, parse, heights levels×3.2, widths, cache, fallback loader) and src/site/match.ts (road prefill). Tests green. Fixture data is hand-written, not OSM.
- unit cp3 map: src/main.ts and index.html (MapLibre 6.21, plot draw/drag, road edges, envelope and OSM in one scene, ASSUMED banner, live updates). Typecheck and build green.
- checks.sh (RUN_ID=cp3): test, typecheck, build PASS.
- Not done: site-fallback.geojson not baked (no Overpass from shell). Run the app online, click Export site, save to public/site-fallback.geojson.
- Not done: zone-inside check and "outside modelled zone" warning (zone pick open). Touch input not tested.

- escalate b1ef23e2-7fde-4543-b5b0-fafd6fed67b6: E=1` environment variable to display a backtrace Please report this issue at: https://github.com/rolldown/rolldown/issues/new?template=panic_report.yml ✗ Build failed in 53ms error during build: [Formatting argument out of range Error: Formatting argument out of range] { code: 'GenericFailure' }

## 2026-12-05 (P1 verified ย.9 rules, CP4 designs)
- unit cp3 fallback: loadSite rejects an HTML fallback (dev server returns index.html for a missing file) with "No offline fallback" instead of stalling. Tests green.
- unit p1: VERIFIED_RULES from sources/rules.md (FAR 7, open space 4.5% of GFA, S01–S03 side setbacks by wall height). A1 test reads rules.md (6 tests). Envelope and designs rebuilt on RULES. Hand numbers updated (10 envelope floors, GFA 5264.4; design A 2287.656, design B 3824.8). Typecheck and 97 tests green.
- Findings: FAR 7 does not bind on the test plot; the height cap does not bind either (footprint runs out first). Both shown as findings in tests.
- Open: F01–F05 and K01 are VERIFIED in rules.md but kept ASSUMED per instruction. A8 browser check not done. Permeable 50% not modelled.
- unit deploy-verify: live URL https://massline.aayushacc5.workers.dev/ (Cloudflare Worker massline, deploy run 47763191513 success on dbf54f2); checked 2026-12-07T06:38:16Z UTC; HTTP 200, text/html, no redirect; logged out: yes (no sign-in or access gate in page; JS asset paths not verified)
- unit zone (partial): added pure pointInPolygon (metres, src/geometry/zone.ts) with 3 hand-computed tests. BLOCKED: no ย.9 zone polygon in sources/ (sources/bma-plan-2556-official-text-th.txt names ย.9-1..ย.9-30 sub-areas but gives no boundary; the boundary is in the plan map annex, not in the repo). Auto zone set, override control and outside-zone warning not done; no polygon invented.
- unit submission-cleanup: removed unused files (envelope.html, src/viewer/envelope-view.ts, docs/sources/*, src/smoke.test.ts, public/zone-y9.geojson, src/geometry/zone.{ts,test.ts}) and dead state in src/main.ts; fixed implicit state machine bugs (suppressClick swallow, <details> accordion collapse on re-render, Tour stop toggle, programmatic rotatestart clearing cam-bar, time-slider scrub vs loop, visual-guide single-click toggle, loadExample OSM prefill order, site fallback MIME-type check & localStorage cache, BTS viaduct geometry disposal). checks.sh PASS (125 unit tests) + Playwright E2E 4/4 PASS (a8 + state-machines).
