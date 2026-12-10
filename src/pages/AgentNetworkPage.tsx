import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  FlaskConical,
  Loader2,
  MapPin,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { INDIAN_FLOOD_DEMO_SCENARIO } from '../services/agentEngine';
import type { AgentId, AgentRunStatus } from '../types/logistics';
import {
  formatUtcTime,
  Panel,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

const AGENT_COLORS: Record<AgentId, string> = {
  'disaster-monitor': '#EF4444',
  'supply-intel': '#00E5FF',
  'route-optimizer': '#2563EB',
  'fleet-coord': '#10B981',
  'mission-planner': '#F59E0B',
  'central-orchestrator': '#8B5CF6',
};

const PIPELINE_ORDER: AgentId[] = [
  'disaster-monitor',
  'supply-intel',
  'route-optimizer',
  'fleet-coord',
  'mission-planner',
  'central-orchestrator',
];

function formatAgentStatusLabel(status: AgentRunStatus): string {
  if (status === 'Analyzing') return 'Analysing';
  return status;
}

function statusTone(status: AgentRunStatus): 'neutral' | 'info' | 'success' | 'critical' {
  switch (status) {
    case 'Analyzing':
      return 'info';
    case 'Completed':
      return 'success';
    case 'Failed':
      return 'critical';
    case 'Idle':
    default:
      return 'neutral';
  }
}

function renderStatusIcon(status: AgentRunStatus) {
  if (status === 'Analyzing') {
    return <Loader2 className="w-3.5 h-3.5 text-[#00E5FF] animate-spin shrink-0" />;
  }
  if (status === 'Completed') {
    return <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />;
  }
  if (status === 'Failed') {
    return <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />;
  }
  return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

export function AgentNetworkPage() {
  const {
    state,
    geminiConfigured,
    swarmRunning,
    activeAgentStage,
    resetAgentsToIdle,
    executeEmergencySimulation,
    setActiveSection,
    setSelectedMissionId,
    setSelectedIncidentId,
  } = useSwarm();

  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>('central-orchestrator');
  const [logFilter, setLogFilter] = useState<'all' | AgentId>('all');
  const [useGeminiForDemo, setUseGeminiForDemo] = useState(true);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);

  const traces = useMemo(() => {
    const list = state.orchestrationHistory ?? [];
    if (list.length > 0) return list;
    return state.latestOrchestrationTrace ? [state.latestOrchestrationTrace] : [];
  }, [state.latestOrchestrationTrace, state.orchestrationHistory]);

  const activeTrace =
    traces.find((t) => t.traceId === selectedTraceId) ??
    state.latestOrchestrationTrace ??
    traces[0] ??
    null;

  const orderedAgents = useMemo(() => {
    return PIPELINE_ORDER.map((id) => state.agents.find((a) => a.id === id)).filter(
      (a): a is NonNullable<typeof a> => Boolean(a)
    );
  }, [state.agents]);

  const selectedAgent =
    state.agents.find((a) => a.id === selectedAgentId) ?? state.agents[0];
  const selectedRunRecord =
    activeTrace?.agentRuns.find((r) => r.agentId === selectedAgentId) ?? null;

  const targetMission =
    (activeTrace && state.missions.find((m) => m.id === activeTrace.missionId)) ??
    state.missions[0] ??
    null;

  const filteredLogs = state.executionLogs.filter(
    (l) => logFilter === 'all' || l.agentId === logFilter
  );

  const handleRunIndianFloodDemo = async () => {
    if (swarmRunning) return;
    setSelectedTraceId(null);
    await executeEmergencySimulation({
      ...INDIAN_FLOOD_DEMO_SCENARIO,
      useGeminiAI: useGeminiForDemo,
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Multi-Agent AI Coordination Network"
        subtitle="Central AI Orchestrator coordinating five specialised agents through a shared emergency incident context from hazard detection to coordinated relief delivery mission."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusIndicator
              label={
                geminiConfigured
                  ? 'Gemini API Reasoning Configured'
                  : 'Rule-Based Fallback Mode (No API Key)'
              }
              tone={geminiConfigured ? 'info' : 'warning'}
            />
            <button
              type="button"
              disabled={swarmRunning}
              onClick={resetAgentsToIdle}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#101827] hover:border-slate-500 disabled:opacity-50 text-slate-200 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Set Agents Idle</span>
            </button>
            <button
              type="button"
              disabled={swarmRunning}
              onClick={() => void handleRunIndianFloodDemo()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#00E5FF] hover:bg-cyan-300 disabled:opacity-60 text-[#070B14] shadow-[0_0_24px_rgba(0,229,255,0.35)] transition-colors whitespace-nowrap"
            >
              {swarmRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {swarmRunning
                  ? 'Orchestrating Swarm...'
                  : 'Run Flood Demo (Nagapattinam District)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('simulation-lab')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#101827] hover:border-[#00E5FF] text-slate-200 transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[#8B5CF6]" />
              <span>Custom Scenario</span>
            </button>
          </div>
        }
      />

      {/* Demo Controls & Live Workflow Status Bar */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[#00E5FF]">
              <Activity className="w-4 h-4" />
              <span>SHARED CONTEXT PIPELINE</span>
            </span>
            <span className="text-slate-400">
              Emergency Incident → Disaster Monitoring → Supply Intelligence → Route Optimization → Fleet Coordination → Mission Planning → Central Orchestrator → Relief Mission
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer px-2.5 py-1.5 rounded-lg bg-[#070B14] border border-slate-800">
              <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
              <input
                type="checkbox"
                checked={useGeminiForDemo}
                onChange={(e) => setUseGeminiForDemo(e.target.checked)}
                className="accent-[#00E5FF]"
              />
              <span>Use Gemini AI (with fallback)</span>
            </label>

            {traces.length > 1 && (
              <select
                aria-label="Select orchestration run trace"
                value={activeTrace?.traceId ?? ''}
                onChange={(e) => setSelectedTraceId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 font-mono"
              >
                {traces.map((t) => (
                  <option key={t.traceId} value={t.traceId}>
                    {t.missionId} · {t.incidentId} ({t.reasoningSource === 'gemini-api' ? 'Gemini' : 'Fallback'})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Live Running Banner OR Progress Strip */}
        {activeAgentStage ? (
          <div className="mt-4 p-3 rounded-lg bg-[#0D1628] border border-[#00E5FF]/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-slate-100">
              <Loader2 className="w-4 h-4 text-[#00E5FF] animate-spin shrink-0" />
              <span className="font-mono text-[#00E5FF]">
                STAGE {activeAgentStage.step}/6
              </span>
              <span>{activeAgentStage.label}</span>
            </div>
            <div className="w-36 h-1.5 bg-[#070B14] rounded-full overflow-hidden shrink-0">
              <div
                className="h-full bg-[#00E5FF] transition-all"
                style={{ width: `${Math.round((activeAgentStage.step / 6) * 100)}%` }}
              />
            </div>
          </div>
        ) : activeTrace ? (
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-300">
              <span className="font-mono text-[#00E5FF]">{activeTrace.traceId}</span>
              <span aria-hidden="true">·</span>
              <span>
                Cycle Total:{' '}
                <strong className="font-mono text-slate-100">
                  {activeTrace.totalExecutionTimeMs} ms
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Engine:{' '}
                <strong
                  className={
                    activeTrace.reasoningSource === 'gemini-api'
                      ? 'text-[#00E5FF]'
                      : 'text-[#F59E0B]'
                  }
                >
                  {activeTrace.reasoningSource === 'gemini-api'
                    ? `Gemini AI (${activeTrace.modelName ?? 'gemini-4-hydrogen'})`
                    : 'Deterministic Rule-Based Fallback'}
                </strong>
              </span>
            </div>
            {activeTrace.geminiError && (
              <span className="text-[11px] text-[#F59E0B]">
                Fallback reason: {activeTrace.geminiError}
              </span>
            )}
          </div>
        ) : null}
      </Panel>

      {/* Interactive Collaborative Pipeline Cards (6 Agents in Workflow Sequence) */}
      <Panel className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Agent Collaboration Pipeline
            </h2>
            <p className="text-xs text-slate-400">
              Click any agent node to inspect the input received from shared context, decision produced, and execution timing
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Active Cycle: {targetMission ? `${targetMission.id} (${targetMission.status})` : 'Standby'}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orderedAgents.map((agent, idx) => {
            const isSelected = selectedAgentId === agent.id;
            const accent = AGENT_COLORS[agent.id];
            const runRec = activeTrace?.agentRuns.find((r) => r.agentId === agent.id);
            const execMs = agent.executionTimeMs ?? runRec?.executionTimeMs ?? 0;
            const isOrchestrator = agent.id === 'central-orchestrator';

            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => setSelectedAgentId(agent.id)}
                className={`relative p-4 rounded-xl border text-left transition-all flex flex-col justify-between ${
                  isSelected
                    ? isOrchestrator
                      ? 'bg-[#121933] border-[#8B5CF6] shadow-[0_0_20px_rgba(139,92,246,0.2)]'
                      : 'bg-[#0D1628] border-[#00E5FF] shadow-[0_0_20px_rgba(0,229,255,0.16)]'
                    : 'bg-[#0B111E] border-slate-800 hover:border-slate-600'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold"
                      style={{ color: accent }}
                    >
                      {isOrchestrator ? <Cpu className="w-3.5 h-3.5" /> : null}
                      <span>
                        {isOrchestrator ? 'STAGE 06 · HUB' : `STAGE 0${idx + 1}`}
                      </span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      {renderStatusIcon(agent.status)}
                      <StatusIndicator
                        label={formatAgentStatusLabel(agent.status)}
                        tone={statusTone(agent.status)}
                      />
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      {agent.name}
                    </h3>
                    {idx < orderedAgents.length - 1 && (
                      <ArrowRight
                        className="w-3.5 h-3.5 text-slate-600 hidden xl:block shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                    {agent.role}
                  </p>

                  <div className="mt-3 p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80 text-[11px] space-y-1">
                    <div className="text-slate-400 truncate">
                      <span className="text-slate-500 font-mono">TASK: </span>
                      <span className="text-slate-200">{agent.currentTask}</span>
                    </div>
                    {runRec && (
                      <div className="text-slate-400 line-clamp-2">
                        <span className="text-slate-500 font-mono">OUTPUT: </span>
                        <span className="text-slate-300">{runRec.summary}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>Exec: {execMs} ms</span>
                  <span>Decisions: {agent.decisionsCount}</span>
                  <span>{formatUtcTime(agent.lastRunAt)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </Panel>

      {/* Final Central Orchestrator Decision Card */}
      {activeTrace && targetMission && (
        <Panel className="p-5 sm:p-6 border-[#8B5CF6]/40 bg-gradient-to-br from-[#101827] to-[#0B1120]">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="text-[#8B5CF6]">FINAL CENTRAL ORCHESTRATOR DECISION</span>
                <span className="text-slate-600">·</span>
                <span className="text-[#00E5FF]">{targetMission.id}</span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-300">{targetMission.incidentId}</span>
              </div>
              <h2 className="mt-1 text-base sm:text-lg font-semibold text-slate-50">
                {targetMission.incidentTitle}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusIndicator
                label={
                  activeTrace.reasoningSource === 'gemini-api'
                    ? `Gemini AI (${activeTrace.modelName ?? 'gemini-4-hydrogen'})`
                    : 'Rule-Based Fallback Engine'
                }
                tone={activeTrace.reasoningSource === 'gemini-api' ? 'info' : 'warning'}
              />
              <StatusIndicator
                label={`Confidence ${targetMission.decision.overallConfidence}%`}
                tone="success"
              />
            </div>
          </div>

          <p className="mt-4 text-sm text-slate-200 leading-relaxed">
            {activeTrace.finalDecisionSummary}
          </p>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
              <div className="text-slate-400">Priority & Status</div>
              <div className="mt-1 font-semibold text-[#00E5FF]">
                {targetMission.priority} · {targetMission.status}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
              <div className="text-slate-400">Supply Depot</div>
              <div className="mt-1 font-medium text-slate-100 truncate">
                {targetMission.warehouseName}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
              <div className="text-slate-400">Safest Route & Risk</div>
              <div className="mt-1 font-mono text-[#10B981]">
                {targetMission.distanceKm} km · Risk {100 - targetMission.safetyScore}/100
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
              <div className="text-slate-400">Assigned Fleet</div>
              <div className="mt-1 font-mono text-slate-100">
                {targetMission.vehicleCallsign ?? 'Awaiting Release'}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedIncidentId(targetMission.incidentId);
                setSelectedMissionId(targetMission.id);
                setActiveSection('live-map');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Track Mission on Map</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMissionId(targetMission.id);
                setActiveSection('mission-control');
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF]"
            >
              Open in Mission Control
            </button>
          </div>
        </Panel>
      )}

      {/* Selected Agent Deep-Dive Inspector + Inter-Agent Communication */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Agent Inspector · {selectedAgent.name}
              </h2>
              <p className="text-xs text-slate-400 mt-1">{selectedAgent.role}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusIndicator
                label={formatAgentStatusLabel(selectedRunRecord?.status ?? selectedAgent.status)}
                tone={statusTone(selectedRunRecord?.status ?? selectedAgent.status)}
              />
              <span className="font-mono text-xs text-slate-300 bg-[#070B14] px-2 py-1 rounded border border-slate-800">
                {selectedRunRecord?.executionTimeMs ?? selectedAgent.executionTimeMs ?? 0} ms
              </span>
            </div>
          </div>

          {selectedRunRecord ? (
            <div className="mt-4 space-y-4">
              {selectedRunRecord.error && (
                <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedRunRecord.error}</span>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-slate-300 mb-1.5">
                  Input Received (from Shared Context)
                </div>
                <pre className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] font-mono text-cyan-200/90 whitespace-pre-wrap break-words leading-relaxed">
                  {JSON.stringify(selectedRunRecord.inputReceived, null, 2)}
                </pre>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-300 mb-1.5">
                  Decision Produced
                </div>
                <div className="p-3 rounded-lg bg-[#0B111E] border border-slate-800 text-xs text-slate-200 leading-relaxed mb-2">
                  {selectedRunRecord.summary}
                </div>
                <pre className="p-3 rounded-lg bg-[#070B14] border border-slate-800 text-[11px] font-mono text-emerald-200/90 whitespace-pre-wrap break-words leading-relaxed">
                  {JSON.stringify(selectedRunRecord.decisionProduced, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="mt-4 text-xs text-slate-400">
              Trigger a swarm cycle to inspect live input/output context packets for this agent.
            </div>
          )}
        </Panel>

        <Panel className="p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Agent-to-Agent Communication Bus
              </h2>
              <p className="text-xs text-slate-400">
                Structured sequential handoffs across the 6-node swarm
              </p>
            </div>
          </div>

          <div className="mt-3 space-y-3 max-h-[460px] overflow-y-auto pr-1">
            {state.agentMessages.slice(0, 12).map((msg) => (
              <div
                key={msg.id}
                className="p-3 rounded-lg bg-[#0B111E] border border-slate-800/80 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-[#00E5FF]">
                    {msg.fromAgent} → {msg.toAgent}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#070B14] border border-slate-800 text-slate-400 uppercase">
                    {msg.channel}
                  </span>
                  <span className="text-slate-500">{formatUtcTime(msg.timestamp)}</span>
                </div>
                <p className="mt-1.5 text-slate-200">{msg.summary}</p>
                <pre className="mt-2 p-2 rounded bg-[#070B14] text-[11px] font-mono text-slate-400 whitespace-pre-wrap break-all">
                  {JSON.stringify(msg.structuredPayload)}
                </pre>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Execution Logs */}
      <Panel className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Agent Execution Logs
            </h2>
            <p className="text-xs text-slate-400">
              Chronological audit trail of autonomous decisions and inventory/fleet updates
            </p>
          </div>
          <select
            aria-label="Filter execution logs by agent"
            value={logFilter}
            onChange={(e) => setLogFilter(e.target.value as 'all' | AgentId)}
            className="px-3 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-200"
          >
            <option value="all">All Agents</option>
            {orderedAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 divide-y divide-slate-800/70 max-h-80 overflow-y-auto">
          {filteredLogs.slice(0, 24).map((log) => (
            <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-slate-500 shrink-0">
                  {formatUtcTime(log.timestamp)}
                </span>
                <span className="font-mono text-[#00E5FF] shrink-0">{log.agentId}</span>
                <span className="text-slate-200">{log.message}</span>
              </div>
              <StatusIndicator
                label={log.level.toUpperCase()}
                tone={
                  log.level === 'critical'
                    ? 'critical'
                    : log.level === 'warning'
                      ? 'warning'
                      : log.level === 'success'
                        ? 'success'
                        : 'info'
                }
              />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
