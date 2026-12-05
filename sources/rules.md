# Rules for the Bangkok plot-envelope tool

Single source for every rule value the project needs. Each row has a source, a clause, a page, and a status:

- **VERIFIED**: checked against the Thai text on the source named.
- **UNVERIFIED**: not checked. Do not put it in `src/rules/table.ts` until it is.

Values go into `src/rules/table.ts` only, each with the clause here. No magic numbers elsewhere (AGENTS.md).

**Scope:** Zone ย.9 (R.9, high-density residential), Watthana District, under the Bangkok Comprehensive Plan B.E. 2556. Buildings are governed by the Building Control Act B.E. 2522 (MR 55 B.E. 2543, MR 33 B.E. 2535 as amended, MR 61 B.E. 2550) and the BMA Ordinance B.E. 2544. Where the BMA Ordinance and an MR cover the same point, both are listed and the design must check both.

---

## 0. Source index

| # | File / link | What it is | Status |
|---|---|---|---|
| S1 | [bma-plan-2556-official-text-th.txt](./bma-plan-2556-official-text-th.txt) | Thai text of the Bangkok plan B.E. 2556 (ministerial regulation). Gazette Vol. 130 Part 41 ก, 16 May 2556. Source PDF: https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf (82 pp.) | Official text, extracted |
| S2 | [mr55-official-text-th.txt](./mr55-official-text-th.txt) | Excerpts of MR 55 B.E. 2543 (ฉบับที่ ๕๕ พ.ศ. ๒๕๔๓). Gazette Vol. 117 Part 75 ก p. 16, 7 Aug 2543. Source: third-party PDF with Krisdika watermark (data.yotathai.org) | Excerpts typed from page images. §48 is **repealed** by S5 |
| S3 | [mr33-official-text-th.txt](./mr33-official-text-th.txt) | Excerpts of MR 33 B.E. 2535 as amended by MR 42 (2537) and MR 50 (2540). Source: compiled copy, ASA (download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf) | Compiled copy, not a gazette original. MR 69 (2564) not found |
| S4 | BMA Ordinance B.E. 2544 (ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. 2544). Source: ASA copy https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf (title page confirmed; the BMA portal copy returns 403) | Compiled copy with the title and repeal clauses confirmed. Announcement date not printed in the pages read. Secondary sources give 3 Aug 2544 |  VERIFIED (compiled copy) for the clauses in §9 |
| S5 | MR 61 B.E. 2550 (ฉบับที่ ๖๑ พ.ศ. ๒๕๕๐), amends MR 55 ข้อ ๔๘. Gazette Vol. 124 Part 17 ก p. 29, 26 Mar 2550; signed 12 Mar 2550. Source: yotathai copy with Krisdika watermark (data.yotathai.org, filename ..._61_แก้ไข_48_..._55.pdf) | Excerpts read from page images | VERIFIED (copy with gazette citation) |
| — | BMA manual, Vol. 3, กองควบคุมอาคาร (OIC infocenter) | Procedural manual, not the ordinance text | Not used as a rule source |

Not used as sources: the earlier notes (`building-control-mr55-mr33.md`, `bma-plan-2556-zone-r9.md`, `README.md`) were consolidated here and removed. `docs/sources/2556_gazette.txt` (Nan province plan) was deleted.

---

## 1. Plan in force

| ID | Rule | Value | Source | Status |
|---|---|---|---|---|
| P00 | Plan in force for Bangkok | ผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖, Gazette Vol. 130 Part 41 ก, 16 May 2556 | S1, preamble | VERIFIED |
| P00b | Plan under public consultation (4th revision) | Not in force (per earlier research, Aug–Nov 2569 public notice) | Secondary (earlier notes) | UNVERIFIED; do not use |

Zone: **ย.9 (R.9)**, "ที่ดินประเภทที่อยู่อาศัยหนาแน่นมาก", for inner-city areas inside the mass-transit service area. Clause 16 (ข้อ ๑๖), S1 p. 33.

---

## 2. Zone ย.9 base controls (S1, clause 16)

| ID | Rule | Value | Clause / page | Status |
|---|---|---|---|---|
| P01 | FAR (ratio of total floor area to plot area) | **≤ 7 : 1**, per plot; subdivided plots total ≤ 7 : 1 | ข้อ ๑๖(1), p. 36 | VERIFIED |
| P02 | Open space to building floor area | **≥ 4.5 %** of total building floor area (พื้นที่อาคารรวม). Not less than the Building Control Act minimum. **50 % of the open space permeable** | ข้อ ๑๖(2), p. 36–37 | VERIFIED |
| P03 | Open space denominator | total building floor area, **not plot area** | ข้อ ๑๖(2) | VERIFIED |

**Conflict to resolve in the design:** P02 uses total floor area. MR 55 §33 uses the largest floor (O02–O03). MR 33 ข้อ ๖ uses land occupied by the building (O04–O05). BMA ข้อ ๕๒ uses plot area (O06). Keep all of them separate in code (§6).

### 2.1 Prohibited uses in ย.9 (ข้อ ๑๖, pp. 33–35)

