# ReliefSwarm AI

**Autonomous Emergency Response & Supply Chain Logistics Swarm**

ReliefSwarm AI is a full-stack emergency logistics command platform that coordinates multi-agent AI reasoning, warehouse inventory management, hazard-aware route evaluation, conflict-free fleet dispatch, and live geospatial tracking across disaster response operations.

> **Simulation Notice:** All disaster incidents, shelters, road blockages, warehouse inventories, vehicle positions, and relief missions bundled in the demonstration dataset (Nagapattinam District, Tamil Nadu, India) are **simulated** for software demonstration and testing. No real-world vehicles, hospitals, or physical relief supplies are connected or dispatched.

---

## Problem Statement

During rapid-onset coastal floods and regional disasters, emergency operations teams must simultaneously triage incoming distress reports, verify warehouse stock across regional depots without double-booking reserves, identify passable corridors around submerged roads, match constrained transport vehicles without conflicting assignments, and audit why dispatch choices were made. Fragmented spreadsheets and disconnected tracking views slow down response time and create costly allocation errors.

## Proposed Solution

ReliefSwarm AI unifies ten synchronized operational views around a single shared operational state and an interactive 6-node **Multi-Agent Swarm** (a Central AI Orchestrator coordinating five specialist agents). Every simulation step, manual dispatch, fleet transit advance, and inventory adjustment updates all dashboards, maps, charts, and audit logs in lockstep.

---

## Key Features

1. **Emergency Operations Command Center**: Live operational KPIs (`Active Emergencies`, `Affected Population`, `Available Supplies`, `Active Vehicles`, `Pending Requests`, `Completed Deliveries`), prioritized emergency alerts, live agent feed, throughput charts, and a responsive mission table/card view.
2. **Disaster Intelligence**: Create, filter, and update regional hazard incidents (`Critical`, `High`, `Moderate`, `Low`) across disaster types (`Flood`, `Earthquake`, `Cyclone`, `Landslide`, `Supply Disruption`).
3. **Live Geospatial Operations Map**: Interactive Leaflet / OpenStreetMap view plotting disaster impact zones, blocked corridors, hospitals/shelters, regional depots, delivery routes, and vehicle positions with zoom/reset, layer toggles, route selection, step transit, and auto-transit controls.
4. **AI Agent Network**: Interactive inspection of the Central AI Orchestrator and five specialist agents (`Disaster Monitoring`, `Supply Intelligence`, `Route Optimization`, `Fleet Coordination`, `Mission Planning`), agent-to-agent handoff bus, shared emergency context packets, and execution logs.
5. **Emergency Simulation Lab**: Eight-stage interactive emergency simulator (`Start`, `Pause`, `Resume`, `Step Next Agent`, `Reset`) with Nagapattinam sector presets, custom disaster inputs, and optional server-side Gemini AI reasoning.
6. **Supply Intelligence**: Regional depot stock tracking (`Available`, `Reserved`, `Remaining`) with automated low-stock alerts, stock replenishment, hub editing, and strict anti-over-allocation validation.
7. **Fleet Operations**: Vehicle readiness, capacity/fuel telemetry, active mission assignment locking (preventing double-booking), manual status controls, and simulated transit stepping.
8. **Relief Mission Control**: Full mission lifecycle orchestration (`Pending` → `Approved` → `Assigned` → `In Transit` → `Delivered`), vehicle assignment, cargo breakdown, and timestamped delivery timelines.
9. **Decision Intelligence**: Explainable breakdown of mission priority, depot selection, supply coverage, route safety, and fleet rationale with confidence scores and reasoning source attribution (`gemini-4-hydrogen` vs deterministic fallback).
10. **Operational Analytics**: Real-time charts tracking supply throughput, incident severity breakdown, warehouse utilization, and mission completion trends.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts
- **Geospatial Mapping**: Leaflet + OpenStreetMap tiles
- **Backend & Persistence**: Node.js (v22+), Express (`server.ts`), JSON state persistence (`data/reliefswarm-state.json`) + browser `localStorage` fallback
- **AI Integration**: `@google/genai` SDK (server-side proxy endpoint `/api/ai/orchestrate` using `gemini-4-hydrogen`)
- **Testing & Quality**: Node native test runner (`node:test` via `tsx --test`), TypeScript (`tsc --noEmit`)

---

## System Architecture

```text
+-------------------------------------------------------------------------+
|                    React 19 SPA (src/pages/*, src/App.tsx)              |
|  Command Center | Map | Agents | Sim Lab | Supply | Fleet | Missions    |
+------------------------------------+------------------------------------+
                                     |
                           SwarmContext (Shared State)
                         + Epoch-guarded apiClient.ts
                                     |
                    HTTP (/api/state, /api/health, /api/ai/orchestrate)
                                     v
+-------------------------------------------------------------------------+
|                 Express Backend & Vite Middleware (server.ts)           |
|  - GET/PUT /api/state, POST /api/state/reset  -> data/reliefswarm-state  |
|  - POST /api/ai/orchestrate                   -> @google/genai (server) |
+-------------------------------------------------------------------------+
```

