# DECISIONS

Use one line per call: the date, what you decided, why, and what would change it. Feeds one-pager section 2–3.

- 2026-12-05: Use the Vite + TS + MapLibre stack with no framework. Why: one map engine for site context, drawing and 3D, and a fast static deploy. Revisit if: the custom 3D layer cost exceeds 4 h.
- 2026-12-05: Compute the envelope by subtracting per-edge setback strips per floor, not by offsetting the polygon. Why: it stays correct on concave plots and allows different setbacks per edge and height band. Revisit if: performance fails A7.
- 2026-12-05: Do all geometry in metres in a local projection. Why: lon/lat areas are wrong.
- 2026-12-05: Treat the Bangkok Comprehensive Plan B.E. 2556 as in force. Why: the 4th revision is still in 90-day public notice (Aug-Nov 2569), with promulgation expected 2027. Revisit if: the Royal Gazette publishes the 4th revision before 5 Dec 2026.
- 2026-12-05: Use zone ย.8 for CP1, not the high-density default. Why: it is the only residential zone with a BMA description I found; that description says medium-density, so this is a deliberate change. Revisit if: ย.9 or ย.10 is confirmed as high-density in the 2556 zone table and the user prefers it.
- 2026-12-05: Use 23 m as the high-rise threshold, provisional. Why: a BMA committee report defines อาคารสูง as ≥ 23.00 m, but the regulation text is unread. Revisit if: Regulation No. 33 gives a different value.
- 2026-12-05: Regulation No. 55 year unresolved (sources give 2522 and 2543). Why: sources conflict and the gazette is unreadable. Revisit if: the gazette text is found and states the year.
- 2026-12-05: Setback strip = points within distance s of the edge segment (rectangle plus disc at each end), subtracted with polygon-clipping. Why: rectangular strips leave a pocket 1.41 m from a reflex corner, which breaks the setback; segment distance equals true erosion. Hand case: 10 m L with 5 m arms and 3 m setbacks leaves 0 m²; 20 m L with 10 m arms leaves 105 − 9π/4 ≈ 97.93 m². Revisit if: the Building Control rule measures setbacks from the infinite edge line instead of the segment.
- 2026-12-05: Add polygon-clipping (0.15.7) as a runtime dependency, approved by the user for footprint.ts. Why: concave boolean ops are error-prone to hand-write. Revisit if: bundle size or A7 fails.