| ID | Use | Rule | Exception | Status |
|---|---|---|---|---|
| P10 | Factories | prohibited above a size limit | only listed types, no nuisance, operating area ≤ 500 m² | VERIFIED |
| P11 | Fuel depots (non-LPG) | prohibited | stations on road ROW ≥ 12 m | VERIFIED |
| P12 | LPG / natural-gas storage and filling | prohibited | stations on road ROW ≥ 12 m; gas shops | VERIFIED |
| P13 | Hotels | prohibited above 80 rooms | fronting road ROW ≥ 12 m, or within 500 m of a transit station | VERIFIED (50–80 rooms: separate sub-clause) |
| P14 | Commercial premises > 5,000 m² | prohibited | 5,000–10,000 m² on road ROW ≥ 12 m or within 500 m of transit; > 10,000 m² on road ROW ≥ 16 m or within 500 m of transit | VERIFIED |
| P15 | Offices > 10,000 m² | prohibited | road ROW ≥ 16 m or within 500 m of transit | VERIFIED |
| P16 | Temporary worker housing | prohibited | inside a construction site or within 200 m | VERIFIED |
| P17 | Other listed uses (signs, terminals, theme parks, markets, colleges, waste, scrap yards, etc.) | prohibited (items 11–31) | several have a 30 m ROW or 500 m transit exception | VERIFIED in summary; see S1 pp. 34–35 for each item |

**Not a rule:** residential buildings over 5,000 m² are **not** prohibited in ย.9. Clause 16(9) covers commercial premises only.

### 2.2 FAR bonus (ข้อ ๕๑–๕๓, pp. 77–78)

- **No flat +20 % bonus.** A bonus applies only when the project provides a listed item (ข้อ ๕๑): low-income or existing-resident housing in the project; public open space or a park; car parking for the public near rail stations; water-retention space; an energy-efficient building.
- **ข้อ ๕๒ (residential housing):** FAR may rise by **at most 20 percentage points**. Added floor area ≤ **4 ×** the low-cost housing area. Low-cost units priced ≥ 20 % below the project's average price per m².
- **ข้อ ๕๓ (public open space / park):** FAR may rise by **at most 20 percentage points**. Added floor area ≤ **5 ×** the public open space provided.

Model the bonus as an optional input with these caps. Do not hard-code +20 %.

---

## 3. Definitions that drive the envelope

| ID | Term (Thai) | Definition (short) | Source | Status |
|---|---|---|---|---|
| D01 | อาคารขนาดใหญ่ (large building) | GFA (any single floor) > 2,000 m², OR height ≥ 15.0 m with GFA > 1,000 m² and ≤ 2,000 m². Same definition in the BMA Ordinance ข้อ ๕(๑๐๑) | S2 ข้อ ๑ p.2; S4 ข้อ ๕(101) p.6 | VERIFIED |
| D02 | อาคารสูง (high-rise) | height ≥ 23.00 m | S3 ข้อ ๑ PDF p.1; S4 ข้อ ๕(110) p.7 | VERIFIED |
| D03 | อาคารขนาดใหญ่พิเศษ (extra-large) | total floor area of one or more storeys in the same building ≥ 10,000 m² | S3 ข้อ ๑ PDF p.1; S4 ข้อ ๕(102) p.6 | VERIFIED |
| D04 | ความสูงของอาคาร (height) | measured from ground level at construction to **ดาดฟ้า** (roof deck); gable/hip roof: to the top of the top-storey wall | S2 ข้อ ๑ p.2; S3 ข้อ ๑; S4 ข้อ ๕(7) p.1 | VERIFIED |
| D05 | ดาดฟ้า (roof deck) | top floor of the building with no roof cover, that people can use | S3 ข้อ ๑ PDF p.1; S4 ข้อ ๕(19) p.2 | VERIFIED |
| D06 | พื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร (land occupied by the building) | the plot area submitted for the building permit (one or more plots) | S3 ข้อ ๑ PDF p.1 | VERIFIED |
| D07 | พื้นที่อาคาร (floor area, as printed) | floor area of each storey within the outer edge of beams/walls where people use it, **includes balconies and verandas**, **excludes roof deck and stairs outside the roof** | S3 ข้อ ๑ PDF p.1 | VERIFIED. The term label was read from the page image |
| D08 | ที่ว่าง (open space) | area without roof or cover, may be used as pond, pool, waste storage, **parking**, etc., **outside or inside the building**; includes structures up to 1.20 m above ground with no cover above that level | S3 ข้อ ๑ PDF p.1; S4 ข้อ ๕(36) p.3 | VERIFIED. Ground-level parking counts as open space |
| D09 | ถนนสาธารณะ (public road) | road open to the public or used as a passage, with or without a fee | S3 ข้อ ๑ PDF p.1; S4 ข้อ ๕(37) p.3 | VERIFIED |
| D10 | ความกว้างสุทธิ (clear width) | width measured from one point to another with no obstruction in between | S3 ข้อ ๑ PDF p.1 | VERIFIED (as printed) |
| D11 | อาคารจอดรถ (parking building) | building with ≥ 10 parking spaces, or parking area, ramps and turning area ≥ 300 m² | S4 ข้อ ๕(103) p.7; ข้อ ๙๒ p.29 | VERIFIED |

Parking floor area: MR 33 does not define parking floor area, and the BMA Ordinance does not exclude parking from floor area in the pages read. Whether a parking floor counts in D07 is **UNRESOLVED** (G6).

---

## 4. Road access and width gates (MR 33 ข้อ ๒–๓, S3 PDF p. 2)

