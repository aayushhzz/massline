# CHECKPOINTS

- **Clock start:** Sat 5 Dec 2026, 18:44 IST.
- **Hard deadline:** Mon 7 Dec 2026, 18:44 IST (13:14 UTC). Check it with `time_left` on the hiring MCP server.
- **Hitting a checkpoint** means its exit check is green and it is committed. A checkpoint more than 2 h late cuts scope from the bottom of its list; it does not take time from the next one.

| CP | Due (IST) | Goal | Exit check |
|---|---|---|---|
| CP0 | Sat 19:30 | Repo, harness and spec in place | `harness/checks.sh` green; this file and SPEC.md committed |
| CP1 | Sun 00:30 | **Research.** Pick the zone and find which Bangkok plan is in force on 5 Dec 2026. Fill `RULES.md`: every rule with its value, a Thai source and clause, an English gloss, and its definitions (how floor area, open space and OSR are measured). Log ambiguous calls in `DECISIONS.md`. | `RULES.md` has no empty Source cells; `DECISIONS.md` has the zone pick with a reason; test A1 written (red) |
| CP2 | Sun 10:00 | **Geometry core.** Projection, the rules engine, footprint(h), envelope, GFA/FAR/OSR | A1–A5, A7 green |
| CP3 | Sun 17:00 | **Map and site.** MapLibre on the zone; draw and edit the plot; pick road edges; 3D OSM buildings and roads; pre-baked fallback | Manual check in the browser preview plus a screenshot; A9 green |
| CP4 | Mon 02:00 | **Envelope and designs in 3D.** Envelope mesh, designs A and B, checklists, rule toggles, live updates | A6, A8 green |
| CP5 | Mon 11:00 | **Finish and deploy.** Client-grade UI, performance pass, try-to-break pass, public deploy | Live link opens logged out; no console errors; A1–A9 green against the deployed build |
| CP6 | Mon 16:30 | **Submission doc.** Draft the doc structure with the live link, repo and transcript links. Aayush writes the one-pager and setup answers himself; the agent may not author them. | All 4 links open logged out |
| CP7 | Mon 17:30 | **Submit** via `submit_application`, then `check_submission`. Leave 1 h of buffer. | Receipt ID saved in `harness/PROGRESS.md` (not the access key) |

## Cut order if late (cut from the top first)
1. A second building type beyond condo.
2. The rule toggles UI. Keep the rules visibly changing the envelope through a before/after view.
3. Design B's L-shape. Fall back to a straight slab.
4. The pre-baked site fallback. Keep the live Overpass fetch with a cache.

Never cut: real-outline accuracy, a real site, live updates, a public link, or submitting on time.

## Sleep
At least 5 h between CP2 and CP3, or between CP4 and CP5. Being tired breaks geometry; plan for sleep.
