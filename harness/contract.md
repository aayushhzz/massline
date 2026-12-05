# Contract

goal: Ship a browser tool that, for a drawn plot in one Bangkok zone, shows the applicable rules, the 3D allowed envelope among real buildings, and 2+ concept designs with pass/fail checklists, live-updating, publicly deployed before Mon 7 Dec 2026 18:44 IST.
output: Public live link + repo + docs/RULES.md, docs/DECISIONS.md (feed the one-pager Aayush writes himself).

scope:
- src/**
- e2e/**
- public/**
- docs/**
- index.html
- vite.config.ts
- tsconfig.json
- package.json
- harness/PROGRESS.md
- harness/HARNESS-LOG.md
- harness/PROPOSALS.md
- AGENTS.md

never:
- .access_key
- start_response.json
- harness/walls.json
- harness/hooks/**
- harness/IMPROVE.md
- harness/traces/**
- .claude/settings.json

done_when:
- [ ] A1 rules table matches RULES.md and every rule is cited (test: src/rules/table.test.ts)
- [ ] A2 setbacks follow concave plot outline (test: src/geometry/footprint.test.ts "concave L plot")
- [ ] A3 every rule changes the envelope on the test plot (test: src/geometry/envelope.test.ts "each rule matters")
- [ ] A4 road-side sky plane steps back with height (test: src/geometry/envelope.test.ts "sky plane")
- [ ] A5 GFA = sum of plates; FAR/OSR/open space computed (test: src/geometry/areas.test.ts)
- [ ] A6 both designs inside envelope and checklists correct (test: src/designs/designs.test.ts)
- [ ] A7 full recompute < 50 ms on 40-vertex plot (test: src/perf.test.ts)
- [ ] A8 live update with no reload or console errors (test: e2e/live-update.spec.ts)
- [ ] A9 invalid plot shows error, no crash (test: src/state/validate.test.ts)
- [ ] Deployed link opens logged out (test: manual, recorded in PROGRESS.md with URL + timestamp)
- [ ] Full suite green (test: harness/checks.sh)

Each task-specific test above must fail before the change and pass after it (`harness/checks.sh` must already pass before starting).

tools:
- npm test / npm run typecheck / npm run build (gates via harness/checks.sh)
- npm run dev + browser preview (manual UI checks, screenshots)
- WebSearch / WebFetch on network_allow hosts (CP1 research)
- git (commit per unit; push needs approval)

retry_cap: 2
budget_minutes: 120
budget_tokens: 400000
escalation: Aayush (in chat)
