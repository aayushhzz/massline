# Contributing to Massline

Thank you for your interest in contributing to Massline.

## Development Setup

```bash
npm ci
npm run dev
```

## Engineering Conventions

- **Metric geometry only:** Compute all areas, distances, and setbacks in metres (UTM Zone 47N / EPSG:32647). Never compute geometry in lon/lat degrees.
- **Single source of truth for rules:** Define statutory and assumed rule constants only in `src/rules/table.ts`, with citations matching `sources/rules.md`.
- **Pure rule & geometry functions:** Keep zoning calculations and polygon operations pure and covered by hand-computed unit tests.
- **Document legal/design calls:** Record any ambiguous regulatory reading or scope decision in `docs/DECISIONS.md`.
- **Strict TypeScript:** Code must pass `npm run typecheck` with `strict`, `noUnusedLocals`, and `noUnusedParameters` enabled.

## Before Opening a Pull Request

Run all checks locally:

```bash
npm test
npm run typecheck
npm run build
```

If you modified map interactions, UI controls, or 3D rendering, also run the Playwright E2E suite (`npm run test:e2e`) against a local dev server.
