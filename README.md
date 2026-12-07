# Massline

**Interactive 3D Bangkok zoning envelope and concept-massing studio (Zone ย.9).**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-f09d51?style=flat-square&logo=cloudflare)](https://massline.aayushacc5.workers.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)](vite.config.ts)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-6-396cb2?style=flat-square)](https://maplibre.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)

**[Launch Live Demo → https://massline.aayushacc5.workers.dev/](https://massline.aayushacc5.workers.dev/)**

---

## Overview

Massline lets a developer, analyst, or architect draw any simple polygon plot in Bangkok's **Zone ย.9 (High-Density Residential)** and immediately inspect:

1. **The 3D legal building envelope** computed in metres (UTM Zone 47N / EPSG:32647) by subtracting per-edge setback strips and stepping back along the road-side sky plane.
2. **Two concept massing designs** generated inside the envelope — **Design A (Tower on podium)** and **Design B (Slab along longest road edge)** — with floor counts, GFA, FAR, open space, and per-rule pass/fail checklists.
3. **Real Bangkok urban context** rendered in a unified MapLibre GL + Three.js PBR scene with offline Bangkok vector tiles, baked OSM buildings/roads/BTS Skytrain viaduct, look modes (`Cinematic + Ink`, `Cinematic`, `Line Art`), and a continuous 24-hour simulated city clock.

Every edit (dragging a vertex, translating/scaling the plot, toggling road edges, changing road width, switching building type, or toggling individual zoning rules) recomputes the envelope, designs, and checklists live with zero page reload.

## Key Capabilities

- **True concave-plot setbacks** — subtracts per-edge segment-distance setback strips (rectangle + corner discs) via `polygon-clipping`, rather than naive polygon offsetting, so reflex corners on L-shaped and irregular plots remain exact.
- **Cited Bangkok zoning engine** — statutory values live in [`src/rules/table.ts`](src/rules/table.ts) and are cross-checked by automated tests against [`sources/rules.md`](sources/rules.md) (Bangkok Comprehensive Plan B.E. 2556, Ministerial Regulation No. 55 B.E. 2543, Ministerial Regulation No. 33 B.E. 2535).
- **Interactive rule toggles** — disable FAR, height cap, road setback, sky plane, or side/rear setbacks individually to see how each constraint shapes the 3D volume.
- **Two live concept designs + checklists** — generates Design A and Design B floor-by-floor inside the envelope and reconciles GFA, FAR, OSR/open space, height, and containment.
- **Offline-first 3D Bangkok context** — ships pre-baked Bangkok vector tiles (`public/tiles/`) and an OSM site fallback (`public/site-fallback.geojson`) so the 3D city loads with zero API keys and zero external runtime dependencies.

## Modelled Rules (Zone ย.9)

All rule constants are defined in [`src/rules/table.ts`](src/rules/table.ts). Statutory rules are verified against Thai source texts in [`sources/`](sources/); non-statutory design defaults are explicitly labelled as assumed.

| Rule | Value | Status | Reference |
|---|---|---|---|
| Floor Area Ratio (FAR) | `≤ 7 : 1` | Verified | `P01` — BMA Plan 2556 ข้อ ๑๖(๑) |
| Open Space Ratio (OSR) | `≥ 4.5%` of total GFA | Verified | `P02/P03` — BMA Plan 2556 ข้อ ๑๖(๒) |
| Side / rear setback (openings) | `2 m` (≤ 9 m), `3 m` (9–23 m), `6 m` (≥ 23 m) | Verified | `S01–S03` — MR 55 §50, MR 33 ข้อ ๔ |
| Side / rear setback (office solid wall) | `0.5 m` (≤ 15 m) | Design call | `sources/rules.md` §5.2, [`docs/DECISIONS.md`](docs/DECISIONS.md) |
| Road setback (listed building > 8 m) | `6 m` from centreline (ROW < 10 m), `0.1 × W` (10–20 m), `2 m` (> 20 m), `6 m` (≥ 23 m) | Verified | `F02–F05` — MR 55 §41, MR 33 ข้อ ๔ |
| Road-side sky plane | `H ≤ 2 × (W + d)` (`d ≥ H/2 − W`) | Verified | `K01` — MR 55 §44 |
| Height search cap | `80 m` | Assumed default | No statutory cap in ย.9 |
| Floor-to-floor height | `3.2 m` | Assumed default | Design default |

Out-of-scope items (FAR bonuses, fire-code egress, EIA, airport height limits, heritage zones, multi-zone plots, plots with holes) are documented in [`docs/SPEC.md`](docs/SPEC.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Architecture

```mermaid
flowchart LR
  UI["UI Shell\nsrc/main.ts · src/ui/"] --> State["Plot State & Validation\nsrc/state/"]
  State --> Geo["Metric Geometry (UTM 47N)\nsrc/geometry/"]
  Rules["Cited Rules Table\nsrc/rules/table.ts"] --> Env["Envelope & Mesh Engine\nsrc/envelope/"]
  Geo --> Env
  Env --> Designs["Concept Designs A/B\nsrc/designs/"]
  Site["Offline Tiles & OSM Site\nsrc/site/ · public/"] --> Map3D["MapLibre + Three.js PBR\nsrc/map/"]
  Env --> Map3D
  Designs --> Map3D
```

### Directory Structure

```text
.
├── index.html                  # App entry HTML shell
├── public/
│   ├── site-fallback.geojson   # Pre-baked Bangkok OSM site context
│   └── tiles/                  # Offline Bangkok vector tiles (z8–z14)
├── src/
│   ├── main.ts                 # App orchestrator (map, camera, plot interactions)
│   ├── styles.css              # Studio dark UI and responsive layout styles
│   ├── rules/                  # Statutory & assumed rule constants + citation tests
│   ├── geometry/               # UTM 47N projection, shoelace area, concave setbacks, clipping
│   ├── envelope/               # Per-floor envelope solver and ear-clipping prism mesher
│   ├── designs/                # Concept Design A (tower-podium) & B (slab) + checklists
│   ├── state/                  # Immutable plot editing model & polygon validation
│   ├── site/                   # Overpass query/parser, offline fallback loader, road matcher
│   ├── map/                    # MapLibre layers, Three.js PBR city, textures, time-of-day, BTS viaduct
│   └── ui/                     # Floating live city clock and studio sidebar panel
├── e2e/                        # Playwright end-to-end browser tests
├── docs/                       # SPEC.md, RULES.md, DECISIONS.md, CHECKPOINTS.md
├── sources/                    # Official Thai regulation texts and verified rules.md
└── wrangler.jsonc              # Cloudflare Workers static assets configuration
```

## Getting Started

### Prerequisites

- **Node.js 22+** and **npm**

### Installation

```bash
git clone https://github.com/aayushhzz/massline.git
cd massline
npm ci
```

### Local Development

```bash
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`). No API keys or environment variables are required for local development.

**Tip:** Append `?example=1` to auto-load the example Sukhumvit plot, or `?time=sunset` / `?time=19:30` to start at a specific simulated time of day.

### Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server with HMR |
| `npm run build` | Build production assets into `dist/` |
| `npm run preview` | Build and preview locally via Cloudflare Wrangler |
| `npm test` | Run the Vitest unit test suite |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run test:e2e` | Run Playwright E2E tests against a running dev server |
| `npm run deploy` | Build and deploy to Cloudflare Workers |

### Running End-to-End Tests

Playwright E2E tests expect a running Vite dev server (default `http://localhost:5174`, configurable via `E2E_BASE_URL`):

```bash
# Terminal 1
npx vite --port 5174

# Terminal 2
npm run test:e2e
```

## Environment Variables

Local development and unit tests require **no environment variables**. Optional variables for E2E testing and CI deployment are documented in [`.env.example`](.env.example):

- `E2E_BASE_URL` — Base URL for Playwright tests (defaults to `http://localhost:5174`).
- `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID` — Required in GitHub Actions secrets for automated Cloudflare Workers deployment (`.github/workflows/deploy.yml`).

## Deployment

Massline is deployed as a static Cloudflare Workers Assets application configured in [`wrangler.jsonc`](wrangler.jsonc):

- **Automated CI/CD:** Pushes to `main` trigger [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which runs unit tests, typechecks, builds `dist/`, and deploys via `cloudflare/wrangler-action`.
- **Manual deploy:** Authenticate with `npx wrangler login` and run `npm run deploy`.

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md) — Product specification, scope, and acceptance criteria
- [`docs/RULES.md`](docs/RULES.md) & [`sources/rules.md`](sources/rules.md) — Verified Bangkok zoning rules and Thai statutory citations
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — Architectural and legal interpretation decision log
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Development workflow and contribution guidelines
- [`SECURITY.md`](SECURITY.md) — Security reporting policy

## License

No open-source license has been selected for this repository yet. All rights are reserved by the author until a `LICENSE` file is added.
