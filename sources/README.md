# Bangkok Zoning & Building Control Sources

**Legal Baseline:** Bangkok Comprehensive Plan B.E. 2556 (2013) + Building Control Act B.E. 2522 (Ministerial Regulations No. 55 B.E. 2543, No. 33 B.E. 2535 / No. 50 B.E. 2540) + BMA Ordinance B.E. 2544.

> **Scope Call:** This project targets **Zone ย.9 (R.9 — High-Density Residential, Brown)** in **Watthana District (Thong Lor / Phrom Phong)** under the legally active **B.E. 2556** plan (not the unratified 4th Revision Draft).

## Documents in This Directory

| File | Scope | Key Rules Covered |
|---|---|---|
| [bma-plan-2556-zone-r9.md](./bma-plan-2556-zone-r9.md) | Bangkok Comprehensive Plan B.E. 2556 | Zone ย.9 (Clause 16) FAR `7:1`, OSR `4.5%`, +20% FAR Bonus, 5,000 m² commercial/condo caps, 30 m road & 500 m BTS/MRT exceptions, comparison with Zone พ.3 (C.3). |
| [building-control-mr55-mr33.md](./building-control-mr55-mr33.md) | Building Control Act (MR 55, MR 33, BMA 2544) | Front setbacks (§41), 2:1 sky-exposure plane (§44–46), side/rear setbacks (§50), 30%/10% ground open space (§33), high-rise/extra-large gates & 6 m setbacks (MR 33 §2–4), parking rules. |

## Key AI / Domain Pitfalls Caught During Research

1. **OSR Denominator:** In Bangkok law, OSR (`4.5%`) is `Open Space / Total Floor Area (GFA)`, **not** `% of Plot Area`.
2. **Two Separate Open-Space Rules:** Both BMA Plan **OSR** (`≥ 4.5% of Total GFA`) and MR 55 **§33 Ground Open Space** (`≥ 30%` of largest floor plate for residential; `≥ 10%` for pure commercial) apply simultaneously.
3. **B.E. 2556 vs. 4th Revision Draft:** Many online articles quote proposed FAR/OSR numbers from the 4th Revision Draft. The legally binding plan is **B.E. 2556**.
4. **Centerline Setback on Narrow Sois:** Under MR 55 §41, on roads `< 10 m` wide, the `6.0 m` front setback is measured from the **centerline of the public road** (`max(0, 6.0 − roadWidth / 2)` from the plot boundary), not from the plot edge.
5. **2:1 Sky-Exposure Plane Origin:** Under MR 55 §44, the `2:1` slope is measured from the **opposite boundary of the public road**, so the road width itself adds to the horizontal distance (`2 × (roadWidth + distFromFrontEdge)`).
