# SPEC: Bangkok Plot Envelope

Source of truth for what we build. The brief is in `../brief.md`. Rule values live in `RULES.md` and are cited there. This file holds no rule numbers.

## 1. Problem
A developer owns a plot in Bangkok. Before paying an architect they want to know:
- what they can build there: how big and how tall
- what it might look like

The answer depends on zone rules spread across Thai-language documents.

## 2. Users and the demo path
- **User:** a developer or their analyst. They are not an architect and do not read Thai law.
- **Demo path (must work in under 60 s):**
  1. Open the link.
  2. The map is already on the chosen zone.
  3. Draw a plot, or pick the example plot.
  4. Pick the road edge, its width and the building type.
  5. See the rules, the 3D envelope among real buildings, and 2 designs with checklists.
  6. Drag a vertex: everything updates.

## 3. Scope
- **In:**
  - one Bangkok zone (picked in checkpoint CP1, see `CHECKPOINTS.md`)
  - building types: condo (residential) plus 1 more, chosen in CP1, such as an office or a row house
  - any simple polygon plot, including concave ones; no holes
  - one or more road-facing edges
- **Out (written down as calls, not silently dropped):**
  - FAR bonus incentives
  - parking-driven massing beyond a count check
  - fire-code egress
  - EIA
  - airport height limits
  - heritage zones
  - multi-zone plots
  - plots with holes

## 4. Inputs
| Input | How it is set | Validation |
|---|---|---|
| Plot | Draw it on the map, or load the example. Vertices are editable. | Simple polygon (no self-intersection); area 100–50,000 m². Otherwise show an inline error and keep the last valid state. |
| Zone | Set automatically from the plot's location if it is inside the zone polygon. A manual override is shown. | The plot must sit inside the modelled zone, or carry a visible "outside modelled zone" warning. |
| Road | Click the plot edge or edges that face a road. Enter the road width in m, prefilled from OSM when a road is matched. | Width 2–60 m. |
| Building type | Dropdown. | One of the types in `RULES.md`. |

## 5. Outputs
1. **Rules panel.** For every rule that applies, show:
   - its value and the source citation (document, clause), with a link
   - the number it produces for this plot, for example "Max floor area = FAR 7 × 1,240 m² = 8,680 m²"
2. **Allowed envelope.** A 3D volume that:
   - follows the real plot outline
   - shrinks by each setback per edge
   - steps with the road-side height (sky-plane) rule
   - is capped by the height limit

   Each rule has a toggle. Turning one off shows how it changes the envelope, so each rule visibly changes it.
3. **At least 2 concept designs**, generated inside the envelope:
   - A: a tower on a podium
   - B: a slab or L-shaped block that follows the longest road edge

   Each design shows:
   - floor count, gross floor area (GFA) per floor and in total, and footprint
   - open-space %
   - the FAR used
4. **Checklist per design.** One row per rule, each with:
   - pass/fail
   - the required value vs the actual value
   - the source

   A design that fails is still shown, marked red.
5. **Site context.** Real OSM buildings (extruded by height, or `levels × 3.2 m`) and roads around the plot, in the same 3D scene.

## 6. Correctness model (how the allowed space is computed)
- Work in metres, in a local projection: UTM 47N (EPSG:32647) or a local tangent plane. Never measure areas or distances in lon/lat degrees.
- **Footprint at height h:**
  - Start from the plot polygon.
  - For each edge, subtract that edge's setback strip. The setback depends on:
    - whether the edge faces a road or is a side or rear edge
    - the road width
    - the building height band, since the side-setback rules step with height
  - This works for concave plots because strips are subtracted, not edges offset.
- **Road-side sky plane:** at height h, the road-edge setback is `max(base_setback, rule_from_RULES(h, road_width))`.
- **Envelope:** the stacked footprints, sampled at every floor (floor-to-floor height comes from `RULES.md` or the design defaults).
- **Floor-area check:** GFA = the sum of the floor-plate areas, and must be ≤ FAR × plot area.
  - Open space is checked against the zone's OSR and the Building Control open-space rule, using the definitions written in `RULES.md`.
  - These must reconcile to ±0.5 m² in tests.
- Every rule is a pure function `(plot, road, type, height) -> constraint`, unit-tested against hand-computed cases.

## 7. Live and performance
- Any input change recomputes the rules, envelope, designs and checklists synchronously, in under 50 ms for a 40-vertex plot on a laptop. This is enforced by a test.
- There is no reload.
- The 3D view rebuilds only the meshes that changed.
- Site data is fetched once per area and cached. A pre-baked GeoJSON of the zone's surroundings ships in `public/` as an offline fallback.

## 8. Client-ready finish
- Clean layout: map/3D on the left, panels on the right; it collapses on narrow screens.
- Thai zone names appear with their English glosses.
- The UI shows units everywhere.
- No console errors. It works in current Chrome and Safari.

## 9. Stack (decided; reasons go in `DECISIONS.md`)
- Vite + TypeScript, with no framework unless needed.
- MapLibre GL JS for the map, plot drawing, and 3D OSM buildings via fill-extrusion. The envelope and designs are rendered in the same map as a Three.js custom layer or as fill-extrusion stacks (decided in CP3).
- Geometry: a polygon-clipping library plus a projection library (proj4 or a hand-written local tangent plane).
- Site data: Overpass API for buildings and roads, with a cached and pre-baked fallback.
- Hosting: a static deploy (Vercel or Cloudflare Pages) on a public link with no sign-in.

## 10. Acceptance (each maps to a named test in `harness/contract.md`)
| ID | Criterion |
|---|---|
| A1 | `RULES.md` values match `src/rules/table.ts`, and every rule has a citation. |
| A2 | Setback strips follow a concave L-shaped plot's real outline (area check against a hand calculation). |
| A3 | Toggling each rule off changes the envelope volume. Each rule must matter on the test plot. |
| A4 | The sky plane makes road-side floors step back as height increases. |
| A5 | Design GFA = the sum of the floor plates, and FAR, OSR and open space are computed correctly. |
| A6 | Both designs lie inside the envelope on every floor, and their checklists match the hand-checked pass/fail. |
| A7 | A full recompute takes under 50 ms for a 40-vertex plot. |
| A8 | E2E: drag a vertex, change the road width, or change the type, and the panels and 3D update with no reload and no console errors. |
| A9 | Invalid input (a self-intersecting plot, or one outside the zone) shows an error and does not crash. |
