import { createInitialSeedState } from '../data/seedData';
import type { GeminiReasoningBrief } from './agentEngine';
import type {
  BlockedRoad,
  FleetVehicle,
  ReliefSwarmState,
  SimulationInput,
  Warehouse,
} from '../types/logistics';
import { getRemainingStock } from './inventoryService';

const LOCAL_STORAGE_KEY = 'reliefswarm_ai_state_v1';

let persistEpoch = 0;
let activeSaveAbort: AbortController | null = null;
let persistChain: Promise<void> = Promise.resolve();

export function getPersistEpoch(): number {
  return persistEpoch;
}

export async function loadOperationalState(): Promise<ReliefSwarmState> {
  const loadEpoch = persistEpoch;
  try {
    const res = await fetch('/api/state');
    if (res.ok) {
      const data = (await res.json()) as ReliefSwarmState;
      if (loadEpoch === persistEpoch) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
        } catch {
          // Ignore storage quota errors
        }
      }
      return data;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ReliefSwarmState;
    }
  } catch {
    // Ignore parse errors
  }

  return createInitialSeedState();
}

export async function saveOperationalState(
  state: ReliefSwarmState,
  expectedEpoch: number = persistEpoch
): Promise<void> {
  if (expectedEpoch !== persistEpoch) return;

  const payload = JSON.stringify(state);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, payload);
  } catch {
    // Ignore storage quota errors
  }

  persistChain = persistChain
    .catch(() => {})
    .then(async () => {
      if (expectedEpoch !== persistEpoch) return;
      const controller = new AbortController();
      activeSaveAbort = controller;
      try {
        await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: payload,
        });
      } catch {
        // Ignore aborts on reset or offline static mode; localStorage remains synced
      } finally {
        if (activeSaveAbort === controller) {
          activeSaveAbort = null;
        }
      }
    });

  return persistChain;
}

export async function resetOperationalState(): Promise<ReliefSwarmState> {
  persistEpoch += 1;
  const resetEpoch = persistEpoch;
  if (activeSaveAbort) {
    activeSaveAbort.abort();
    activeSaveAbort = null;
  }

  const seed = createInitialSeedState();
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // Ignore storage quota errors
  }

  try {
    const res = await fetch('/api/state/reset', { method: 'POST' });
    if (res.ok) {
      const fresh = (await res.json()) as ReliefSwarmState;
      if (resetEpoch === persistEpoch) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fresh));
        } catch {
          // Ignore storage quota errors
        }
      }
      return fresh;
    }
  } catch {
    // Fallback below
  }
  return seed;
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  geminiConfigured: boolean;
}> {
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = (await res.json()) as { ok: boolean; geminiConfigured: boolean };
      return data;
    }
  } catch {
    // Ignore
  }
  return { ok: false, geminiConfigured: false };
}

export async function requestGeminiReasoning(params: {
  simulationInput: SimulationInput;
  warehouses: Warehouse[];
  availableVehicles: FleetVehicle[];
  blockedRoads: BlockedRoad[];
  sharedContext?: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  brief?: GeminiReasoningBrief;
  modelName?: string;
  error?: string;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('/api/ai/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        simulationInput: params.simulationInput,
        warehouseSummary: params.warehouses.map((w) => ({
          id: w.id,
          name: w.name,
          remaining: getRemainingStock(w),
          status: w.operationalStatus,
        })),
        availableVehicles: params.availableVehicles.map((v) => ({
          id: v.id,
          callsign: v.callsign,
          type: v.type,
          capacityTons: v.capacityTons,
          fuelPercent: v.fuelPercent,
        })),
        blockedRoads: params.blockedRoads.map((b) => ({
          id: b.id,
          name: b.name,
          reason: b.reason,
        })),
        sharedContext: params.sharedContext,
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      brief?: GeminiReasoningBrief;
      modelName?: string;
      error?: string;
    };

    if (!res.ok || !data.ok || !data.brief?.orchestratorSummary) {
      return {
        ok: false,
        error: data.error || `Gemini orchestrate HTTP ${res.status}`,
      };
    }
    return data;
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Gemini orchestration timed out after 10s; using deterministic rule-based fallback.'
        : err instanceof Error
          ? err.message
          : 'Network error calling Gemini endpoint.';
    return {
      ok: false,
      error: msg,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