| ID | Rule | Value | Applies when | Status |
|---|---|---|---|---|
| A01 | Plot frontage | ≥ 12.00 m on one side, continuous along the plot | high-rise or extra-large | VERIFIED |
| A02 | Public road ROW | ≥ 10.00 m, continuous to another public road ≥ 10.00 m | total GFA ≤ 30,000 m² | VERIFIED |
| A03 | Public road ROW | ≥ 18.00 m, continuous to another public road ≥ 18.00 m | total GFA > 30,000 m² | VERIFIED |
| A04 | Fire-truck road | unobstructed surface width ≥ 6.00 m around the building | high-rise or extra-large | VERIFIED. Note: local-law restrictions on some roads apply (not transcribed) |

---

## 5. Setbacks and form

### 5.1 Front setback from road (MR 55 §41, S2 pp. 10–11; BMA ข้อ ๕๐, S4 p. 15)

For buildings on a public road. MR 55 §41 and BMA ข้อ ๕๐ say the same thing for the listed building types. BMA ข้อ ๕๐ adds an exemption (see note).

| ID | Condition | Setback | Formula from plot boundary | Status |
|---|---|---|---|---|
| F01 | Any building on road ROW **< 6 m** | **3 m from road centreline** (BMA ข้อ ๕๐ para. 1 — applies to all buildings; no building part may protrude into the setback except a wall or fence ≤ 2 m) | `max(0, 3.0 − W/2)` | VERIFIED (MR 55 §41; BMA ข้อ ๕๐) |
| F02 | Listed buildings (> 2 floors or > 8 m, large buildings, shophouses, commercial, factory, public, signs, warehouses) on road ROW **< 10 m** | **6 m from road centreline** | `max(0, 6.0 − W/2)` | VERIFIED (MR 55 §41(1); BMA ข้อ ๕๐(1)) |
| F03 | Same listed buildings, road ROW **10–20 m** | **1/10 of road width** from road boundary | `0.1 × W` | VERIFIED (MR 55 §41(2); BMA ข้อ ๕๐(2)) |
| F04 | Same listed buildings, road ROW **> 20 m** | **2 m** from road boundary | `2.0` | VERIFIED (MR 55 §41(3); BMA ข้อ ๕๐(3)) |
| F05 | High-rise or extra-large, any road | **6.00 m** from the public road (MR 33 ข้อ ๔) | `6.0` | VERIFIED |

**BMA exemption (ข้อ ๕๐ wording):** the F02–F04 list does **not** apply to residential buildings of ≤ 3 storeys or ≤ 10 m high and ≤ 1,000 m² floor area. MR 55 §41 contains no such exemption. For Bangkok, the design must follow the BMA Ordinance; MR 55 is the national floor.

Here `W` is the road width in metres.

### 5.2 Side and rear setbacks (MR 55 §50, S2 p. 12; MR 33 ข้อ ๔, S3 PDF p. 2; BMA ข้อ ๕๔, S4 p. 15)

| ID | Building height | Minimum setback from plot boundary | Status |
|---|---|---|---|
| S01 | ≤ 9.0 m | **2.0 m** for walls and balconies with openings (MR 55 §50(1); BMA ข้อ ๕๔ first sentence) | VERIFIED |
| S02 | > 9.0 m and ≤ 23.0 m | **3.0 m** (MR 55 §50(2); BMA ข้อ ๕๔) | VERIFIED |
| S03 | ≥ 23.0 m (high-rise) or extra-large | **6.00 m** from the neighbour's plot boundary, outermost part of building, above or below ground excluding foundations | VERIFIED (MR 33 ข้อ ๔). No solid-wall reduction in this text |

**Solid-wall exception (MR 55 §50, paraphrase, height ≤ 23 m):** a wall nearer than S01/S02 must be solid. It may sit at least **0.5 m** from the boundary (buildings up to 15 m). Its roof-side parapet must be at least **1.80 m** high on that side. Building right on the boundary (0 m) needs the adjoining owner's written consent. The exact wording should be re-checked against the gazette before the one-pager (G8).

### 5.3 Sky-exposure plane (MR 55 §44–46, S2 p. 11; BMA ข้อ ๔๙, S4 p. 13)

| ID | Rule | Formula | Status |
|---|---|---|---|
| K01 | Height at any point ≤ **2 × horizontal distance** to the opposite boundary of the nearest public road | `H(d) ≤ 2 × (W + d)`, `d` = horizontal distance inward from the front plot boundary | VERIFIED (MR 55 §44; BMA ข้อ ๔๙ para. 1) |
| K02 | Height measured vertically from road or ground level to the highest part (gable/hip: top of top-storey wall) | — | VERIFIED |
| K03 | Two roads of unequal width, ≤ 60 m apart: building frontage on the wider road ≤ 60 m | — | VERIFIED (MR 55 §45) |
| K04 | Corner plots: length along the narrower road ≤ 60 m; for shophouses and row houses ≤ 15 m | — | VERIFIED (MR 55 §46) |
| K05 | **BMA exception:** a building within 100 m of a public road ≥ 80 m wide, with an access from the building to that road ≥ 12 m wide, uses the **widest** road's ROW as the reference for K01 | — | VERIFIED (BMA ข้อ ๔๙ para. 2) |

