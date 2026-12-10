# ReliefSwarm AI — System & Multi-Agent Architecture

## 1. End-to-End System Architecture

ReliefSwarm AI follows a modular client-server architecture designed to guarantee **single-source-of-truth state synchronization** across all ten UI modules:

- **State Layer (`src/context/SwarmContext.tsx`)**: Holds live incidents, warehouses, fleet vehicles, missions, blocked roads, execution logs, inter-agent messages, orchestration traces, and analytics history. Every state-mutating action (`createIncident`, `addStock`, `allocateStock`, `assignVehicle`, `changeMissionStatus`, `advanceFleetTick`, and simulation stages) updates `stateRef.current` synchronously and triggers `saveOperationalState()`.
- **Concurrency & Persistence Layer (`src/services/apiClient.ts`)**:
  - Persists operational snapshots to the Express backend (`PUT /api/state` -> `data/reliefswarm-state.json`) and mirrors state in `localStorage` (`reliefswarm_ai_state_v1`) for offline resilience.
  - Uses monotonic `persistEpoch` counters, request serialization (`persistChain`), and `AbortController` cancellation so resetting the scenario immediately invalidates stale in-flight saves.
- **Server Layer (`server.ts`)**:
  - Serves REST endpoints (`/api/health`, `/api/state`, `/api/state/reset`, `/api/ai/orchestrate`).
  - Runs Vite middleware in development (`tsx server.ts`) with `allowedHosts: true` and `trust proxy`, or serves static `dist/` assets when `NODE_ENV=production`.

---

## 2. Multi-Agent Coordination Pipeline

When an emergency simulation runs, the **Central AI Orchestrator** manages a deterministic **shared emergency incident context** (`MutableSharedEmergencyContext` in `src/services/agentEngine.ts`) across five specialist agents in strict sequence:

```text
Emergency Input
   │
   ▼
[1] Disaster Monitoring Agent (disaster-monitor)
   │  Outputs: incidentReport (urgency score 0-100, priority P1-P4, resource demand)
   ▼
[2] Supply Intelligence Agent (supply-intel)
   │  Outputs: supplyAssessment (selected depot, remaining stock check, shortages, reservation)
   ▼
[3] Route Optimization Agent (route-optimizer)
   │  Outputs: routeAnalysis (roadblock intersections, risk score, safest corridor)
   ▼
[4] Fleet Coordination Agent (fleet-coord)
   │  Outputs: fleetAssignment (capacity match, conflict check, vehicle lock)
   ▼
[5] Mission Planning Agent (mission-planner)
   │  Outputs: missionPlan (consolidated ReliefMission + explainable DecisionFactors)
   ▼
[6] Central AI Orchestrator (central-orchestrator)
   │  Synthesizes final brief (Gemini API if available, else rule-based fallback)
   ▼
Synchronized State Commit + Inter-Agent Bus Messages + Decision Rationale
```

### Specialist Agent Responsibilities

| Agent | Module ID | Core Logic & Safeguards |
| :--- | :--- | :--- |
| **Disaster Monitoring Agent** | `disaster-monitor` | Computes normalized location coordinates (`resolveLocationCoordinates`), assigns urgency score (`Low` 45, `Moderate` 64, `High` 82, `Critical` 96 + population factor), maps severity to mission priority (`P1`–`P4`), and creates the `EmergencyIncident` record. |
| **Supply Intelligence Agent** | `supply-intel` | Inspects all `Operational` and `Constrained` depots (`Offline` excluded), scores each by unreserved supply coverage and Haversine distance, prevents over-allocation (`allocateWarehouseStock` caps reservations at `availableStock - reservedStock`), and flags remaining shortages. |
| **Route Optimization Agent** | `route-optimizer` | Evaluates direct vs inland bypass waypoints against active `blockedRoads` using `routeIntersectsBlockedSegment` (`geoUtils.ts`), computes risk (`0–100`) and safety (`100 - risk`) scores plus travel duration, and selects the safest feasible corridor. |
| **Fleet Coordination Agent** | `fleet-coord` | Filters vehicles via `isVehicleAvailableForMission` (must be `Available` with no active non-delivered mission lock), checks unit/tonnage capacity fit, selects the optimal vehicle, and locks `assignedMissionId` to eliminate double-booking. |
| **Mission Planning Agent** | `mission-planner` | Combines outputs from all four upstream agents into a structured `ReliefMission` with cargo breakdown, route waypoints, timeline events, and five scored `DecisionFactor` cards. |
| **Central AI Orchestrator** | `central-orchestrator` | Publishes the `OrchestrationTrace`, updates agent statuses (`Idle` → `Analyzing` → `Completed`), posts inter-agent handoff messages on the Communication Bus, and appends analytics points. |

---

## 3. Actual Gemini API vs. Simulated / Rule-Based Logic

To ensure hackathon transparency and reliability:

### Real Gemini API Integration (Live AI)

- **Location**: Server-side endpoint `POST /api/ai/orchestrate` in `server.ts`, called by `requestGeminiReasoning()` in `src/services/apiClient.ts`.
- **SDK & Model**: Official `@google/genai` TypeScript SDK calling `gemini-4-hydrogen` with structured JSON output (`responseSchema`).
- **Scope**: Receives real-time application context (incident input, remaining warehouse reserves, idle fleet units, active road blockages, and upstream specialist context snapshots) and generates domain-specific executive explanations (`priorityReason`, `warehouseReason`, `allocationReason`, `routeReason`, `fleetReason`, `missionPlanReason`, `orchestratorSummary`) under an 8.5s latency budget.
- **Attribution**: Missions and Decision Intelligence cards explicitly label their `reasoningSource` as **`gemini-4-hydrogen`** when live API reasoning succeeded, or **`rule-based-fallback`** when running deterministically.

### Simulated / Deterministic Agent & Operations Behavior

- **Operational Allocations, Routing, & Fleet Locks**: All inventory arithmetic (`allocateWarehouseStock`, `commitDeliveredStock`), roadblock intersection math (`routeIntersectsBlockedSegment`), vehicle capacity checks, and conflict locks are **deterministic TypeScript engines**—meaning core safety constraints never rely on probabilistic LLM output.
- **Geospatial Telemetry & Scenario Data**: All coordinates, roadblock clearance ETAs, vehicle transit progress increments (`stepFleetSimulation`), hospital occupancy counts, and supply stocks represent **simulated emergency scenario state**, not live GPS feeds or external civil-defense APIs.
- **Fallback Behavior**: If `GEMINI_API_KEY` is unconfigured, invalid, timed out, or toggled off in Simulation Lab, the Central Orchestrator automatically falls back to deterministic rule-based narrative generation with zero workflow interruption.
