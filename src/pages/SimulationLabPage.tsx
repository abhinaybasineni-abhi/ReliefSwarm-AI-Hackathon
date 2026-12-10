import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Circle,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
  Zap,
} from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { INDIAN_FLOOD_DEMO_SCENARIO, PRESET_LOCATIONS } from '../services/agentEngine';
import type {
  AgentId,
  DisasterType,
  SeverityLevel,
  SimulationInput,
} from '../types/logistics';
import {
  formatUtcTime,
  Panel,
  priorityTone,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

const SIM_DISASTER_TYPES: DisasterType[] = [
  'Flood',
  'Earthquake',
  'Cyclone',
  'Supply Disruption',
];

const SEVERITIES: SeverityLevel[] = ['Low', 'Moderate', 'High', 'Critical'];

const NAGAPATTINAM_VILLAGE_PRESETS: Array<{
  label: string;
  locationName: string;
  severity: SeverityLevel;
  population: number;
  food: number;
  water: number;
  medicine: number;
  blankets: number;
}> = [
  {
    label: 'Nagapattinam District Surge (Critical)',
    locationName: 'Nagapattinam District, Tamil Nadu',
    severity: 'Critical',
    population: 32500,
    food: 5200,
    water: 11000,
    medicine: 750,
    blankets: 3400,
  },
  {
    label: 'Keechankuppam Coastal Ward (Critical)',
    locationName: 'Keechankuppam, Nagapattinam District',
    severity: 'Critical',
    population: 16400,
    food: 3600,
    water: 8200,
    medicine: 540,
    blankets: 2400,
  },
  {
    label: 'Sirkazhi Kollidam Belt (High)',
    locationName: 'Sirkazhi, Nagapattinam District',
    severity: 'High',
    population: 9600,
    food: 1900,
    water: 4600,
    medicine: 320,
    blankets: 1400,
  },
  {
    label: 'Thirukkuvalai Delta (Medium)',
    locationName: 'Thirukkuvalai, Nagapattinam District',
    severity: 'Moderate',
    population: 6200,
    food: 1100,
    water: 2400,
    medicine: 180,
    blankets: 600,
  },
];

const TIMELINE_STEPS: { step: number; agentId: AgentId; title: string }[] = [
  { step: 1, agentId: 'disaster-monitor', title: 'Disaster Agent Analyses Incident & Requirements' },
  { step: 2, agentId: 'supply-intel', title: 'Supply Agent Audits Warehouses & Shortages' },
  { step: 3, agentId: 'route-optimizer', title: 'Route Agent Evaluates Roadblocks & Risk' },
  { step: 4, agentId: 'fleet-coord', title: 'Fleet Agent Assigns Conflict-Free Vehicle' },
  { step: 5, agentId: 'mission-planner', title: 'Mission Planner Builds Coordinated Mission' },
  { step: 6, agentId: 'central-orchestrator', title: 'Central Orchestrator Publishes Relief Plan' },
  { step: 7, agentId: 'fleet-coord', title: 'Live Operations Dispatches Convoy In Transit' },
  { step: 8, agentId: 'central-orchestrator', title: 'Relief Delivery Verified & Stock Committed' },
];

export function SimulationLabPage() {
  const {
    state,
    geminiConfigured,
    swarmRunning,
    activeAgentStage,
    simStatus,
    simCurrentStep,
    simLastOutput,
    simActivityFeed,
    resetCounter,
    startSimulation,
    pauseSimulation,
    resumeSimulation,
    stepSimulationNext,
    resetSimulation,
    setActiveSection,
    setSelectedMissionId,
    selectedIncidentId,
    setSelectedIncidentId,
  } = useSwarm();

  const [disasterType, setDisasterType] = useState<DisasterType>(
    INDIAN_FLOOD_DEMO_SCENARIO.disasterType
  );
  const [locationName, setLocationName] = useState(
    INDIAN_FLOOD_DEMO_SCENARIO.locationName
  );
  const [severity, setSeverity] = useState<SeverityLevel>(
    INDIAN_FLOOD_DEMO_SCENARIO.severity
  );
  const [affectedPopulation, setAffectedPopulation] = useState(
    String(INDIAN_FLOOD_DEMO_SCENARIO.affectedPopulation)
  );
  const [food, setFood] = useState(String(INDIAN_FLOOD_DEMO_SCENARIO.requiredResources.food));
  const [water, setWater] = useState(String(INDIAN_FLOOD_DEMO_SCENARIO.requiredResources.water));
  const [medicine, setMedicine] = useState(
    String(INDIAN_FLOOD_DEMO_SCENARIO.requiredResources.medicine)
  );
  const [blankets, setBlankets] = useState(
    String(INDIAN_FLOOD_DEMO_SCENARIO.requiredResources.blankets)
  );
  const [useGeminiAI, setUseGeminiAI] = useState(true);
  const [validationError, setValidationError] = useState('');
  const [inspectedStep, setInspectedStep] = useState<number>(6);

  useEffect(() => {
    if (!selectedIncidentId || simStatus === 'running') return;
    const linked = state.incidents.find((i) => i.id === selectedIncidentId);
    if (!linked) return;
    setDisasterType(linked.disasterType === 'Landslide' ? 'Flood' : linked.disasterType);
    setLocationName(linked.locationName);
    setSeverity(linked.severity);
    setAffectedPopulation(String(linked.affectedPopulation));
    setFood(String(linked.requiredResources.food));
    setWater(String(linked.requiredResources.water));
    setMedicine(String(linked.requiredResources.medicine));
    setBlankets(String(linked.requiredResources.blankets));
    setValidationError('');
  }, [selectedIncidentId, simStatus, state.incidents]);

  useEffect(() => {
    if (resetCounter === 0) return;
    setInspectedStep(6);
    setValidationError('');
    setDisasterType('Flood');
    setLocationName(NAGAPATTINAM_VILLAGE_PRESETS[0].locationName);
    setSeverity(NAGAPATTINAM_VILLAGE_PRESETS[0].severity);
    setAffectedPopulation(String(NAGAPATTINAM_VILLAGE_PRESETS[0].population));
    setFood(String(NAGAPATTINAM_VILLAGE_PRESETS[0].food));
    setWater(String(NAGAPATTINAM_VILLAGE_PRESETS[0].water));
    setMedicine(String(NAGAPATTINAM_VILLAGE_PRESETS[0].medicine));
    setBlankets(String(NAGAPATTINAM_VILLAGE_PRESETS[0].blankets));
  }, [resetCounter]);

  const buildSimulationInput = (): SimulationInput | null => {
    if (!locationName.trim()) {
      setValidationError('Please enter an emergency location.');
      return null;
    }
    const pop = Number(affectedPopulation);
    if (!Number.isFinite(pop) || pop <= 0) {
      setValidationError('Affected population must be greater than zero.');
      return null;
    }
    setValidationError('');
    return {
      disasterType,
      locationName: locationName.trim(),
      severity,
      affectedPopulation: Math.round(pop),
      requiredResources: {
        food: Math.max(0, Number(food) || 0),
        water: Math.max(0, Number(water) || 0),
        medicine: Math.max(0, Number(medicine) || 0),
        blankets: Math.max(0, Number(blankets) || 0),
        kits: Math.max(100, Math.round((Number(food) || 500) * 0.25)),
      },
      useGeminiAI,
    };
  };

  const handleStartSimulation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const input = buildSimulationInput();
    if (!input) return;
    await startSimulation(input);
  };

  const handleStepNext = async () => {
    const input = buildSimulationInput();
    if (!input) return;
    await stepSimulationNext(input);
  };

  const applyPreset = (preset: (typeof NAGAPATTINAM_VILLAGE_PRESETS)[number]) => {
    setDisasterType('Flood');
    setLocationName(preset.locationName);
    setSeverity(preset.severity);
    setAffectedPopulation(String(preset.population));
    setFood(String(preset.food));
    setWater(String(preset.water));
    setMedicine(String(preset.medicine));
    setBlankets(String(preset.blankets));
    setValidationError('');
  };

  const handleLoadFloodDemo = () => {
    applyPreset(NAGAPATTINAM_VILLAGE_PRESETS[0]);
  };

  const progressPct = Math.round((simCurrentStep / 8) * 100);
  const trackedMission = useMemo(() => {
    if (!simLastOutput) return null;
    return (
      state.missions.find((m) => m.id === simLastOutput.mission.id) ?? simLastOutput.mission
    );
  }, [simLastOutput, state.missions]);

  const activeSummary = useMemo(() => {
    if (!simLastOutput) return undefined;
    if (inspectedStep === 7 && simCurrentStep >= 7 && trackedMission) {
      return {
        step: 7,
        agentId: 'fleet-coord' as const,
        title: 'Live Operations Convoy Launch',
        detail: `${trackedMission.vehicleCallsign ?? 'Assigned convoy'} dispatched from ${trackedMission.warehouseName} along ${trackedMission.routeName} (${trackedMission.distanceKm} km, safety ${trackedMission.safetyScore}/100).`,
        score: trackedMission.safetyScore,
      };
    }
    if (inspectedStep === 8 && simCurrentStep >= 8 && trackedMission) {
      return {
        step: 8,
        agentId: 'central-orchestrator' as const,
        title: 'Relief Delivery Verified & Stock Committed',
        detail: `Mission ${trackedMission.id} reached ${trackedMission.locationName} (${trackedMission.status}, 100% delivered). Reserved warehouse units were permanently deducted and ${trackedMission.vehicleCallsign ?? 'the relief unit'} returned Available.`,
        score: 100,
      };
    }
    return simLastOutput.stepSummaries.find((s) => s.step === inspectedStep);
  }, [inspectedStep, simCurrentStep, simLastOutput, trackedMission]);

  const combinedLogs = useMemo(() => {
    if (simActivityFeed.length > 0) return simActivityFeed;
    return state.executionLogs.slice(0, 8).map((l, idx) => ({
      id: l.id,
      timestamp: l.timestamp,
      step: Math.max(1, 6 - idx),
      actor: l.agentId,
      message: l.message,
      tone: (l.level === 'critical'
        ? 'critical'
        : l.level === 'warning'
          ? 'warning'
          : l.level === 'success'
            ? 'success'
            : 'info') as 'info' | 'success' | 'warning' | 'critical',
    }));
  }, [simActivityFeed, state.executionLogs]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Emergency Simulation Lab"
        subtitle="Execute, pause, resume, step through, and reset the complete Nagapattinam District autonomous flood response workflow from hazard detection to verified relief delivery."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleLoadFloodDemo}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#00E5FF]/50 bg-[#0D1628] text-[#00E5FF] hover:bg-[#00E5FF]/15 transition-colors"
            >
              Load Flood Demo (Nagapattinam)
            </button>
            <StatusIndicator
              label={
                geminiConfigured
                  ? 'Gemini API Reasoning Enabled'
                  : 'Rule-Based Simulation Fallback Active'
              }
              tone={geminiConfigured ? 'info' : 'warning'}
            />
          </div>
        }
      />

      {/* Interactive Simulation Transport & Progress Strip */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#00E5FF]">
                <Activity className="w-4 h-4" />
                <span>SIMULATION CONTROLLER</span>
              </span>
              <StatusIndicator
                label={
                  simStatus === 'running'
                    ? 'Running'
                    : simStatus === 'paused'
                      ? 'Paused'
                      : simStatus === 'completed'
                        ? 'Completed'
                        : 'Idle Standby'
                }
                tone={
                  simStatus === 'running'
                    ? 'info'
                    : simStatus === 'paused'
                      ? 'warning'
                      : simStatus === 'completed'
                        ? 'success'
                        : 'neutral'
                }
              />
              <span className="text-xs font-mono text-slate-300">
                Stage {simCurrentStep}/8 ({progressPct}%)
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {activeAgentStage
                ? activeAgentStage.label
                : simStatus === 'paused'
                  ? `Paused at Stage ${simCurrentStep}/8 — click Resume Simulation or Step Next Agent.`
                  : simStatus === 'completed'
                    ? 'Complete end-to-end flood workflow finished; telemetry synced across all modules.'
                    : 'Ready to run full autonomous workflow or execute agent stages one step at a time.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={swarmRunning}
              onClick={() => void handleStartSimulation()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                swarmRunning
                  ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                  : 'bg-[#00E5FF] hover:bg-cyan-300 text-[#070B14]'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Simulation</span>
            </button>

            <button
              type="button"
              disabled={simStatus !== 'running'}
              onClick={pauseSimulation}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                simStatus === 'running'
                  ? 'border-[#F59E0B] bg-[#1D160B] hover:bg-[#2A200E] text-[#F59E0B]'
                  : 'border-slate-800 bg-[#0B111E] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>

            <button
              type="button"
              disabled={simStatus !== 'paused'}
              onClick={() => void resumeSimulation()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                simStatus === 'paused'
                  ? 'border-[#10B981] bg-[#0B1F19] hover:bg-[#102E24] text-[#10B981]'
                  : 'border-slate-800 bg-[#0B111E] text-slate-500 cursor-not-allowed'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>

            <button
              type="button"
              disabled={swarmRunning}
              onClick={() => void handleStepNext()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                swarmRunning
                  ? 'border-slate-800 bg-[#0B111E] text-slate-500 cursor-not-allowed'
                  : 'border-[#2563EB]/70 bg-[#101D36] hover:bg-[#15284A] text-blue-200'
              }`}
            >
              <StepForward className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>Step Next Agent</span>
            </button>

            <button
              type="button"
              onClick={() => void resetSimulation()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#070B14] hover:border-slate-500 text-slate-200 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Simulation</span>
            </button>
          </div>
        </div>

        <div className="mt-3 w-full h-2 bg-[#070B14] rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full transition-all duration-300 ${
              simStatus === 'completed'
                ? 'bg-[#10B981]'
                : simStatus === 'paused'
                  ? 'bg-[#F59E0B]'
                  : 'bg-[#00E5FF]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Simulation Scenario Builder */}
        <Panel className="xl:col-span-5 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-100">
            Nagapattinam Flood Scenario Parameters
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Simulated disaster inputs drive real inventory reservations, roadblock avoidance, vehicle dispatch, and delivery completion.
          </p>

          {/* Village Presets */}
          <div className="mt-4">
            <div className="text-[11px] font-mono text-slate-400 mb-1.5">
              QUICK TARGET SECTOR (NAGAPATTINAM DISTRICT)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {NAGAPATTINAM_VILLAGE_PRESETS.map((p) => (
                <button
                  key={p.locationName}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`px-2.5 py-1 text-[11px] rounded border transition-colors ${
                    locationName === p.locationName
                      ? 'bg-[#00E5FF]/15 border-[#00E5FF] text-[#00E5FF]'
                      : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={(e) => void handleStartSimulation(e)} className="mt-5 space-y-4">
            {validationError && (
              <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                {validationError}
              </div>
            )}

            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">
                Select Disaster Type
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SIM_DISASTER_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setDisasterType(type)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                      disasterType === type
                        ? 'bg-[#00E5FF]/15 border-[#00E5FF] text-[#00E5FF]'
                        : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="sim-location" className="block text-xs font-medium text-slate-300 mb-1.5">
                Emergency Location
              </label>
              <input
                id="sim-location"
                list="sim-locations"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="Select preset or type regional sector"
                className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
              />
              <datalist id="sim-locations">
                {Object.keys(PRESET_LOCATIONS).map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sim-severity" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Flood Severity
                </label>
                <select
                  id="sim-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                >
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s === 'Moderate' ? 'Moderate (Medium)' : s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-population" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Affected Population
                </label>
                <input
                  id="sim-population"
                  type="number"
                  min={1}
                  value={affectedPopulation}
                  onChange={(e) => setAffectedPopulation(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-food" className="block text-xs font-medium text-slate-400 mb-1">
                  Required Food (pkgs)
                </label>
                <input
                  id="sim-food"
                  type="number"
                  min={0}
                  value={food}
                  onChange={(e) => setFood(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
              <div>
                <label htmlFor="sim-water" className="block text-xs font-medium text-slate-400 mb-1">
                  Required Drinking Water (L)
                </label>
                <input
                  id="sim-water"
                  type="number"
                  min={0}
                  value={water}
                  onChange={(e) => setWater(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
              <div>
                <label htmlFor="sim-medicine" className="block text-xs font-medium text-slate-400 mb-1">
                  Required Medicine (kits)
                </label>
                <input
                  id="sim-medicine"
                  type="number"
                  min={0}
                  value={medicine}
                  onChange={(e) => setMedicine(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
              <div>
                <label htmlFor="sim-blankets" className="block text-xs font-medium text-slate-400 mb-1">
                  Required Blankets
                </label>
                <input
                  id="sim-blankets"
                  type="number"
                  min={0}
                  value={blankets}
                  onChange={(e) => setBlankets(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#070B14] border border-slate-800 cursor-pointer">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
                <span>Use Gemini AI reasoning when available (transparent fallback otherwise)</span>
              </div>
              <input
                type="checkbox"
                checked={useGeminiAI}
                onChange={(e) => setUseGeminiAI(e.target.checked)}
                className="accent-[#00E5FF]"
              />
            </label>

            <button
              type="submit"
              disabled={swarmRunning}
              className="w-full py-3 px-5 rounded-xl font-semibold text-sm tracking-wide bg-[#00E5FF] hover:bg-cyan-300 disabled:opacity-60 text-[#070B14] shadow-[0_0_24px_rgba(0,229,255,0.4)] transition-all flex items-center justify-center gap-2"
            >
              {swarmRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>EXECUTING STAGE {Math.max(1, simCurrentStep)}/8...</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  <span>RUN COMPLETE EMERGENCY WORKFLOW</span>
                </>
              )}
            </button>
          </form>
        </Panel>

        {/* Right: 8-Step Animated Execution Timeline, Mission Result & Live Logs */}
        <div className="xl:col-span-7 space-y-5">
          <Panel className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  8-Stage End-to-End Autonomous Timeline
                </h2>
                <p className="text-xs text-slate-400">
                  From hazard detection and multi-agent collaboration through live convoy launch and delivery confirmation
                </p>
              </div>
              {simLastOutput && (
                <StatusIndicator
                  label={
                    simLastOutput.reasoningSource === 'gemini-api'
                      ? 'Gemini AI Reasoning'
                      : 'Rule-Based Fallback'
                  }
                  tone={simLastOutput.reasoningSource === 'gemini-api' ? 'info' : 'warning'}
                />
              )}
            </div>

            {simLastOutput?.geminiError && (
              <div className="mt-4 p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#F59E0B]">
                Notice: {simLastOutput.geminiError}
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TIMELINE_STEPS.map((st) => {
                const isDone = simCurrentStep >= st.step;
                const isActive = swarmRunning && activeAgentStage?.step === st.step;
                const stepOutput = simLastOutput?.stepSummaries.find((s) => s.step === st.step);
                const canInspect = Boolean(simLastOutput) && (st.step <= 6 || isDone);
                const isSelected = inspectedStep === st.step && canInspect;

                return (
                  <button
                    key={st.step}
                    type="button"
                    disabled={!canInspect}
                    onClick={() => canInspect && setInspectedStep(st.step)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'bg-[#0D1628] border-[#00E5FF]'
                        : isActive
                          ? 'bg-[#0D1628] border-[#2563EB]'
                          : isDone
                            ? 'bg-[#0B111E] border-slate-700 hover:border-slate-600'
                            : 'bg-[#070B14] border-slate-800/70 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#00E5FF]">
                        STAGE {st.step}
                      </span>
                      {isActive ? (
                        <Loader2 className="w-4 h-4 text-[#00E5FF] animate-spin" />
                      ) : isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                    <div className="mt-1.5 text-sm font-medium text-slate-100">
                      {st.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-400 flex items-center justify-between">
                      <span className="font-mono">{st.agentId}</span>
                      {stepOutput?.score !== undefined && (
                        <span className="font-mono text-slate-200">
                          Score {stepOutput.score}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </Panel>

          {/* Generated Mission Summary Card */}
          {simLastOutput && trackedMission && (
            <Panel className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
                <div>
                  <div className="text-xs font-mono text-[#00E5FF]">
                    {trackedMission.id} · {simLastOutput.incident.id}
                  </div>
                  <h3 className="mt-0.5 text-lg font-semibold text-slate-50">
                    {simLastOutput.incident.title}
                  </h3>
                </div>
                <StatusIndicator
                  label={trackedMission.priority}
                  tone={priorityTone(trackedMission.priority)}
                />
              </div>

              {activeSummary && (
                <div className="p-4 rounded-xl bg-[#0B111E] border border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono text-[#00E5FF]">
                      Inspected Stage {activeSummary.step}: {activeSummary.title}
                    </span>
                    <span className="font-mono">{activeSummary.agentId}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-200 leading-relaxed">
                    {activeSummary.detail}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Selected Depot</div>
                  <div className="mt-1 font-medium text-slate-100 truncate">
                    {trackedMission.warehouseName}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Assigned Vehicle</div>
                  <div className="mt-1 font-mono text-slate-100">
                    {trackedMission.vehicleCallsign ?? 'Queued'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Route & Safety</div>
                  <div className="mt-1 font-mono text-[#10B981]">
                    {trackedMission.distanceKm} km · {trackedMission.safetyScore}/100
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Live Mission Status</div>
                  <div className="mt-1 font-medium text-[#00E5FF]">
                    {trackedMission.status} ({trackedMission.progressPercent}%)
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIncidentId(simLastOutput.incident.id);
                    setSelectedMissionId(trackedMission.id);
                    setActiveSection('live-map');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Inspect Route on Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMissionId(trackedMission.id);
                    setActiveSection('decision-intelligence');
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF]"
                >
                  Inspect Decision Scores
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMissionId(trackedMission.id);
                    setActiveSection('mission-control');
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF]"
                >
                  Open in Mission Control
                </button>
              </div>
            </Panel>
          )}

          {/* Live Simulation Activity & Decision Log */}
          <Panel className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Live Simulation Activity & Decision Log
                </h3>
                <p className="text-xs text-slate-400">
                  Real-time audit stream of agent triggers, stock locks, route calculations, and delivery completions
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {combinedLogs.length} events
              </span>
            </div>
            <div className="mt-3 space-y-2 max-h-60 overflow-y-auto pr-1">
              {combinedLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#00E5FF]">
                        STAGE {entry.step}
                      </span>
                      <span className="font-medium text-slate-200">{entry.actor}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      {formatUtcTime(entry.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{entry.message}</p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