For a deep dive into internal data flows, concurrency guards, and agent interfaces, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Multi-Agent AI Architecture

ReliefSwarm AI executes a sequential **6-node swarm** passing a shared `MutableSharedEmergencyContext` from stage to stage:

1. **Disaster Monitoring Agent** (`disaster-monitor`) — Classifies severity, population impact, urgency score, and essential supply requirements.
2. **Supply Intelligence Agent** (`supply-intel`) — Evaluates unreserved warehouse stock, checks low-stock buffer thresholds, and reserves units without over-allocation.
3. **Route Optimization Agent** (`route-optimizer`) — Evaluates candidate corridors against active roadblocks using geometric segment-intersection checks and computes safety/risk scores.
4. **Fleet Coordination Agent** (`fleet-coord`) — Matches payload weight/unit capacity to idle vehicles and prevents conflicting mission assignments.
5. **Mission Planning Agent** (`mission-planner`) — Consolidates upstream agent packets into a prioritized relief mission (`P1`–`P4`) with explainable factors.
6. **Central AI Orchestrator** (`central-orchestrator`) — Coordinates execution, optionally invokes server-side Gemini (`POST /api/ai/orchestrate` with `gemini-4-hydrogen`) for enriched narrative synthesis, and commits trace/audit logs (falling back seamlessly to deterministic rule-based synthesis if Gemini is disabled or unavailable).

---

## Emergency Response Workflow

1. **Incident Ingestion**: New emergency telemetry enters via Simulation Lab, Command Center, or Disaster Intelligence.
2. **Multi-Agent Evaluation (Stages 1–6)**: Specialist agents analyze urgency, reserve depot inventory, score hazard-free bypass routes, lock an idle vehicle, and assemble the relief mission.
3. **Convoy Dispatch (Stage 7 / Mission Control)**: Assigned vehicle transitions `Assigned` → `In Transit` and advances along waypoints toward the affected sector.
4. **Delivery & Stock Commitment (Stage 8 / Mission Control)**: Upon reaching `Delivered` (`100%`), reserved depot inventory is permanently deducted from `availableStock` and `reservedStock`, the vehicle returns to `Available`, and the incident transitions to `Contained`.

---

## Simulation Demonstration

The bundled **Nagapattinam District Flood Emergency** dataset includes incidents `INC-101`–`INC-105` (with live surge simulation generating `INC-106`), depots `WH-01`–`WH-04`, fleet units `FLT-01`–`FLT-07`, roadblocks `BLK-01`–`BLK-04`, shelters/hospitals `HSP-01`–`SHL-03`, and missions `MSN-401`–`MSN-404` (plus simulated `MSN-405`).

See [`docs/DEMONSTRATION.md`](docs/DEMONSTRATION.md) for the complete dataset catalog and step-by-step walkthrough.

---

## Installation & Environment Setup

### Prerequisites

- **Node.js** `22.x` or later
- **npm** (included with Node.js)

### Install Dependencies

```bash
npm install
```

### Environment Variables

Copy `.env.example` to `.env` when running locally outside AI Studio if you want live Gemini reasoning:

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (server-side only) | Enables live Gemini API synthesis (`gemini-4-hydrogen`) via `/api/ai/orchestrate`. If omitted or set to `MY_GEMINI_API_KEY`, the app automatically uses deterministic rule-based fallback reasoning. |
| `APP_URL` | Optional | Public service URL when hosted behind a proxy (injected automatically in AI Studio). |
| `NODE_ENV` | Optional | Set to `production` when running `npm start` against compiled `dist/` assets. |
| `DISABLE_HMR` | Optional | Set to `true` to disable Vite HMR file watching in managed environments. |

> **Security:** Never expose `GEMINI_API_KEY` with a `VITE_` prefix or commit `.env` files. All Gemini requests run exclusively inside `server.ts`.

---

## Running Locally & Production Build

### Development Server

Starts Express + Vite middleware on port `3000`:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. On clean startup without a `data/` directory, `server.ts` automatically seeds `data/reliefswarm-state.json` with the simulated Nagapattinam scenario.

### Type Checking & Unit Tests

```bash
npm run lint
npx tsx --test src/services/logistics.test.ts
```

### Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

`npm run build` outputs the compiled SPA bundle to `dist/`, and `npm start` executes `node server.ts` serving both `/api/*` routes and static `dist/` assets on port `3000`.
