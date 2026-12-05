# AGENTS.md

Bangkok Plot Envelope: General Machines 48h assignment. Deadline Mon 7 Dec 2026 18:44 IST.

## Harness

### Start here
1. Read `harness/contract.md`, `harness/PROGRESS.md`, and `docs/CHECKPOINTS.md` (which checkpoint are we in?).
2. At run start, read `harness/IMPROVE.md` and follow it if any trace in `harness/traces/` has a `failure` or `escalate` event.
3. Work only inside the contract scope. One unit = one acceptance item (A1–A9) or one checkpoint task.

### Layout
- Spec: `docs/SPEC.md` | Rules + citations: `docs/RULES.md` | Calls made: `docs/DECISIONS.md` | Plan: `docs/CHECKPOINTS.md`
- Code: `src/rules/` (rule table, pure fns), `src/geometry/` (projection, footprint, envelope, areas), `src/designs/`, `src/state/`, `src/map/`, `src/ui/`
- Harness: `harness/contract.md`, `harness/PROGRESS.md`, `harness/checks.sh`, `harness/walls.json`, `harness/IMPROVE.md`, `harness/traces/`, `harness/HARNESS-LOG.md`, `harness/PROPOSALS.md`

### Project rules
- Geometry in metres in a local projection. Never compute area/distance in degrees.
- Rule values only in `src/rules/table.ts`, each with a citation that matches `docs/RULES.md`. No magic numbers elsewhere.
- Every rule is a pure function with a hand-computed test case.
- Uncertain legal reading: pick one, write it in `docs/DECISIONS.md`, move on. The client answers no questions.
- The one-pager and setup answers are Aayush's own writing. Never draft them.
- Never read `.access_key` or `start_response.json`.

### Never touch
- `.access_key`, `start_response.json`
- `harness/walls.json`, `harness/hooks/**`, `.claude/settings.json`, `harness/IMPROVE.md`, `harness/traces/**`, `harness/status.json`
- `harness/checks.sh` gate lines (add only; never edit or delete)
- `harness/HARNESS-LOG.md` rows (append only)

### Commands
- Run all gates: `RUN_ID=<id> UNIT=<unit> TRACE_FILE=harness/traces/<id>.jsonl bash harness/checks.sh` (after every finished unit; commit after every green unit)
- Dev: `npm run dev`. Tests: `npm test`.

### Stop rules
- Do not edit `harness/walls.json`. Propose changes in `harness/PROPOSALS.md`.
- Do not edit a gate to pass it.
- Stop at the retry cap (2 per unit) or budget (120 minutes or 400000 tokens), or on the same error twice. Write state to `harness/PROGRESS.md`, notify Aayush, and stop (runner hooks emit `escalate`).
- Irreversible actions require human approval: deploy, delete, migrate, send, publish, force-push, submit_application.
- Commit after each completed unit. Message: `unit <id>: <summary>`.
- Record every decision, dead end, and blocker in `harness/PROGRESS.md`.
- Never declare done unless every `done_when` item is checked and `harness/checks.sh` is green.
- Past a checkpoint by >2h: cut scope per `docs/CHECKPOINTS.md`, never the deadline.
