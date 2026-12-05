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