### 5.4 Spacing between buildings on the same owner's plot (MR 55 §48 **as replaced by MR 61**, S5)

MR 61 (2550) repealed the MR 55 §48 text and replaced it. The new §48 applies to buildings on the same owner's plot (ที่ดินเจ้าของเดียวกัน). Walls or balconies with openings:

| ID | Height of this wall | Facing a wall of another building of height | Minimum distance | Status |
|---|---|---|---|---|
| B01 | ≤ 9 m | ≤ 9 m | **4 m** | VERIFIED (S5 §48(1)(ก)) |
| B02 | ≤ 9 m | > 9 m and < 23 m | **5 m** | VERIFIED (S5 §48(1)(ข)) |
| B03 | > 9 m and < 23 m | > 9 m and < 23 m | **6 m** | VERIFIED (S5 §48(1)(ค)) |

Solid walls (no openings):

| ID | Height of this wall | Facing | Minimum distance | Status |
|---|---|---|---|---|
| B04 | ≤ 15 m | other building ≤ 9 m | **2 m** | VERIFIED (S5 §48(2)(ก)) |
| B05 | ≤ 15 m | other building > 9 m and < 23 m | **3 m** | VERIFIED (S5 §48(2)(ข)) |
| B06 | > 15 m and < 23 m | other building ≤ 9 m | **2.50 m** | VERIFIED (S5 §48(2)(ค)) |
| B07 | > 15 m and < 23 m | other building > 9 m and < 23 m | **3.50 m** | VERIFIED (S5 §48(2)(ง)) |
| B08 | > 15 m and < 23 m | other building > 15 m and < 23 m, fire-rated wall | **1 m** | VERIFIED (S5 §48(3)) |

Roof-side rule: where B04–B08 apply, the roof-side wall next to the other building must be solid, at least **1.80 m** above the roof deck (S5 last paragraph).

Old MR 55 §48 text (paraphrased earlier as "≥ 4 m if ≤ 9 m, ≥ 6 m if 9–23 m") is superseded. The B01–B03 values above are the replacement.

### 5.5 Other form rules (MR 55, BMA ordinance)

- MR 55 §40: no building or wall may protrude onto public land without permission.
- MR 55 §47: walls or fences near a road may be at most 3 m above pavement/road level.
- BMA ข้อ ๕๑: plot at the corner of roads 3–8 m wide with an interior angle < 135°: fences and structures must stay ≥ 4 m from the corner point and meet the road line at equal angles (corner cut-off). VERIFIED.
- BMA ข้อ ๕๓: a shophouse on a public road: the front wall must face the road with at least 1 in 5 of the perimeter on the road side; the building's front frontage ≤ 20 m from the road line (read but not fully transcribed; check before use).

---

## 6. Open space (four rules, each with its own denominator; all must apply)

| ID | Rule | Denominator | Value | Applies to | Status |
|---|---|---|---|---|---|
| O01 | Plan OSR (P02) | total building floor area | ≥ 4.5 % | all buildings in ย.9 | VERIFIED |
| O02 | MR 55 §33(1) | largest single floor (`maxFloorArea`) | ≥ 30 % | residential and mixed residential | VERIFIED |
| O03 | MR 55 §33(2) | largest single floor (`maxFloorArea`) | ≥ 10 % | shophouses, commercial, factory, public, other non-residential | VERIFIED |
| O04 | MR 33 ข้อ ๖(1) | land occupied by the building | ≥ 30 % | high-rise / extra-large, residential | VERIFIED |
| O05 | MR 33 ข้อ ๖(2) | land occupied by the building | ≥ 10 % | high-rise / extra-large, non-residential; 30 % if residential is mixed in | VERIFIED |
| O06 | BMA ข้อ ๕๒(1) | plot area (ที่ดิน) | ≥ 30 % | residential | VERIFIED (S4 p. 15) |
| O07 | BMA ข้อ ๕๒(2) | plot area (ที่ดิน) | ≥ 10 % | shophouses, commercial, factory, public, other non-residential; 30 % if residential is mixed in | VERIFIED (S4 p. 15) |

Use each rule's denominator as written. Never mix them. The BMA plot-area rule (O06–O07) is a separate minimum from MR 33 ข้อ ๖ (O04–O05), which uses land occupied by the building.

### 6.1 Shophouse, commercial and perimeter open-space detail (BMA ข้อ ๕๒–๕๕, S4 pp. 15–16)

| ID | Rule | Value | Status |
|---|---|---|---|
| O08 | Front clear space, shophouse ≤ 3 storeys on a public road | ≥ 6 m | VERIFIED (ข้อ ๕๒(3)) |
| O09 | Front clear space, shophouse > 3 storeys on a public road | ≥ 12 m | VERIFIED (ข้อ ๕๒(3)) |
| O10 | Rear clear space, shophouse | ≥ 3 m | VERIFIED (ข้อ ๕๒(4)) |
| O11 | Side clear space, shophouse on a neighbour boundary | ≥ 2 m | VERIFIED (ข้อ ๕๒(5)) |
| O12 | Perimeter clear space, building height ≤ 15 m | ≥ 1 m all round (exception: houses ≤ 300 m²) | VERIFIED (ข้อ ๕๕) |
| O13 | Perimeter clear space, building height > 15 m | ≥ 2 m all round | VERIFIED (ข้อ ๕๕) |
| O14 | Opening walls facing a neighbour plot, height ≤ 9 m | ≥ 2 m | VERIFIED (ข้อ ๕๔) |
| O15 | Opening walls facing a neighbour plot, height > 9 m | ≥ 3 m | VERIFIED (ข้อ ๕๔) |

