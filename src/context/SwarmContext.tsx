import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createInitialSeedState } from '../data/seedData';
import {
  finalizeOrchestrationArtifacts,
  getNextPrefixedId,
  INDIAN_FLOOD_DEMO_SCENARIO,
  resolveLocationCoordinates,
  runDisasterMonitoringAgent,
  runFleetCoordinationAgent,
  runMissionPlanningAgent,
  runRouteOptimizationAgent,
  runSupplyIntelligenceAgent,
  type GeminiReasoningBrief,
  type MutableSharedEmergencyContext,
} from '../services/agentEngine';
import {
  checkBackendHealth,
  getPersistEpoch,
  loadOperationalState,
  requestGeminiReasoning,
  resetOperationalState,
  saveOperationalState,
} from '../services/apiClient';
import {
  assignVehicleToMission,
  isVehicleAvailableForMission,
  stepFleetSimulation,
} from '../services/fleetService';
import {
  addWarehouseStock,
  allocateWarehouseStock,
  editWarehouseStock,
  getTotalUnits,
} from '../services/inventoryService';
import { transitionMissionStatus } from '../services/missionService';
import type {
  AgentId,
  AgentOrchestrationOutput,
  DisasterType,
  EmergencyIncident,
  IncidentStatus,
  MissionStatus,
  NavSectionId,
  ReliefSwarmState,
  SeverityLevel,
  SimulationInput,
  SimulationRunStatus,
  SupplyQuantities,
  VehicleStatus,
  Warehouse,
} from '../types/logistics';

export interface SimulationActivityEntry {
  id: string;
  timestamp: string;
  step: number;
  actor: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'critical';
}

interface NewIncidentPayload {
  title: string;
  locationName: string;
  disasterType: DisasterType;
  severity: SeverityLevel;
  affectedPopulation: number;
  requiredResources: SupplyQuantities;
  description: string;
}

interface ActiveSimSession {
  runId: number;
  input: SimulationInput;
  currentStep: number; // 0..8
  paused: boolean;
  previewCtx: MutableSharedEmergencyContext;
  timingMap: Partial<Record<AgentId, number>>;
  supplyEval?: ReturnType<typeof runSupplyIntelligenceAgent>;
  routeEval?: ReturnType<typeof runRouteOptimizationAgent>;
  fleetEval?: ReturnType<typeof runFleetCoordinationAgent>;
  orchestrationResult?: AgentOrchestrationOutput;
  createdMissionId?: string;
  incidentCommitted?: boolean;
  stockReserved?: boolean;
  routeEvaluated?: boolean;
  vehicleLocked?: boolean;
  missionCommitted?: boolean;
  finalized?: boolean;
  dispatched?: boolean;
  delivered?: boolean;
}

interface SwarmContextValue {
  state: ReliefSwarmState;
  loading: boolean;
  geminiConfigured: boolean;
  activeSection: NavSectionId;
  setActiveSection: (section: NavSectionId) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  selectedIncidentId: string | null;
  setSelectedIncidentId: (id: string | null) => void;
  selectedMissionId: string | null;
  setSelectedMissionId: (id: string | null) => void;
  toast: { id: string; text: string; tone: 'info' | 'success' | 'warning' | 'error' } | null;
  clearToast: () => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
  // Incident actions
  createIncident: (payload: NewIncidentPayload) => EmergencyIncident;
  updateIncidentStatus: (incidentId: string, status: IncidentStatus) => void;
  // Simulation Lab & Multi-Agent workflow (including Pause/Resume/Step/Reset)
  swarmRunning: boolean;
  activeAgentStage: { step: number; agentId: AgentId; label: string } | null;
  simStatus: SimulationRunStatus;
  simCurrentStep: number;
  simLastOutput: AgentOrchestrationOutput | null;
  simActivityFeed: SimulationActivityEntry[];
  resetCounter: number;
  resetAgentsToIdle: () => void;
  startSimulation: (input?: SimulationInput) => Promise<void>;
  pauseSimulation: () => void;
  resumeSimulation: () => Promise<void>;
  stepSimulationNext: (input?: SimulationInput) => Promise<void>;
  resetSimulation: () => Promise<void>;
  runEmergencyCampaignFromCommandCenter: () => Promise<void>;
  executeEmergencySimulation: (
    input: SimulationInput,
    onStepProgress?: (step: number, agentId: AgentId) => void
  ) => Promise<AgentOrchestrationOutput>;
  // Inventory actions
  addStock: (warehouseId: string, additions: Partial<SupplyQuantities>) => { ok: boolean; error?: string };
  editStock: (
    warehouseId: string,
    available: SupplyQuantities,
    supplierUpdates?: {
      supplierName: string;
      supplierContact: string;
      operationalStatus: Warehouse['operationalStatus'];
    }
  ) => { ok: boolean; error?: string };
  allocateStock: (warehouseId: string, allocation: SupplyQuantities) => { ok: boolean; error?: string };
  // Fleet & Mission actions
  assignVehicle: (vehicleId: string, missionId: string) => { ok: boolean; error?: string };
  changeVehicleStatus: (vehicleId: string, status: VehicleStatus) => { ok: boolean; error?: string };
  changeMissionStatus: (missionId: string, status: MissionStatus) => { ok: boolean; error?: string };
  advanceFleetTick: () => void;
  // Notifications & Reset
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  resetAllData: () => Promise<void>;
}

const SwarmContext = createContext<SwarmContextValue | null>(null);

