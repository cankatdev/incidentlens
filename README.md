# IncidentLens

https://github.com/user-attachments/assets/6be291bb-e7ec-4500-aa49-cb934a1af487

**An interactive cloud incident simulator.** Pick a failure scenario, trigger it, and watch the degradation spread across a service dependency map in real time. While it spreads, IncidentLens ranks likely root causes from the metrics alone. When the run ends, it generates a structured postmortem.

![IncidentLens overview during a database connection pool incident](docs/overview.png)

> [!NOTE]
> **All data is simulated.** The services, metrics, incidents and reports are produced by a deterministic engine running in your browser. IncidentLens does not connect to, monitor or change any real system, and it makes no network requests at runtime.

## Table of Contents

- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Testing](#testing)
- [Limitations](#limitations)

## What it does

- **Service map.** Six services (Gateway, Auth, API, Cache, Queue, Database) and their dependencies, drawn as an interactive graph. Each node shows status, p95 latency and error rate. Impacted edges animate; you can drag nodes, zoom, and click a service for details.
- **Failure scenarios.** Three built-in scenarios: *Database connection pool exhausted*, *Cache outage* and *Bad deployment*. Each one injects a fault into one service.
- **Live propagation.** The fault ramps up and travels upstream along the dependency graph, one hop per simulated minute. The KPIs, top bar status, map and charts all update together.
- **Root cause ranking.** Starting from the services that look unhealthy, the analysis walks the graph towards their dependencies and scores each candidate. It shows a ranked list with an explanation and a suggested fix for each. It sees only observed metrics, never which service the scenario broke, and the panel shows whether its top answer matches the injected fault.
- **Live charts.** Gateway p95 latency, error rate and availability, with SLO lines and the incident window marked.
- **Postmortem.** After a run completes, a report is generated from its timeline using templates: summary, impact, timeline, root cause with propagation path and contributing factors, and prioritised action items. You can copy or download it as Markdown.

## Quick start

Requires Node.js 20.19+ or 22.12+ (developed on Node 22).

```bash
npm install
npm run dev        # http://localhost:5173
```

Then open **Scenarios**, press **Run scenario**, and watch the overview. After about 12 seconds the run completes and the **Postmortem** tab has a report.

No environment variables are needed. `.env.example` only contains unused placeholders.

### Scripts

| Command           | What it does                                     |
| ----------------- | ------------------------------------------------ |
| `npm run dev`     | Start the Vite dev server with hot reload        |
| `npm run build`   | Type-check (`tsc -b`) and build to `dist/`       |
| `npm run preview` | Serve the production build locally               |
| `npm test`        | Run the Vitest unit tests once                   |
| `npm run lint`    | Lint with oxlint                                 |

## Tech stack

| Area          | Choice                                                           |
| ------------- | ---------------------------------------------------------------- |
| UI            | React 19, TypeScript 7                                           |
| Build         | Vite 8 (Rolldown), with React, React Flow and charts split into separate vendor chunks |
| Styling       | Tailwind CSS 4, with theme tokens in `src/index.css`             |
| Service map   | React Flow (`@xyflow/react` 13) with custom nodes                |
| Charts        | Recharts 3                                                       |
| Tests         | Vitest 5                                                         |
| Lint          | oxlint                                                           |

There is no backend, router library or state library. Navigation is a small hash router (`#/overview`, `#/scenarios`, `#/postmortem`), and state lives in one React context.

## Architecture

The core logic is plain TypeScript with no React or browser dependencies, so it is easy to test and reason about. The UI is a thin layer that plays back the engine's output.

```mermaid
flowchart LR
  subgraph Data
    JSON[services.json<br/>services + dependencies]
  end
  subgraph Engine["src/engine (pure TS)"]
    SIM[simulate<br/>fault + propagation]
    RANK[rankRootCauses<br/>+ explain / suggestFix]
  end
  subgraph Report["src/postmortem (pure TS)"]
    PM[generatePostmortem<br/>templates → report]
    MD[postmortemToMarkdown]
  end
  subgraph UI["React UI"]
    CTX[SimulationContext<br/>playback, current frame]
    OV[Overview<br/>map · KPIs · charts · RCA]
    SC[Scenarios]
    PMP[Postmortem page]
  end
  JSON --> SIM --> CTX
  CTX --> OV
  CTX --> SC
  CTX -- completed run --> PMP
  OV -- current frame --> RANK
  PMP --> PM --> MD
  PM --> RANK
```

### Project layout

```
src/
  data/          services.json and its typed, validated loader (serviceGraph.ts)
  engine/        simulation, scenarios, root cause ranking, explanations (+ tests)
  postmortem/    report generator, text templates, Markdown export (+ tests)
  simulation/    React context that plays a run back tick by tick; timing and chart config
  pages/         Overview, Scenarios, Postmortem
  components/    TopBar, KPI cards, service map, RCA panel, live charts
  lib/           hash router, status colours and formatting
```

### Data model

[`src/data/services.json`](src/data/services.json) holds each service's healthy **baseline** (p95 latency, error rate) and the dependency edges. An edge is `source → target` with a `type` of `calls` or `writes`, and can be marked `"critical": false` when the caller has a fallback (the API's cache). An optional `lane` sets a service's row on the map; columns are derived from dependency depth. The JSON is validated when it loads, so a typo fails loudly instead of rendering a broken graph.

### Simulation engine

`simulate(topology, scenario, { ticks, faultStartTick, noise, seed })` returns one frame per tick with every service's latency, error rate and status. One tick is one simulated minute.

- The **failing service** gets the scenario's fault (extra latency and error rate), ramping linearly to full strength over `rampTicks`.
- Every other service's metrics are its baseline plus the weighted **excess** of its dependencies *from the previous tick*. That one-tick lag is what makes the failure visibly travel upstream, one hop per minute. Nothing ever propagates downstream.
- Weights reflect the edge: `calls` passes on all latency and 90% of errors, `writes` passes on less, and a non-critical edge leaks latency but absorbs most errors.
- A service is **affected** when its latency rises by at least 1.5× *and* 100 ms, or its error rate rises by 1 point.
- Output is **deterministic**: the same input always gives the same frames. Optional measurement noise comes from a seeded PRNG and is added after statuses are decided, so statuses never flicker.

### Root cause ranking

`rankRootCauses(topology, observedMetrics)` deliberately ignores the simulator's statuses and works from metrics alone:

1. **Affected services** are those whose metrics cross the impact thresholds.
2. **Candidates** are found by walking backwards from every affected service through what it depends on.
3. Each candidate gets an **anomaly** score in [0, 1) from its latency and error increase. Then the part its own dependencies can explain is subtracted, which leaves the **unexplained** anomaly.
4. **Score** = unexplained × (0.5 + 0.5 × coverage), where coverage is the share of affected services that depend on the candidate. Scores are normalised into confidences.

`explainCandidate` and `suggestFix` turn a candidate into a sentence and a playbook-based next step. The tests check that the injected fault ranks first at every tick of every scenario, with noise.

### Postmortem generation

`generatePostmortem` takes a completed run and fills report templates (`src/postmortem/templates.ts`). It contains no free-text generation and makes no external API calls. It derives:

- **Impact:** user-impact duration, peak latency, lowest availability, estimated failed requests, minutes over SLO, and time to impact, detection and identification.
- **Timeline:** fault, each service degrading, SLO breaches, alert, root cause identified, peak.
- **Root cause:** the ranked top candidate, the shortest propagation path to the Gateway, and contributing factors read from the topology and the run.
- **Action items:** a P1 fix, plus detection and prevention items from templates keyed by the failing service's kind, plus items for gaps the run exposed (for example, a missing circuit breaker on the first hop).

### UI playback

`SimulationContext` runs the engine once per scenario. It shows 10 healthy minutes of history, and on **Trigger incident** advances one tick every 600 ms through 20 simulated minutes. Every view reads the current frame, so they cannot disagree. When a run completes, it is kept for the Postmortem page until the next run completes.

## Testing

```bash
npm test
```

65 unit tests cover the engine (fault ramp, upstream-only propagation, hop timing, edge weights, determinism, input validation), the root cause ranking (candidate selection, scoring, explanations and fixes) and the postmortem generator (timeline order, impact figures, path, factors, action items, Markdown output). The UI was checked manually and with headless Chrome at phone, tablet and desktop widths.

## Limitations

- The model is intentionally simple: fixed weights, linear ramps, no recovery, retries, load shifting or autoscaling.
- The topology and the three scenarios are built in; changing them means editing `services.json` and `src/engine/scenarios.ts`.
- Reports are templates filled with simulated data. Treat them as drafts that show the structure of a postmortem, not as analysis of a real incident.