Note: O12–O13 are *perimeter* clear space (ที่ว่างโดยรอบอาคาร). They are not open-space ratios. Clear space around a building may not be shared with another building unless it is a high-rise or extra-large building (ข้อ ๕๕ para. 2).

---

## 7. FAR (floor area ratio) caps

| ID | Rule | Value | Basis | Applies to | Status |
|---|---|---|---|---|---|
| R01 | Plan FAR | ≤ 7 : 1 | plot area | ย.9 | VERIFIED (P01) |
| R02 | FAR cap for high-rise / extra-large (MR 33 ข้อ ๕) | ≤ 10 : 1 | land occupied by the building, summed over all buildings on the plot | high-rise, extra-large | VERIFIED (compiled copy) |
| R03 | Bonus add-ons (P-bonus) | +20 pp each, with caps 4× / 5× | see §2.2 | optional | VERIFIED |

The effective FAR is the lower of R01 (+ bonus) and R02 when R02 applies.

---

## 8. Numeric constants for `src/rules/table.ts`

Each row has a citation. The `id` is the value's key in code.

| id | value | unit | rule | citation | status |
|---|---|---|---|---|---|
| `plan.far.max` | 7.0 | ratio | P01 | S1 ข้อ ๑๖(1) p.36 | VERIFIED |
| `plan.osr.min` | 0.045 | fraction of total floor area | P02 | S1 ข้อ ๑๖(2) p.36–37 | VERIFIED |
| `plan.osr.permeable` | 0.50 | fraction of open space | P02 | S1 ข้อ ๑๖(2) | VERIFIED |
| `plan.bonus.residential.pp` | 0.20 | FAR pp | P-bonus | S1 ข้อ ๕๒ p.77 | VERIFIED |
| `plan.bonus.residential.area_mult` | 4 | × low-cost area | P-bonus | S1 ข้อ ๕๒ | VERIFIED |
| `plan.bonus.residential.price_discount` | 0.20 | fraction | P-bonus | S1 ข้อ ๕๒ | VERIFIED |
| `plan.bonus.public.pp` | 0.20 | FAR pp | P-bonus | S1 ข้อ ๕๓ p.78 | VERIFIED |
| `plan.bonus.public.area_mult` | 5 | × public open space | P-bonus | S1 ข้อ ๕๓ | VERIFIED |
| `plan.hotel.max_rooms` | 80 | rooms | P13 | S1 ข้อ ๑๖(8) | VERIFIED |
| `plan.commercial.max_area` | 5000 | m² | P14 | S1 ข้อ ๑๖(9) | VERIFIED |
| `plan.office.max_area` | 10000 | m² | P15 | S1 ข้อ ๑๖(10) | VERIFIED |
| `road.exception.w12` | 12.0 | m ROW | P11–P14 | S1 ข้อ ๑๖ | VERIFIED |
| `road.exception.w16` | 16.0 | m ROW | P14–P15 | S1 ข้อ ๑๖ | VERIFIED |
| `transit.radius` | 500 | m | P13–P15 | S1 ข้อ ๑๖ | VERIFIED. Measurement point still open (G4) |
| `mr55.large.gfa` | 2000 | m² | D01 | S2 ข้อ ๑ p.2 | VERIFIED |
| `mr55.large.height` | 15.0 | m | D01 | S2 ข้อ ๑ p.2 | VERIFIED |
| `mr55.large.gfa_low` | 1000 | m² | D01 | S2 ข้อ ๑ p.2 | VERIFIED |
| `mr33.highrise.height` | 23.0 | m | D02 | S3 ข้อ ๑ PDF p.1 | VERIFIED |
| `mr33.xl.gfa` | 10000 | m² | D03 | S3 ข้อ ๑ PDF p.1 | VERIFIED |
| `mr33.frontage.min` | 12.0 | m | A01 | S3 ข้อ ๒ PDF p.2 | VERIFIED |
| `mr33.road.w_small` | 10.0 | m ROW | A02 | S3 ข้อ ๒ | VERIFIED |
| `mr33.road.w_large` | 18.0 | m ROW | A03 | S3 ข้อ ๒ | VERIFIED |
| `mr33.gfa_split` | 30000 | m² | A02/A03 | S3 ข้อ ๒ | VERIFIED |
| `mr33.fire_road.w` | 6.0 | m | A04 | S3 ข้อ ๓ | VERIFIED |
| `mr33.setback.all` | 6.0 | m | F05, S03 | S3 ข้อ ๔ | VERIFIED |
| `mr33.far.max` | 10.0 | ratio | R02 | S3 ข้อ ๕ | VERIFIED |
| `mr33.osr.resid` | 0.30 | fraction of land | O04 | S3 ข้อ ๖(1) | VERIFIED |
| `mr33.osr.nonres` | 0.10 | fraction of land | O05 | S3 ข้อ ๖(2) | VERIFIED |
| `mr55.osr.resid` | 0.30 | fraction of largest floor | O02 | S2 ข้อ ๓๓(1) p.9 | VERIFIED |
| `mr55.osr.nonres` | 0.10 | fraction of largest floor | O03 | S2 ข้อ ๓๓(2) p.9 | VERIFIED |
| `mr55.front.lt6` | 3.0 | m from centreline | F01 | S2 ข้อ ๔๑ p.10 | VERIFIED |
| `mr55.front.lt10` | 6.0 | m from centreline | F02 | S2 ข้อ ๔๑(1) p.10 | VERIFIED |
| `mr55.front.10_20` | 0.10 | fraction of road width | F03 | S2 ข้อ ๔๑(2) p.11 | VERIFIED |
| `mr55.front.gt20` | 2.0 | m | F04 | S2 ข้อ ๔๑(3) p.11 | VERIFIED |
| `mr55.side.le9` | 2.0 | m | S01 | S2 ข้อ ๕๐(1) p.12 | VERIFIED |
| `mr55.side.le23` | 3.0 | m | S02 | S2 ข้อ ๕๐(2) p.12 | VERIFIED |
| `mr55.solidwall.gap` | 0.5 | m | §5.2 | S2 ข้อ ๕๐ p.12 (paraphrase) | VERIFIED in substance; height wording re-check (G8) |
| `mr55.parapet.h` | 1.80 | m | §5.2, B-rows | S2 ข้อ ๕๐ p.12; S5 | VERIFIED |
| `mr55.sky.ratio` | 2.0 | ratio | K01 | S2 ข้อ ๔๔ p.11 | VERIFIED |
| `mr55.sky.corner_w` | 60 | m | K03 | S2 ข้อ ๔๕ p.11 | VERIFIED |
| `mr55.sky.corner_shophouse` | 15 | m | K04 | S2 ข้อ ๔๖ p.11 | VERIFIED |
| `mr61.spacing.open.le9_le9` | 4 | m | B01 | S5 ข้อ ๔๘(1)(ก) | VERIFIED |
| `mr61.spacing.open.le9_9to23` | 5 | m | B02 | S5 ข้อ ๔๘(1)(ข) | VERIFIED |
| `mr61.spacing.open.9to23_9to23` | 6 | m | B03 | S5 ข้อ ๔๘(1)(ค) | VERIFIED |
| `mr61.spacing.solid.le15_le9` | 2 | m | B04 | S5 ข้อ ๔๘(2)(ก) | VERIFIED |
| `mr61.spacing.solid.le15_9to23` | 3 | m | B05 | S5 ข้อ ๔๘(2)(ข) | VERIFIED |
| `mr61.spacing.solid.15to23_le9` | 2.5 | m | B06 | S5 ข้อ ๔๘(2)(ค) | VERIFIED |
| `mr61.spacing.solid.15to23_9to23` | 3.5 | m | B07 | S5 ข้อ ๔๘(2)(ง) | VERIFIED |
| `mr61.spacing.fire.15to23` | 1 | m | B08 | S5 ข้อ ๔๘(3) | VERIFIED |
| `bma.sky.ratio` | 2.0 | ratio | K01 | S4 ข้อ ๔๙ p.13 | VERIFIED |
| `bma.sky.wide_road_w` | 80 | m | K05 | S4 ข้อ ๔๙ p.13 | VERIFIED |
| `bma.sky.wide_road_radius` | 100 | m | K05 | S4 ข้อ ๔๙ p.13 | VERIFIED |
| `bma.sky.access_w` | 12 | m | K05 | S4 ข้อ ๔๙ p.13 | VERIFIED |
| `bma.setback.road_lt6_centre` | 3.0 | m from centreline | F01 | S4 ข้อ ๕๐ p.15 | VERIFIED |
| `bma.setback.road_lt10_centre` | 6.0 | m from centreline | F02 | S4 ข้อ ๕๐(1) p.15 | VERIFIED |
| `bma.setback.road_10_20` | 0.10 | fraction of road width | F03 | S4 ข้อ ๕๐(2) p.15 | VERIFIED |
| `bma.setback.road_gt20` | 2.0 | m | F04 | S4 ข้อ ๕๐(3) p.15 | VERIFIED |
| `bma.setback.exempt_floors` | 3 | storeys | F02 exemption | S4 ข้อ ๕๐ p.15 | VERIFIED |
| `bma.setback.exempt_height` | 10 | m | F02 exemption | S4 ข้อ ๕๐ p.15 | VERIFIED |
| `bma.setback.exempt_area` | 1000 | m² | F02 exemption | S4 ข้อ ๕๐ p.15 | VERIFIED |
| `bma.corner.cut` | 4 | m | §5.5 | S4 ข้อ ๕๑ p.15 | VERIFIED |
| `bma.side.le9` | 2 | m | S01 | S4 ข้อ ๕๔ p.15 | VERIFIED |
| `bma.side.gt9` | 3 | m | S02 | S4 ข้อ ๕๔ p.15 | VERIFIED |
| `bma.os.resid` | 0.30 | fraction of plot | O06 | S4 ข้อ ๕๒(1) p.15 | VERIFIED |
| `bma.os.nonres` | 0.10 | fraction of plot | O07 | S4 ข้อ ๕๒(2) p.15 | VERIFIED |
| `bma.shophouse.front_le3` | 6 | m | O08 | S4 ข้อ ๕๒(3) p.15 | VERIFIED |
| `bma.shophouse.front_gt3` | 12 | m | O09 | S4 ข้อ ๕๒(3) p.15 | VERIFIED |
| `bma.shophouse.rear` | 3 | m | O10 | S4 ข้อ ๕๒(4) p.15 | VERIFIED |
| `bma.shophouse.side` | 2 | m | O11 | S4 ข้อ ๕๒(5) p.15 | VERIFIED |
| `bma.perimeter.le15` | 1 | m | O12 | S4 ข้อ ๕๕ p.16 | VERIFIED |
| `bma.perimeter.gt15` | 2 | m | O13 | S4 ข้อ ๕๕ p.16 | VERIFIED |
| `bma.perimeter.house_area` | 300 | m² | O12 exemption | S4 ข้อ ๕๕ p.16 | VERIFIED |
| `bma.parking.bay.perp.w` | 2.40 | m | §9 | S4 ข้อ ๘๖(1) p.28 | VERIFIED |
| `bma.parking.bay.perp.l` | 5.00 | m | §9 | S4 ข้อ ๘๖(1) p.28 | VERIFIED |
| `bma.parking.bay.par.l` | 6.00 | m | §9 | S4 ข้อ ๘๖(2) p.28 | VERIFIED |
| `bma.parking.bay.angle30.l` | 5.50 | m | §9 | S4 ข้อ ๘๖(3) p.28 | VERIFIED |
| `bma.parking.access.w` | 6.00 | m | §9 | S4 ข้อ ๘๘ p.28 | VERIFIED |
| `bma.parking.access.w_oneway` | 3.50 | m | §9 | S4 ข้อ ๘๘ p.28 | VERIFIED |
| `bma.parking.access.n_public` | 15 | cars | §9 | S4 ข้อ ๙๐ p.29 | VERIFIED |
| `bma.parking.access.public_w` | 6.00 | m | §9 | S4 ข้อ ๙๐ p.29 | VERIFIED |
| `bma.parking.building.cars` | 10 | cars | D11 | S4 ข้อ ๙๒ p.29 | VERIFIED |
| `bma.parking.building.area` | 300 | m² | D11 | S4 ข้อ ๙๒ p.29 | VERIFIED |
| `bma.highrise.height` | 23.0 | m | D02 | S4 ข้อ ๕(110) p.7 | VERIFIED |
| `bma.large.gfa` | 2000 | m² | D01 | S4 ข้อ ๕(101) p.6 | VERIFIED |
| `bma.xl.gfa` | 10000 | m² | D03 | S4 ข้อ ๕(102) p.6 | VERIFIED |

