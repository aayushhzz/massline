# DECISIONS

Use one line per call: the date, what you decided, why, and what would change it. Feeds one-pager section 2–3.

- 2026-12-05: Use the Vite + TS + MapLibre stack with no framework. Why: one map engine for site context, drawing and 3D, and a fast static deploy. Revisit if: the custom 3D layer cost exceeds 4 h.
- 2026-12-05: Compute the envelope by subtracting per-edge setback strips per floor, not by offsetting the polygon. Why: it stays correct on concave plots and allows different setbacks per edge and height band. Revisit if: performance fails A7.
- 2026-12-05: Do all geometry in metres in a local projection. Why: lon/lat areas are wrong.