export function SwarmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ReliefSwarmState>(() => createInitialSeedState());
  const stateRef = useRef<ReliefSwarmState>(state);

  const [loading, setLoading] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSectionId>('command-center');
  const [globalSearch, setGlobalSearch] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [toast, setToast] = useState<SwarmContextValue['toast']>(null);

  const [swarmRunning, setSwarmRunning] = useState(false);
  const swarmRunningRef = useRef(false);
  const [activeAgentStage, setActiveAgentStage] =
    useState<SwarmContextValue['activeAgentStage']>(null);
  const [simStatus, setSimStatus] = useState<SimulationRunStatus>('idle');
  const [simCurrentStep, setSimCurrentStep] = useState(0);
  const [simLastOutput, setSimLastOutput] = useState<AgentOrchestrationOutput | null>(null);
  const [simActivityFeed, setSimActivityFeed] = useState<SimulationActivityEntry[]>([]);
  const [resetCounter, setResetCounter] = useState(0);

  const simRunCounterRef = useRef(0);
  const simSessionRef = useRef<ActiveSimSession | null>(null);
  const pauseWakeRef = useRef<(() => void) | null>(null);

  const setSwarmLock = useCallback((running: boolean) => {
    swarmRunningRef.current = running;
    setSwarmRunning(running);
  }, []);

  const showToast = useCallback(
    (text: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      setToast({ id: String(Date.now()), text, tone });
    },
    []
  );

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4800);
    return () => clearTimeout(timer);
  }, [toast]);

  const pushActivity = useCallback(
    (step: number, actor: string, message: string, tone: SimulationActivityEntry['tone'] = 'info') => {
      setSimActivityFeed((prev) => [
        {
          id: `sim-act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          step,
          actor,
          message,
          tone,
        },
        ...prev,
      ].slice(0, 40));
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    const bootEpoch = getPersistEpoch();
    Promise.all([loadOperationalState(), checkBackendHealth()])
      .then(([loaded, health]) => {
        if (!mounted) return;
        setGeminiConfigured(health.geminiConfigured);
        setLoading(false);
        if (bootEpoch !== getPersistEpoch()) return;

        const seed = createInitialSeedState();
        const safeLoaded = loaded && typeof loaded === 'object' ? loaded : seed;
        const rawAgents =
          Array.isArray(safeLoaded.agents) && safeLoaded.agents.length > 0
            ? safeLoaded.agents
            : seed.agents;
        const hasPlanner = rawAgents.some((a) => a.id === 'mission-planner');
        let agents = rawAgents;
        if (!hasPlanner) {
          const plannerSeed = seed.agents.find((a) => a.id === 'mission-planner')!;
          const orchIdx = rawAgents.findIndex((a) => a.id === 'central-orchestrator');
          agents =
            orchIdx >= 0
              ? [...rawAgents.slice(0, orchIdx), plannerSeed, ...rawAgents.slice(orchIdx)]
              : [...rawAgents, plannerSeed];
        }
        const normalized: ReliefSwarmState = {
          ...seed,
          ...safeLoaded,
          scenarioLabel: safeLoaded.scenarioLabel ?? seed.scenarioLabel,
          incidents: Array.isArray(safeLoaded.incidents) ? safeLoaded.incidents : seed.incidents,
          warehouses: Array.isArray(safeLoaded.warehouses) ? safeLoaded.warehouses : seed.warehouses,
          fleet: Array.isArray(safeLoaded.fleet) ? safeLoaded.fleet : seed.fleet,
          missions: Array.isArray(safeLoaded.missions) ? safeLoaded.missions : seed.missions,
          blockedRoads: Array.isArray(safeLoaded.blockedRoads)
            ? safeLoaded.blockedRoads
            : seed.blockedRoads,
          executionLogs: Array.isArray(safeLoaded.executionLogs)
            ? safeLoaded.executionLogs
            : seed.executionLogs,
          agentMessages: Array.isArray(safeLoaded.agentMessages)
            ? safeLoaded.agentMessages
            : seed.agentMessages,
          notifications: Array.isArray(safeLoaded.notifications)
            ? safeLoaded.notifications
            : seed.notifications,
          analyticsHistory: Array.isArray(safeLoaded.analyticsHistory)
            ? safeLoaded.analyticsHistory
            : seed.analyticsHistory,
          agents: agents.map((a) =>
            a.status === 'Analyzing' ? { ...a, status: 'Completed' } : a
          ),
          latestOrchestrationTrace:
            safeLoaded.latestOrchestrationTrace ?? seed.latestOrchestrationTrace,
          orchestrationHistory: Array.isArray(safeLoaded.orchestrationHistory)
            ? safeLoaded.orchestrationHistory
            : (seed.orchestrationHistory ?? []),
        };
        stateRef.current = normalized;
        setState(normalized);
      })
      .catch(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const updateTransientState = useCallback(
    (updater: (prev: ReliefSwarmState) => ReliefSwarmState) => {
      const next = updater(stateRef.current);
      stateRef.current = next;
      setState(next);
    },
    []
  );

  const commitState = useCallback((updater: (prev: ReliefSwarmState) => ReliefSwarmState) => {
    const epoch = getPersistEpoch();
    const next: ReliefSwarmState = {
      ...updater(stateRef.current),
      lastUpdatedAt: new Date().toISOString(),
    };
    stateRef.current = next;
    setState(next);
    void saveOperationalState(next, epoch);
  }, []);

  const createIncident = useCallback(
    (payload: NewIncidentPayload): EmergencyIncident => {
      const now = new Date().toISOString();
      const id = getNextPrefixedId(
        stateRef.current.incidents.map((i) => i.id),
        'INC-',
        101
      );
      const coords = resolveLocationCoordinates(payload.locationName);
      const radiusMap: Record<SeverityLevel, number> = {
        Low: 6,
        Moderate: 11,
        High: 17,
        Critical: 23,
      };
      const incident: EmergencyIncident = {
        id,
        title: payload.title.trim(),
        locationName: payload.locationName.trim(),
        coordinates: coords,
        disasterType: payload.disasterType,
        severity: payload.severity,
        affectedPopulation: payload.affectedPopulation,
        requiredResources: { ...payload.requiredResources },
        status: 'Active',
        reportedAt: now,
        radiusKm: radiusMap[payload.severity],
        description:
          payload.description.trim() ||
          `${payload.severity} ${payload.disasterType} reported at ${payload.locationName}.`,
        isSimulated: true,
      };

      commitState((prev) => ({
        ...prev,
        incidents: [incident, ...prev.incidents],
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: now,
            agentId: 'disaster-monitor',
            level: payload.severity === 'Critical' ? 'critical' : 'warning',
            message: `Manual incident ${id} created: ${incident.title}.`,
          },
          ...prev.executionLogs,
        ],
        notifications: [
          {
            id: `notif-${Date.now()}`,
            timestamp: now,
            title: `New Incident: ${id}`,
            message: `${incident.title} (${incident.affectedPopulation.toLocaleString()} affected)`,
            severity: payload.severity === 'Critical' ? 'critical' : 'warning',
            read: false,
            targetSection: 'disaster-intelligence',
          },
          ...prev.notifications,
        ],
      }));
      showToast(`Incident ${id} registered in Disaster Intelligence.`, 'success');
      return incident;
    },
    [commitState, showToast]
  );

  const updateIncidentStatus = useCallback(
    (incidentId: string, status: IncidentStatus) => {
      commitState((prev) => ({
        ...prev,
        incidents: prev.incidents.map((inc) =>
          inc.id === incidentId ? { ...inc, status } : inc
        ),
      }));
      showToast(`Incident ${incidentId} updated to ${status}.`, 'info');
    },
    [commitState, showToast]
  );

  const resetAgentsToIdle = useCallback(() => {
    updateTransientState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) => ({
        ...a,
        status: 'Idle',
        currentTask: 'Standing by for emergency incident dispatch',
        executionTimeMs: 0,
      })),
    }));
    showToast('Swarm agents set to Idle standby.', 'info');
  }, [showToast, updateTransientState]);

  const initSimSession = useCallback(
    (input: SimulationInput): ActiveSimSession => {
      const runId = ++simRunCounterRef.current;
      const baseState = stateRef.current;
      const incidentId = getNextPrefixedId(
        baseState.incidents.map((i) => i.id),
        'INC-',
        101
      );
      const missionId = getNextPrefixedId(
        baseState.missions.map((m) => m.id),
        'MSN-',
        401
      );
      const previewCtx: MutableSharedEmergencyContext = {
        traceId: `TRC-${missionId}`,
        incidentId,
        missionId,
        input,
        snapshot: {},
        agentRuns: [],
      };
      const session: ActiveSimSession = {
        runId,
        input,
        currentStep: 0,
        paused: false,
        previewCtx,
        timingMap: {},
      };
      simSessionRef.current = session;
      setSimLastOutput(null);
      setSimCurrentStep(0);
      setSimActivityFeed([]);
      updateTransientState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) => ({
          ...a,
          status: 'Idle',
          currentTask: 'Queued in shared emergency workflow',
          executionTimeMs: 0,
        })),
      }));
      return session;
    },
    [updateTransientState]
  );

  const executeSimulationStage = useCallback(
    async (
      session: ActiveSimSession,
      targetStep: number,
      onStepProgress?: (step: number, agentId: AgentId) => void
    ): Promise<void> => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const tNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const { previewCtx, timingMap, input } = session;

      if (simRunCounterRef.current !== session.runId) return;

      if (targetStep === 1) {
        onStepProgress?.(1, 'disaster-monitor');
        setActiveAgentStage({
          step: 1,
          agentId: 'disaster-monitor',
          label: `Disaster Monitoring Agent analysing ${input.disasterType} at ${input.locationName}`,
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'disaster-monitor'
              ? {
                  ...a,
                  status: 'Analyzing',
                  currentTask: `Analysing ${input.disasterType} at ${input.locationName}`,
                }
              : a
          ),
        }));
        const t0 = tNow();
        runDisasterMonitoringAgent(previewCtx, stateRef.current);
        await wait(140);
        if (simRunCounterRef.current !== session.runId) return;
        const elapsed = Math.max(12, Math.round(tNow() - t0));
        timingMap['disaster-monitor'] = elapsed;
        const report = previewCtx.snapshot.incidentReport;

        if (!session.incidentCommitted && previewCtx.incident) {
          session.incidentCommitted = true;
          const inc = previewCtx.incident;
          commitState((prev) => ({
            ...prev,
            incidents: prev.incidents.some((existing) => existing.id === inc.id)
              ? prev.incidents
              : [inc, ...prev.incidents],
            agents: prev.agents.map((a) =>
              a.id === 'disaster-monitor'
                ? {
                    ...a,
                    status: 'Completed',
                    executionTimeMs: elapsed,
                    currentTask: `Reported ${report?.priorityTier ?? 'incident'} (${report?.incidentId})`,
                  }
                : a
            ),
            executionLogs: [
              {
                id: `log-s1-${Date.now()}`,
                timestamp: new Date().toISOString(),
                agentId: 'disaster-monitor' as const,
                level: (input.severity === 'Critical' ? 'critical' : 'warning') as
                  | 'critical'
                  | 'warning',
                message: `${inc.id} detected: ${inc.title} (${input.affectedPopulation.toLocaleString()} affected).`,
              },
              ...prev.executionLogs,
            ].slice(0, 80),
          }));
          setSelectedIncidentId(inc.id);
        }

        pushActivity(
          1,
          'Disaster Monitoring Agent',
          `Detected ${input.severity} ${input.disasterType} in ${input.locationName} affecting ${input.affectedPopulation.toLocaleString()} residents (Score ${report?.priorityScore ?? 90}/100).`,
          input.severity === 'Critical' ? 'critical' : 'warning'
        );
      } else if (targetStep === 2) {
        onStepProgress?.(2, 'supply-intel');
        setActiveAgentStage({
          step: 2,
          agentId: 'supply-intel',
          label: 'Supply Intelligence Agent auditing warehouse stock & shortages',
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'supply-intel'
              ? { ...a, status: 'Analyzing', currentTask: 'Inspecting food, water, medicine & kits inventory' }
              : a
          ),
        }));
        const t0 = tNow();
        if (!session.stockReserved) {
          const supplyEval = runSupplyIntelligenceAgent(previewCtx, stateRef.current);
          session.supplyEval = supplyEval;
        }
        await wait(140);
        if (simRunCounterRef.current !== session.runId) return;
        const elapsed = Math.max(12, Math.round(tNow() - t0));
        timingMap['supply-intel'] = elapsed;
        const supplyEval = session.supplyEval!;

        if (!session.stockReserved && previewCtx.updatedWarehouses) {
          session.stockReserved = true;
          commitState((prev) => ({
            ...prev,
            warehouses: previewCtx.updatedWarehouses!,
            agents: prev.agents.map((a) =>
              a.id === 'supply-intel'
                ? {
                    ...a,
                    status: 'Completed',
                    executionTimeMs: elapsed,
                    currentTask: `Reserved ${supplyEval.coveragePct}% demand from ${supplyEval.warehouse.id}`,
                  }
                : a
            ),
            executionLogs: [
              {
                id: `log-s2-${Date.now()}`,
                timestamp: new Date().toISOString(),
                agentId: 'supply-intel' as const,
                level: (supplyEval.shortages.length > 0 ? 'warning' : 'success') as
                  | 'warning'
                  | 'success',
                message: `${supplyEval.warehouse.name} reserved ${getTotalUnits(supplyEval.allocation).toLocaleString()} units (${supplyEval.coveragePct}% coverage).`,
                missionId: previewCtx.missionId,
              },
              ...prev.executionLogs,
            ].slice(0, 80),
          }));
        }

        pushActivity(
          2,
          'Supply Intelligence Agent',
          `Allocated ${getTotalUnits(supplyEval.allocation).toLocaleString()} units from ${supplyEval.warehouse.name} (${supplyEval.coveragePct}% coverage, over-allocation blocked).`,
          'success'
        );
      } else if (targetStep === 3) {
        onStepProgress?.(3, 'route-optimizer');
        const warehouse =
          session.supplyEval?.warehouse ?? stateRef.current.warehouses[0];
        setActiveAgentStage({
          step: 3,
          agentId: 'route-optimizer',
          label: 'Route Optimization Agent scoring roadblocks & bypass corridors',
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'route-optimizer'
              ? { ...a, status: 'Analyzing', currentTask: 'Comparing alternative delivery corridors & risk scores' }
              : a
          ),
        }));
        const t0 = tNow();
        if (!session.routeEvaluated) {
          const routeEval = runRouteOptimizationAgent(previewCtx, stateRef.current, warehouse);
          session.routeEval = routeEval;
          session.routeEvaluated = true;
        }
        await wait(140);
        if (simRunCounterRef.current !== session.runId) return;
        const elapsed = Math.max(12, Math.round(tNow() - t0));
        timingMap['route-optimizer'] = elapsed;
        const routeEval = session.routeEval!;

        commitState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'route-optimizer'
              ? {
                  ...a,
                  status: 'Completed',
                  executionTimeMs: elapsed,
                  currentTask: `Cleared ${routeEval.selectedRoute.name} (${routeEval.selectedRoute.safetyScore}/100 safety)`,
                }
              : a
          ),
          executionLogs: [
            {
              id: `log-s3-${Date.now()}`,
              timestamp: new Date().toISOString(),
              agentId: 'route-optimizer' as const,
              level: 'info' as const,
              message: `Selected ${routeEval.selectedRoute.name} (Safety ${routeEval.selectedRoute.safetyScore}/100, ${routeEval.selectedRoute.distanceKm} km).`,
              missionId: previewCtx.missionId,
            },
            ...prev.executionLogs,
          ].slice(0, 80),
        }));

        pushActivity(
          3,
          'Route Optimization Agent',
          `Selected ${routeEval.selectedRoute.name} (${routeEval.selectedRoute.distanceKm} km, Safety ${routeEval.selectedRoute.safetyScore}/100) avoiding blocked roads.`,
          'info'
        );
      } else if (targetStep === 4) {
        onStepProgress?.(4, 'fleet-coord');
        const warehouse =
          session.supplyEval?.warehouse ?? stateRef.current.warehouses[0];
        setActiveAgentStage({
          step: 4,
          agentId: 'fleet-coord',
          label: 'Fleet Coordination Agent verifying conflict-free vehicle assignment',
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'fleet-coord'
              ? { ...a, status: 'Analyzing', currentTask: 'Verifying conflict-free vehicle availability & payload' }
              : a
          ),
        }));
        const t0 = tNow();
        if (!session.vehicleLocked) {
          const fleetEval = runFleetCoordinationAgent(previewCtx, stateRef.current, warehouse);
          session.fleetEval = fleetEval;
        }
        await wait(140);
        if (simRunCounterRef.current !== session.runId) return;
        const elapsed = Math.max(12, Math.round(tNow() - t0));
        timingMap['fleet-coord'] = elapsed;
        const fleetEval = session.fleetEval!;

        if (!session.vehicleLocked) {
          session.vehicleLocked = true;
          commitState((prev) => ({
            ...prev,
            fleet: previewCtx.updatedFleet ?? prev.fleet,
            incidents: fleetEval.vehicle
              ? prev.incidents.map((inc) =>
                  inc.id === previewCtx.incidentId
                    ? { ...inc, status: 'Dispatched' as const }
                    : inc
                )
              : prev.incidents,
            agents: prev.agents.map((a) =>
              a.id === 'fleet-coord'
                ? {
                    ...a,
                    status: 'Completed',
                    executionTimeMs: elapsed,
                    currentTask: fleetEval.vehicle
                      ? `Locked ${fleetEval.vehicle.callsign}`
                      : 'No idle fleet unit available',
                  }
                : a
            ),
            executionLogs: [
              {
                id: `log-s4-${Date.now()}`,
                timestamp: new Date().toISOString(),
                agentId: 'fleet-coord' as const,
                level: (fleetEval.vehicle ? 'success' : 'warning') as 'success' | 'warning',
                message: fleetEval.vehicle
                  ? `Locked ${fleetEval.vehicle.callsign} onto ${previewCtx.missionId} without schedule conflict.`
                  : `All fleet units occupied; ${previewCtx.missionId} queued awaiting vehicle release.`,
                missionId: previewCtx.missionId,
              },
              ...prev.executionLogs,
            ].slice(0, 80),
          }));
        }

        pushActivity(
          4,
          'Fleet Coordination Agent',
          fleetEval.vehicle
            ? `Assigned ${fleetEval.vehicle.callsign} (${fleetEval.vehicle.type}, ${fleetEval.vehicle.capacityTons}t) without scheduling conflict.`
            : 'All fleet vehicles currently busy; mission queued in Approved pool.',
          fleetEval.vehicle ? 'success' : 'warning'
        );
      } else if (targetStep === 5) {
        onStepProgress?.(5, 'mission-planner');
        const warehouse =
          session.supplyEval?.warehouse ?? stateRef.current.warehouses[0];
        setActiveAgentStage({
          step: 5,
          agentId: 'mission-planner',
          label: 'Mission Planning Agent combining specialist outputs into relief mission',
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'mission-planner'
              ? { ...a, status: 'Analyzing', currentTask: 'Combining 4-agent outputs & prioritising mission blueprint' }
              : a
          ),
        }));
        const t0 = tNow();
        if (!session.missionCommitted) {
          runMissionPlanningAgent(previewCtx, warehouse, undefined, {
            forcePendingAssignment: true,
          });
        }
        await wait(130);
        if (simRunCounterRef.current !== session.runId) return;
        const elapsed = Math.max(12, Math.round(tNow() - t0));
        timingMap['mission-planner'] = elapsed;

        if (!session.missionCommitted && previewCtx.mission) {
          session.missionCommitted = true;
          session.createdMissionId = previewCtx.mission.id;
          const stagedMission = previewCtx.mission;
          commitState((prev) => ({
            ...prev,
            missions: prev.missions.some((m) => m.id === stagedMission.id)
              ? prev.missions
              : [stagedMission, ...prev.missions],
            agents: prev.agents.map((a) =>
              a.id === 'mission-planner'
                ? {
                    ...a,
                    status: 'Completed',
                    executionTimeMs: elapsed,
                    currentTask: `Compiled ${stagedMission.id} (${stagedMission.priority})`,
                  }
                : a
            ),
            executionLogs: [
              {
                id: `log-s5-${Date.now()}`,
                timestamp: new Date().toISOString(),
                agentId: 'mission-planner' as const,
                level: 'info' as const,
                message: `Mission Planning Agent queued ${stagedMission.id} (${stagedMission.priority}, ${stagedMission.status}).`,
                missionId: stagedMission.id,
              },
              ...prev.executionLogs,
            ].slice(0, 80),
          }));
          setSelectedMissionId(stagedMission.id);
        }

        pushActivity(
          5,
          'Mission Planning Agent',
          `Compiled coordinated mission ${previewCtx.missionId} (${previewCtx.snapshot.missionPlan?.priority}) combining incident, inventory, route & fleet.`,
          'info'
        );
      } else if (targetStep === 6) {
        onStepProgress?.(6, 'central-orchestrator');
        setActiveAgentStage({
          step: 6,
          agentId: 'central-orchestrator',
          label: input.useGeminiAI
            ? 'Central AI Orchestrator requesting structured Gemini synthesis'
            : 'Central AI Orchestrator finalizing deterministic relief plan',
        });
        updateTransientState((prev) => ({
          ...prev,
          agents: prev.agents.map((a) =>
            a.id === 'central-orchestrator'
              ? { ...a, status: 'Analyzing', currentTask: 'Synthesizing final coordinated relief action plan' }
              : a
          ),
        }));
        const s6Start = tNow();
        let geminiBrief: GeminiReasoningBrief | undefined = undefined;
        let geminiError: string | undefined;

        if (input.useGeminiAI) {
          const snapshotBeforeAwait = stateRef.current;
          const availableVehicles = snapshotBeforeAwait.fleet.filter(
            (v) =>
              isVehicleAvailableForMission(v, snapshotBeforeAwait.missions) ||
              v.id === previewCtx.selectedVehicle?.id
          );
          const aiRes = await requestGeminiReasoning({
            simulationInput: input,
            warehouses: snapshotBeforeAwait.warehouses,
            availableVehicles,
            blockedRoads: snapshotBeforeAwait.blockedRoads,
            sharedContext: previewCtx.snapshot as unknown as Record<string, unknown>,
          });
          if (simRunCounterRef.current !== session.runId) return;
          if (aiRes.ok && aiRes.brief) {
            geminiBrief = aiRes.brief;
          } else {
            geminiError =
              aiRes.error || 'Gemini API unavailable; executed transparent rule-based fallback.';
          }
        }
        timingMap['central-orchestrator'] = Math.max(45, Math.round(tNow() - s6Start));

        if (session.finalized) return;

        const latestState = stateRef.current;
        const result = finalizeOrchestrationArtifacts(
          previewCtx,
          latestState,
          geminiBrief,
          timingMap,
          geminiError
        );
        session.finalized = true;
        session.orchestrationResult = result;
        session.createdMissionId = result.mission.id;
        setSimLastOutput(result);

        const now = new Date().toISOString();
        const dispatchedUnits = getTotalUnits(result.mission.allocatedResources);

        commitState((prev) => {
          const prevSlice = prev.analyticsHistory[prev.analyticsHistory.length - 1];
          const timeLabel = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          const nextHistory = [
            ...prev.analyticsHistory.slice(-7),
            {
              label: timeLabel,
              incidents: prev.incidents.length,
              missionsCompleted: prev.missions.filter((m) => m.status === 'Delivered').length,
              suppliesDispatched: (prevSlice?.suppliesDispatched ?? 0) + dispatchedUnits,
              agentDecisions: (prevSlice?.agentDecisions ?? 0) + 6,
            },
          ];

          const incidentExists = prev.incidents.some((inc) => inc.id === result.incident.id);
          const nextIncidents = incidentExists
            ? prev.incidents.map((inc) =>
                inc.id === result.incident.id ? result.incident : inc
              )
            : [result.incident, ...prev.incidents];

          const missionExists = prev.missions.some((m) => m.id === result.mission.id);
          const nextMissions = missionExists
            ? prev.missions.map((m) =>
                m.id === result.mission.id ? result.mission : m
              )
            : [result.mission, ...prev.missions];

          return {
            ...prev,
            incidents: nextIncidents,
            missions: nextMissions,
            agentMessages: [...result.messages.reverse(), ...prev.agentMessages].slice(0, 60),
            executionLogs: [...result.logs.reverse(), ...prev.executionLogs].slice(0, 80),
            latestOrchestrationTrace: result.trace,
            orchestrationHistory: [
              result.trace,
              ...(prev.orchestrationHistory ?? []),
            ].slice(0, 10),
            agents: prev.agents.map((a) => {
              const runRec = result.trace.agentRuns.find((r) => r.agentId === a.id);
              return {
                ...a,
                status: runRec?.status ?? 'Completed',
                lastRunAt: now,
                decisionsCount: a.decisionsCount + 1,
                executionTimeMs: runRec?.executionTimeMs ?? timingMap[a.id] ?? 0,
                lastInputSummary: runRec
                  ? JSON.stringify(runRec.inputReceived).slice(0, 96)
                  : a.lastInputSummary,
                lastDecisionSummary: runRec?.summary ?? a.lastDecisionSummary,
                currentTask:
                  a.id === 'central-orchestrator'
                    ? `Published ${result.mission.id} (${result.mission.priority})`
                    : runRec?.summary ?? `Completed stage for ${result.incident.id}`,
              };
            }),
            notifications: [
              {
                id: `notif-${Date.now()}`,
                timestamp: now,
                title: `Autonomous Mission ${result.mission.id} Generated`,
                message: `${result.mission.priority} dispatch to ${result.incident.locationName} via ${result.mission.warehouseName}.`,
                severity: (result.incident.severity === 'Critical' ? 'critical' : 'success') as
                  | 'critical'
                  | 'success',
                read: false,
                targetSection: 'mission-control' as NavSectionId,
              },
              ...prev.notifications,
            ].slice(0, 30),
            analyticsHistory: nextHistory,
          };
        });

        setSelectedMissionId(result.mission.id);
        setSelectedIncidentId(result.incident.id);
        pushActivity(
          6,
          'Central AI Orchestrator',
          `Committed ${result.mission.id} via ${result.reasoningSource === 'gemini-api' ? 'Gemini AI' : 'Rule-Based Fallback'}: ${dispatchedUnits.toLocaleString()} units from ${result.mission.warehouseName}.`,
          'success'
        );
      } else if (targetStep === 7) {
        onStepProgress?.(7, 'fleet-coord');
        setActiveAgentStage({
          step: 7,
          agentId: 'fleet-coord',
          label: 'Launching convoy transit along verified safe corridor',
        });
        if (!session.dispatched) {
          const latest = stateRef.current;
          const mId = session.createdMissionId ?? latest.missions[0]?.id;
          const targetMission = latest.missions.find((m) => m.id === mId);
          if (targetMission && targetMission.vehicleId && targetMission.status !== 'Delivered') {
            const tRes = transitionMissionStatus(
              latest.missions,
              latest.fleet,
              latest.warehouses,
              latest.incidents,
              targetMission.id,
              'In Transit'
            );
            if (tRes.ok) {
              session.dispatched = true;
              commitState((prev) => ({
                ...prev,
                missions: tRes.missions,
                fleet: tRes.fleet,
                warehouses: tRes.warehouses,
                incidents: tRes.incidents,
                executionLogs: [
                  {
                    id: `log-transit-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    agentId: 'fleet-coord' as const,
                    level: 'info' as const,
                    message: `${targetMission.vehicleCallsign} launched In Transit on ${targetMission.routeName} (${targetMission.id}).`,
                    missionId: targetMission.id,
                  },
                  ...prev.executionLogs,
                ].slice(0, 80),
              }));
              pushActivity(
                7,
                'Live Fleet Dispatch',
                `${targetMission.vehicleCallsign} departed ${targetMission.warehouseName} along ${targetMission.routeName} (${targetMission.id} In Transit).`,
                'info'
              );
            }
          } else {
            session.dispatched = true;
            pushActivity(
              7,
              'Live Fleet Dispatch',
              'Convoy mission staged awaiting vehicle assignment.',
              'info'
            );
          }
        }
        await wait(140);
      } else if (targetStep === 8) {
        onStepProgress?.(8, 'central-orchestrator');
        setActiveAgentStage({
          step: 8,
          agentId: 'central-orchestrator',
          label: 'Completing relief delivery & committing inventory balance',
        });
        if (!session.delivered) {
          const latest = stateRef.current;
          const mId = session.createdMissionId ?? latest.missions[0]?.id;
          const targetMission = latest.missions.find((m) => m.id === mId);
          if (targetMission && targetMission.status !== 'Delivered') {
            const dRes = transitionMissionStatus(
              latest.missions,
              latest.fleet,
              latest.warehouses,
              latest.incidents,
              targetMission.id,
              'Delivered'
            );
            if (dRes.ok) {
              session.delivered = true;
              commitState((prev) => {
                const lastSlice = prev.analyticsHistory[prev.analyticsHistory.length - 1];
                const deliveredTotal = dRes.missions.filter((m) => m.status === 'Delivered').length;
                const nextHistory = prev.analyticsHistory.map((item, idx) =>
                  idx === prev.analyticsHistory.length - 1 && lastSlice
                    ? { ...item, missionsCompleted: deliveredTotal }
                    : item
                );
                return {
                  ...prev,
                  missions: dRes.missions,
                  fleet: dRes.fleet,
                  warehouses: dRes.warehouses,
                  incidents: dRes.incidents,
                  analyticsHistory: nextHistory,
                  executionLogs: [
                    {
                      id: `log-delivered-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      agentId: 'central-orchestrator' as const,
                      level: 'success' as const,
                      message: `Mission ${targetMission.id} Delivered to ${targetMission.locationName}; warehouse stock committed and ${targetMission.vehicleCallsign ?? 'vehicle'} returned Available.`,
                      missionId: targetMission.id,
                    },
                    ...prev.executionLogs,
                  ].slice(0, 80),
                };
              });
              pushActivity(
                8,
                'Mission Completion Tracker',
                `Verified relief delivery for ${targetMission.id} in ${targetMission.locationName}. Reserved supplies committed and ${targetMission.vehicleCallsign ?? 'fleet unit'} released.`,
                'success'
              );
            }
          }
        }
        await wait(100);
      }

      if (simRunCounterRef.current !== session.runId) return;
      session.currentStep = targetStep;
      setSimCurrentStep(targetStep);
    },
    [commitState, pushActivity, updateTransientState]
  );

  const runLoopFromCurrentStep = useCallback(
    async (session: ActiveSimSession) => {
      setSwarmLock(true);
      setSimStatus('running');
      try {
        while (
          session.currentStep < 8 &&
          !session.paused &&
          simRunCounterRef.current === session.runId
        ) {
          const nextStep = session.currentStep + 1;
          await executeSimulationStage(session, nextStep);
          if (simRunCounterRef.current !== session.runId || session.paused) {
            break;
          }
          if (nextStep < 8) {
            await new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 420);
              pauseWakeRef.current = () => {
                clearTimeout(timer);
                resolve();
              };
            });
          }
        }

        if (simRunCounterRef.current !== session.runId) {
          return;
        }
        if (session.paused) {
          setSimStatus('paused');
          setSwarmLock(false);
          setActiveAgentStage(null);
        } else if (session.currentStep >= 8) {
          setSimStatus('completed');
          setSwarmLock(false);
          setActiveAgentStage(null);
          showToast(
            `End-to-end flood workflow completed (${session.createdMissionId ?? 'Mission'} Delivered).`,
            'success'
          );
        }
      } catch (err) {
        if (simRunCounterRef.current !== session.runId) return;
        const message = err instanceof Error ? err.message : 'Simulation workflow error.';
        setSimStatus('paused');
        setSwarmLock(false);
        setActiveAgentStage(null);
        showToast(`Simulation interrupted: ${message}`, 'error');
      }
    },
    [executeSimulationStage, setSwarmLock, showToast]
  );

  const startSimulation = useCallback(
    async (input: SimulationInput = INDIAN_FLOOD_DEMO_SCENARIO) => {
      if (swarmRunningRef.current) return;
      const session = initSimSession(input);
      pushActivity(
        0,
        'Simulation Controller',
        `Initiated Nagapattinam flood response workflow for ${input.locationName} (${input.severity}).`,
        'info'
      );
      await runLoopFromCurrentStep(session);
    },
    [initSimSession, pushActivity, runLoopFromCurrentStep]
  );

  const pauseSimulation = useCallback(() => {
    const session = simSessionRef.current;
    if (!session || simStatus !== 'running') return;
    session.paused = true;
    pauseWakeRef.current?.();
    pauseWakeRef.current = null;
    setSimStatus('paused');
    setSwarmLock(false);
    setActiveAgentStage(null);
    pushActivity(
      session.currentStep,
      'Simulation Controller',
      `Paused simulation cleanly after Stage ${session.currentStep}/8.`,
      'warning'
    );
    showToast(`Simulation paused at Stage ${session.currentStep}/8.`, 'info');
  }, [pushActivity, setSwarmLock, showToast, simStatus]);

  const resumeSimulation = useCallback(async () => {
    if (swarmRunningRef.current) return;
    const session = simSessionRef.current;
    if (!session || session.currentStep >= 8) return;
    session.paused = false;
    pushActivity(
      session.currentStep,
      'Simulation Controller',
      `Resuming simulation from Stage ${session.currentStep + 1}/8.`,
      'info'
    );
    await runLoopFromCurrentStep(session);
  }, [pushActivity, runLoopFromCurrentStep]);

  const stepSimulationNext = useCallback(
    async (input: SimulationInput = INDIAN_FLOOD_DEMO_SCENARIO) => {
      if (swarmRunningRef.current) return;
      let session = simSessionRef.current;
      if (!session || session.currentStep >= 8) {
        session = initSimSession(input);
        pushActivity(
          0,
          'Simulation Controller',
          `Started step-by-step execution for ${input.locationName}.`,
          'info'
        );
      }
      session.paused = true;
      const nextStep = session.currentStep + 1;
      setSwarmLock(true);
      setSimStatus('running');
      try {
        await executeSimulationStage(session, nextStep);
        if (simRunCounterRef.current !== session.runId) return;
        setSwarmLock(false);
        setActiveAgentStage(null);
        setSimStatus(nextStep >= 8 ? 'completed' : 'paused');
        if (nextStep >= 8) {
          showToast(`Step-by-step delivery workflow complete (${session.createdMissionId}).`, 'success');
        }
      } catch (err) {
        if (simRunCounterRef.current !== session.runId) return;
        const msg = err instanceof Error ? err.message : 'Step execution failed.';
        setSwarmLock(false);
        setActiveAgentStage(null);
        setSimStatus('paused');
        showToast(msg, 'error');
      }
    },
    [executeSimulationStage, initSimSession, pushActivity, setSwarmLock, showToast]
  );

  const resetSimulation = useCallback(async () => {
    const resetRunId = ++simRunCounterRef.current;
    simSessionRef.current = null;
    pauseWakeRef.current?.();
    pauseWakeRef.current = null;
    setSwarmLock(false);
    setActiveAgentStage(null);
    setSimStatus('idle');
    setSimCurrentStep(0);
    setSimLastOutput(null);
    setSimActivityFeed([]);
    setSelectedIncidentId(null);
    setSelectedMissionId(null);
    setGlobalSearch('');

    const immediateSeed = createInitialSeedState();
    stateRef.current = immediateSeed;
    setState(immediateSeed);
    setResetCounter((c) => c + 1);

    const fresh = await resetOperationalState();
    if (simRunCounterRef.current !== resetRunId) return;
    stateRef.current = fresh;
    setState(fresh);
    showToast('Simulation reset to clean Nagapattinam District baseline.', 'info');
  }, [setSwarmLock, showToast]);

  const runEmergencyCampaignFromCommandCenter = useCallback(async () => {
    setActiveSection('simulation-lab');
    if (swarmRunningRef.current) return;
    if (
      simStatus === 'paused' &&
      simSessionRef.current &&
      simSessionRef.current.currentStep < 8
    ) {
      await resumeSimulation();
      return;
    }
    await startSimulation({
      ...INDIAN_FLOOD_DEMO_SCENARIO,
      useGeminiAI: true,
    });
  }, [resumeSimulation, setActiveSection, simStatus, startSimulation]);

  // Direct 6-stage agent pipeline execution used by AI Agent Network demo button
  const executeEmergencySimulation = useCallback(
    async (
      input: SimulationInput,
      onStepProgress?: (step: number, agentId: AgentId) => void
    ): Promise<AgentOrchestrationOutput> => {
      if (swarmRunningRef.current) {
        return (
          simSessionRef.current?.orchestrationResult ??
          Promise.reject(new Error('Swarm simulation already in progress.'))
        );
      }
      const session = initSimSession(input);
      setSwarmLock(true);
      setSimStatus('running');
      try {
        for (let step = 1; step <= 6; step += 1) {
          await executeSimulationStage(session, step, onStepProgress);
          if (simRunCounterRef.current !== session.runId) {
            throw new Error('Simulation reset while pipeline was active.');
          }
        }
        session.paused = true;
        const result = session.orchestrationResult!;
        setSimStatus('paused');
        showToast(
          `Mission ${result.mission.id} generated (${result.reasoningSource === 'gemini-api' ? 'Gemini AI' : 'Rule-Based Engine'}).`,
          'success'
        );
        return result;
      } catch (err) {
        if (simRunCounterRef.current !== session.runId) {
          throw err;
        }
        const message = err instanceof Error ? err.message : 'Agent pipeline stage failed.';
        setSimStatus('paused');
        showToast(`Agent pipeline error: ${message}`, 'error');
        throw err;
      } finally {
        if (simRunCounterRef.current === session.runId) {
          setSwarmLock(false);
          setActiveAgentStage(null);
        }
      }
    },
    [executeSimulationStage, initSimSession, setSwarmLock, showToast]
  );

  const addStock = useCallback(
    (warehouseId: string, additions: Partial<SupplyQuantities>) => {
      const res = addWarehouseStock(stateRef.current.warehouses, warehouseId, additions);
      if (!res.ok) {
        showToast(res.error ?? 'Failed to add stock.', 'error');
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({
        ...prev,
        warehouses: res.warehouses,
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            agentId: 'supply-intel',
            level: 'success',
            message: `Replenished inventory at ${warehouseId}.`,
          },
          ...prev.executionLogs,
        ],
      }));
      showToast(`Stock replenished at ${warehouseId}.`, 'success');
      return { ok: true };
    },
    [commitState, showToast]
  );

  const editStock = useCallback(
    (
      warehouseId: string,
      available: SupplyQuantities,
      supplierUpdates?: {
        supplierName: string;
        supplierContact: string;
        operationalStatus: Warehouse['operationalStatus'];
      }
    ) => {
      const res = editWarehouseStock(
        stateRef.current.warehouses,
        warehouseId,
        available,
        supplierUpdates
      );
      if (!res.ok) {
        showToast(res.error ?? 'Failed to update stock.', 'error');
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({ ...prev, warehouses: res.warehouses }));
      showToast(`Updated warehouse ${warehouseId} record.`, 'success');
      return { ok: true };
    },
    [commitState, showToast]
  );

  const allocateStock = useCallback(
    (warehouseId: string, allocation: SupplyQuantities) => {
      const res = allocateWarehouseStock(stateRef.current.warehouses, warehouseId, allocation);
      if (!res.ok) {
        showToast(res.error ?? 'Allocation rejected.', 'error');
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({
        ...prev,
        warehouses: res.warehouses,
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            agentId: 'supply-intel',
            level: 'info',
            message: `Manual stock reservation of ${getTotalUnits(allocation).toLocaleString()} units at ${warehouseId}.`,
          },
          ...prev.executionLogs,
        ],
      }));
      showToast(
        `Reserved ${getTotalUnits(allocation).toLocaleString()} units at ${warehouseId}.`,
        'success'
      );
      return { ok: true };
    },
    [commitState, showToast]
  );

  const assignVehicle = useCallback(
    (vehicleId: string, missionId: string) => {
      const res = assignVehicleToMission(
        stateRef.current.fleet,
        stateRef.current.missions,
        vehicleId,
        missionId
      );
      if (!res.ok) {
        showToast(res.error ?? 'Vehicle assignment rejected.', 'error');
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({
        ...prev,
        fleet: res.fleet,
        missions: res.missions,
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            agentId: 'fleet-coord',
            level: 'success',
            message: `Assigned vehicle ${vehicleId} to mission ${missionId}.`,
            missionId,
          },
          ...prev.executionLogs,
        ],
      }));
      showToast(`Assigned vehicle to ${missionId}.`, 'success');
      return { ok: true };
    },
    [commitState, showToast]
  );

  const changeVehicleStatus = useCallback(
    (vehicleId: string, status: VehicleStatus) => {
      const cur = stateRef.current;
      const vehicle = cur.fleet.find((v) => v.id === vehicleId);
      if (!vehicle) return { ok: false, error: 'Vehicle not found.' };

      if (status === 'Maintenance' && vehicle.assignedMissionId) {
        return {
          ok: false,
          error: `Cannot put ${vehicle.callsign} in Maintenance while assigned to ${vehicle.assignedMissionId}.`,
        };
      }

      if (status === 'Delivered' && vehicle.assignedMissionId) {
        const mRes = transitionMissionStatus(
          cur.missions,
          cur.fleet,
          cur.warehouses,
          cur.incidents,
          vehicle.assignedMissionId,
          'Delivered'
        );
        if (!mRes.ok) {
          showToast(mRes.error ?? 'Failed to mark delivered.', 'error');
          return { ok: false, error: mRes.error };
        }
        commitState((prev) => ({
          ...prev,
          missions: mRes.missions,
          fleet: mRes.fleet,
          warehouses: mRes.warehouses,
          incidents: mRes.incidents,
        }));
        showToast(`${vehicle.callsign} completed delivery and is now Available.`, 'success');
        return { ok: true };
      }

      if (status === 'In Transit' && vehicle.assignedMissionId) {
        const mRes = transitionMissionStatus(
          cur.missions,
          cur.fleet,
          cur.warehouses,
          cur.incidents,
          vehicle.assignedMissionId,
          'In Transit'
        );
        if (!mRes.ok) {
          showToast(mRes.error ?? 'Failed to start transit.', 'error');
          return { ok: false, error: mRes.error };
        }
        commitState((prev) => ({
          ...prev,
          missions: mRes.missions,
          fleet: mRes.fleet,
          warehouses: mRes.warehouses,
          incidents: mRes.incidents,
        }));
        showToast(`${vehicle.callsign} departed for ${vehicle.assignedMissionId}.`, 'info');
        return { ok: true };
      }

      commitState((prev) => ({
        ...prev,
        fleet: prev.fleet.map((v) =>
          v.id === vehicleId
            ? {
                ...v,
                status,
                assignedMissionId: status === 'Available' ? null : v.assignedMissionId,
              }
            : v
        ),
      }));
      showToast(`Vehicle ${vehicle.callsign} status set to ${status}.`, 'info');
      return { ok: true };
    },
    [commitState, showToast]
  );

  const changeMissionStatus = useCallback(
    (missionId: string, status: MissionStatus) => {
      const cur = stateRef.current;
      const res = transitionMissionStatus(
        cur.missions,
        cur.fleet,
        cur.warehouses,
        cur.incidents,
        missionId,
        status
      );
      if (!res.ok) {
        showToast(res.error ?? 'Status update blocked.', 'error');
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({
        ...prev,
        missions: res.missions,
        fleet: res.fleet,
        warehouses: res.warehouses,
        incidents: res.incidents,
        executionLogs: [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toISOString(),
            agentId: 'central-orchestrator',
            level: status === 'Delivered' ? 'success' : 'info',
            message: `Mission ${missionId} transitioned to ${status}.`,
            missionId,
          },
          ...prev.executionLogs,
        ],
      }));
      showToast(`Mission ${missionId} updated to ${status}.`, 'success');
      return { ok: true };
    },
    [commitState, showToast]
  );

  const advanceFleetTick = useCallback(() => {
    const cur = stateRef.current;
    const stepped = stepFleetSimulation(cur.fleet, cur.missions, cur.warehouses);
    commitState((prev) => ({
      ...prev,
      fleet: stepped.fleet,
      missions: stepped.missions,
      warehouses: stepped.warehouses,
      incidents: prev.incidents.map((inc) => {
        const justCompleted = stepped.missions.some(
          (m) =>
            m.incidentId === inc.id &&
            stepped.completedMissionIds.includes(m.id)
        );
        if (!justCompleted) return inc;
        const stillActive = stepped.missions.some(
          (m) => m.incidentId === inc.id && m.status !== 'Delivered'
        );
        return { ...inc, status: stillActive ? 'Dispatched' : 'Contained' };
      }),
      ...(stepped.completedMissionIds.length > 0
        ? {
            executionLogs: [
              ...stepped.completedMissionIds.map((mId) => ({
                id: `log-${Date.now()}-${mId}`,
                timestamp: new Date().toISOString(),
                agentId: 'fleet-coord' as const,
                level: 'success' as const,
                message: `Simulated transit completed delivery for ${mId}.`,
                missionId: mId,
              })),
              ...prev.executionLogs,
            ].slice(0, 80),
          }
        : {}),
    }));
    if (stepped.completedMissionIds.length > 0) {
      showToast(`Completed delivery for ${stepped.completedMissionIds.join(', ')}.`, 'success');
    } else {
      showToast('Simulated transit step: active vehicles advanced along corridors.', 'info');
    }
  }, [commitState, showToast]);

  const markNotificationRead = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      }));
    },
    [commitState]
  );

  const markAllNotificationsRead = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, [commitState]);

  const resetAllData = useCallback(async () => {
    await resetSimulation();
  }, [resetSimulation]);

  return (
    <SwarmContext.Provider
      value={{
        state,
        loading,
        geminiConfigured,
        activeSection,
        setActiveSection,
        globalSearch,
        setGlobalSearch,
        selectedIncidentId,
        setSelectedIncidentId,
        selectedMissionId,
        setSelectedMissionId,
        toast,
        clearToast,
        showToast,
        createIncident,
        updateIncidentStatus,
        swarmRunning,
        activeAgentStage,
        simStatus,
        simCurrentStep,
        simLastOutput,
        simActivityFeed,
        resetCounter,
        resetAgentsToIdle,
        startSimulation,
        pauseSimulation,
        resumeSimulation,
        stepSimulationNext,
        resetSimulation,
        runEmergencyCampaignFromCommandCenter,
        executeEmergencySimulation,
        addStock,
        editStock,
        allocateStock,
        assignVehicle,
        changeVehicleStatus,
        changeMissionStatus,
        advanceFleetTick,
        markNotificationRead,
        markAllNotificationsRead,
        resetAllData,
      }}
    >
      {children}
    </SwarmContext.Provider>
  );
}

export function useSwarm(): SwarmContextValue {
  const ctx = useContext(SwarmContext);
  if (!ctx) {
    throw new Error('useSwarm must be used inside SwarmProvider');
  }
  return ctx;
}