---

## 9. Parking, perimeter and access (BMA Ordinance B.E. 2544, S4)

The BMA Ordinance copy confirmed the title (ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. 2544) and that it repeals the 2522 control ordinance and the 2521 parking ordinance (ข้อ ๓). Parking and access rules:

### 9.1 Buildings that must provide parking (ข้อ ๘๓, p. 27)

Parking is required for these types (ข้อ ๘๓, items 1–18, S4 p. 27): cinema/theatre; hotel; apartment or condominium with units ≥ 60 m²; restaurant with seating area ≥ 150 m²; department store, office, market, factory, warehouse, school, service business, hospital, showroom, hall and commercial building with floor area ≥ 300 m² (items 5–9, 12–15, 18); storage building; shophouse (ตึกแถว); large building, extra-large building and high-rise building (exact thresholds per item in S4 p. 27). **VERIFIED.**

### 9.2 Parking spaces required (ข้อ ๘๔, pp. 27–28)

| ID | Use | Requirement | Status |
|---|---|---|---|
| PK01 | Cinema / theatre | 1 car per 10 seats | VERIFIED |
| PK02 | Hotel ≤ 100 rooms | 10 cars for first 30 rooms; 1 car per 5 rooms beyond 30 | VERIFIED |
| PK03 | Hotel > 100 rooms | rate above for first 100 rooms; 1 car per 10 rooms beyond 100 | VERIFIED |
| PK04 | Apartment / condominium | 1 car per unit | VERIFIED |
| PK05 | Restaurant (ภัตตาคาร) | 10 cars for first 150 m² of table area; 1 car per 20 m² beyond | VERIFIED |
| PK06 | Department store | 1 car per 20 m² | VERIFIED |
| PK07 | Office | 1 car per 60 m² | VERIFIED |
| PK08 | Market | 1 car per 120 m² | VERIFIED |
| PK09 | Factory | 1 car per 240 m² | VERIFIED |
| PK10 | Warehouse | 1 car per 240 m² | VERIFIED |
| PK11 | Storage building | 1 car per 120 m² | VERIFIED |
| PK12 | Shophouse | ≥ 1 car per shophouse; if the shophouse exceeds 240 m², 1 car per 120 m² | VERIFIED |
| PK13 | Hospital | 1 car per 120 m² | VERIFIED |
| PK14 | School | 1 car per 240 m² | VERIFIED |
| PK15 | Service business | 1 car per 60 m² | VERIFIED |
| PK16 | Showroom | 1 car per 20 m² | VERIFIED |
| PK17 | Large building | 1 car per 120 m², or as the required count if higher (except factory and warehouse) | VERIFIED |
| PK18 | Hall | 1 car per 10 m² | VERIFIED |
| PK19 | Commercial building (อาคารพาณิชย์) | 1 car per 60 m² | VERIFIED |

