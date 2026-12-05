# RULES (filled in CP1, research)

Every value has a primary source: a Royal Gazette ministerial regulation, the Bangkok Comprehensive Plan (ผังเมืองรวมกรุงเทพมหานคร) or a BMA by-law. Give the clause and a link. Secondary sources (blogs, consultants) may point to a primary source but cannot be the citation.

## Open research questions (answer before filling the table)
1. Which Bangkok Comprehensive Plan is legally in force on 5 Dec 2026: the 2013 plan (B.E. 2556), or the 4th revision? Find its Royal Gazette date.
2. Which zone? The default candidate is a brown high-density residential zone (ย.8–ย.10) on a condo corridor. Pick one block and give the reason in `DECISIONS.md`.
3. For that zone and building type:
   - floor area ratio (FAR)
   - open space ratio (OSR), and whether it is a % of the floor area or of the plot
   - minimum road widths for large buildings and high-rises
4. From the Building Control Act ministerial regulations (Nos. 33, 55 and later amendments):
   - road setbacks by road width
   - the height ≤ f(distance to the far side of the road) rule
   - side and rear setbacks with and without openings
   - the minimum % of the plot left open for residential use
   - the high-rise threshold (23 m) and its all-round setback
5. Definitions:
   - What counts as floor area (do parking and balconies count?)
   - What counts as open space
   - How height is measured

## Table (one row per rule; src/rules/table.ts must match, enforced by test A1)
| ID | Rule (EN) | Thai term | Applies when | Value / formula | Source (doc, clause, link) | Notes / ambiguity |
|---|---|---|---|---|---|---|
| R01 | Plan in force | ผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2556 | All Bangkok plots | UNRESOLVED (Bangkok plan gazette not yet found) | CORRECTED: vol. 130 ตอนที่ 47 ก (ratchakitcha 2556/A/047/2.PDF) is the **Nan province** plan (ผังเมืองรวมจังหวัดน่าน), not Bangkok. Saved as docs/sources/2.pdf; text in docs/sources/2556_gazette.txt. | The subagent's citation was wrong. Still need the Bangkok 2556 gazette. 4th revision still in public notice (Aug-Nov 2569), so not in force. |
| R02 | Residential zone chosen | ย.8 | Zone ย.8 plots | UNRESOLVED | No primary source read | BMA-related material describes ย.8 as medium-density residential (secondary), not the high-density zone in the default candidate. Needs check of ย.9 and ย.10 in the 2556 zone table. |
| R03 | Floor area ratio (FAR) | ค่าการใช้ประโยชน์ที่ดิน | ย.8, condo | UNRESOLVED | 2556 ministerial regulation and zone table not readable (PDFs compressed or 403) | Need the BMA summary of 2556 land-use rules (06_cpd56.pdf) or gazette text. |
| R04 | Open space ratio (OSR) | ร้อยละพื้นที่โล่ง | ย.8, condo | UNRESOLVED | Open-space diagram (แผนผังแสดงที่โล่ง) attached to the 2556 regulation, not read | Basis (% of plot or % of floor area) unknown. |
| R05 | Minimum road width, large building / high-rise | ความกว้างถนนขั้นต่ำ | High-rise (≥23 m) or large special building (≥10,000 m²), total floor area ≤30,000 m² | Public road right-of-way ≥10.00 m, continuous to another ≥10 m road; plot frontage ≥12.00 m; >30,000 m² needs ≥18.00 m road; ≥6.00 m clear road surface around building | Regulation No. 33 (2535), clauses 2–3, as amended by No. 50 (2540). Quoted in BMA committee report docs/sources/48_2562.pdf, p.4 | Quoted text, not the original gazette. Check the original before the one-pager. |
| R06 | Road setback by road width | ระยะร่นจากถนน | Road-facing edge | UNRESOLVED | Regulation No. 33 or 55 clause text not readable | Needed for SPEC section 6 sky plane base. |
| R07 | Height vs distance to far side of road | ความสูง ≤ f(ระยะถึงแนวเขตทางฝั่งตรงข้าม) | Road-facing edge | UNRESOLVED | Regulation text not readable | Drives the sky-plane step. |
| R08 | Side and rear setback, with openings | ระยะร่นด้านข้างและด้านหลัง (มีช่องเปิด) | Side or rear edge | UNRESOLVED | Regulation text not readable | |
| R09 | Side and rear setback, without openings | ระยะร่นด้านข้างและด้านหลัง (ไม่มีช่องเปิด) | Side or rear edge | UNRESOLVED | Regulation text not readable | |
| R10 | Minimum open space for residential use | พื้นที่โล่งขั้นต่ำ | Residential plot | UNRESOLVED | Regulation text not readable | |
| R11 | High-rise threshold | อาคารสูง | Building height ≥ threshold | 23.00 m (≥) | Regulation No. 33 (2535), clause 1 definitions, as amended by No. 50 (2540). Quoted in docs/sources/48_2562.pdf, p.3 | Quoted text, not the original gazette. Large special building (อาคารขนาดใหญ่พิเศษ) = total floor area ≥10,000 m². |
| R12 | High-rise all-round setback | ระยะร่นรอบอาคารสูง | Height ≥ 23 m | UNRESOLVED | Regulation text not readable | |
| R13 | Definition: floor area | พื้นที่อาคาร | All | UNRESOLVED | Regulation text not readable | Whether parking and balconies count is unknown. |
| R14 | Definition: open space | ที่โล่ง | All | UNRESOLVED | Regulation text not readable | |
| R15 | Definition: height measurement | ความสูงอาคาร | All | Measured from the ground level at construction to the roof deck (ดาดฟ้า). For gable or hip roofs, to the top of the top-floor wall. | Regulation No. 33 (2535), clause 1, as amended by No. 50 (2540). Quoted in docs/sources/48_2562.pdf, p.3 | Quoted text. |