Counting rule (ข้อ ๘๕): where several uses share a building, add the requirements for each use, or use the higher count.

### 9.3 Bay, access and ramp dimensions (ข้อ ๘๖–๘๘, p. 28)

- Perpendicular bay (ข้อ ๘๖(1)): width ≥ 2.40 m, length ≥ 5.00 m. **VERIFIED.**
- Parallel to walkway, or at an angle < 30°: width ≥ 2.40 m, length ≥ 6.00 m (ข้อ ๘๖(2)). **VERIFIED.**
- Angle ≥ 30°: width ≥ 2.40 m, length ≥ 5.50 m (ข้อ ๘๖(3)). **VERIFIED.**
- Access/driveway width ≥ 6.00 m; one-way ≥ 3.50 m (ข้อ ๘๘). **VERIFIED.**
- Driveway ramp width: ≥ 3.50 m for 30° corner; ≥ 5.50 m for 30–60°; ≥ 6.00 m above 60° (ข้อ ๘๘(1)–(3)). **VERIFIED.**
- Headroom: not found in the pages read. **UNVERIFIED.**

### 9.4 Access to public road (ข้อ ๘๙–๙๑, p. 29)

- Access centre line must be ≥ 20 m from the start of a road junction (ข้อ ๘๙). **VERIFIED.**
- A car park or building with ≥ 15 cars must connect to a public road ≥ 6 m wide (ข้อ ๙๐). **VERIFIED.**
- An access exit must not sit on a bridge or its slope, and must be ≥ 50 m from the bridge end (ข้อ ๙๑). **VERIFIED (partial).**

### 9.5 Perimeter clear space (ข้อ ๕๕, p. 16)

See §6.1 O12–O13. **VERIFIED.**

---

## 10. Gaps and open questions

| # | Gap | Why it matters | Next step |
|---|---|---|---|
| G1 | BMA Ordinance: announcement date in the gazette not printed in the pages read (secondary sources say 3 Aug 2544). The BMA portal copy returned 403; the ASA copy is the one used | effective date, citation | get the gazette page (ratchakitcha) or the BMA portal copy |
| G2 | MR 33 gazette original not checked (only the compiled ASA copy) | every MR 33 value (S3) | get the gazette or Krisdika copy of MR 33 and its amendments 42, 50 |
| G3 | MR 69 (2564) text not found. A secondary report says it repealed the heading of MR 33 Section 2 (หมวด 2). The compiled ASA copy does not show MR 69 in its footnotes | MR 33 Section 2 (not used in §4–§7) | find the gazette 138 ตอนที่ 38 ก, 4 Jun 2564 |
| G4 | Plan ย.9 clause 16 transit-distance measurement point (500 m) | which plots qualify for exceptions | read S1 for the measurement rule |
| G5 | Plan พ.3 (clause 20) not verified | any comparison with พ.3 | read S1 clause 20 before citing |
| G6 | Parking inside the floor area (D07) | GFA calculation | ground-level parking counts as open space (D08). Whether parking floors count in floor area is not stated in MR 33 or the BMA Ordinance pages read |
| G7 | Open space rules use four denominators (§6) | design conflict | resolve per rule in code; do not merge |
| G8 | Solid-wall height limit (§5.2) and MR 55 §50 wording | side setback for solid walls | re-check MR 55 §50 wording against the gazette |
| G9 | BMA Ordinance and MR 55 cover the same setbacks (§5.1) with different exemptions | the BMA exemption for small residential buildings is not in MR 55 | design follows BMA ข้อ ๕๐ for Bangkok; MR 55 is the national minimum |
| G10 | BMA Ordinance headroom for parking (§9.3) | parking clearance | read the rest of S4 (ข้อ ๙๓–๑๑๒) |
| G11 | MR 61 is the 2550 amendment; amendments after 2550 to MR 55 and MR 33 beyond those listed are not checked | current law | search for later amendments to MR 55 and MR 33 |

---

## 11. Changelog from earlier notes

- **Corrected:** the "3 m from centreline" rule (F01) applies to any building on a road under 6 m, not only small residential buildings.
- **Corrected:** the "rooftop water tanks and elevator machine rooms excluded" height rule is not in MR 55 §1 or MR 33 ข้อ ๑.
- **Corrected:** residential condos over 5,000 m² are not prohibited in ย.9 (clause 16(9) covers commercial only).
- **Corrected:** there is no flat +20 % FAR bonus. Bonus caps depend on the item (§2.2).
- **Corrected:** MR 55 §48 was repealed by MR 61 (2550). The earlier paraphrase is replaced by B01–B08 (§5.4).
- **Corrected:** the earlier MR 61 date (2558) is wrong. It is 2550.
- **Added:** MR 33 ข้อ ๕ FAR cap of 10:1 (R02) and land-based open space (O04–O05).
- **Added:** MR 55 §45–46 corner limits (K03–K04).
- **Added:** BMA Ordinance ข้อ ๔๙ (sky plane, wide-road exception K05), ข้อ ๕๐ (setbacks with small-residential exemption), ข้อ ๕๑ (corner cut), ข้อ ๕๒ (plot-area open space O06–O11), ข้อ ๕๔–๕๕ (side and perimeter clear space), ข้อ ๘๓–๙๒ (parking and access).
- **Verified:** BMA parking and perimeter values (previously UNVERIFIED).
