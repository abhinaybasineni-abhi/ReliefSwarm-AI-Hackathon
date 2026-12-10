import React from 'react';
import { useSwarm } from '../context/SwarmContext';
import {
  Panel,
  priorityTone,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

export function DecisionIntelligencePage() {
  const { state, selectedMissionId, setSelectedMissionId } = useSwarm();

  const mission =
    state.missions.find((m) => m.id === selectedMissionId) ?? state.missions[0];

  if (!mission) return null;

  const { decision } = mission;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Decision Intelligence & Explainability"
        subtitle="Transparent scoring breakdown explaining priority rank, warehouse selection, stock allocation, route safety, and fleet assignment for each emergency mission."
      />

      {/* Disclaimer */}
      <div className="p-3.5 rounded-xl bg-[#0B111E] border border-slate-800 text-xs text-slate-300">
        Transparency Notice: Decision scores and route evaluations are generated from the system&apos;s simulated disaster telemetry and rule/AI reasoning inputs. They are decision-support explanations for simulation workflows and do not constitute real-world safety guarantees.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Mission Selector */}
        <Panel className="lg:col-span-4 p-4 space-y-2 h-fit">
          <div className="text-xs font-semibold text-slate-300 pb-2 border-b border-slate-800">
            Select Mission Audit Record
          </div>
          {state.missions.map((m) => {
            const active = m.id === mission.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMissionId(m.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#0D1628] border-[#00E5FF]'
                    : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#00E5FF]">{m.id}</span>
                  <span className="font-mono text-slate-400">
                    Confidence {m.decision.overallConfidence}%
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-100 truncate">
                  {m.incidentTitle}
                </div>
              </button>
            );
          })}
        </Panel>

        {/* Right: Detailed Decision Breakdown */}
        <div className="lg:col-span-8 space-y-5">
          <Panel className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono text-[#00E5FF]">{mission.id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{mission.incidentId}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Source:{' '}
                    {decision.reasoningSource === 'gemini-api'
                      ? `Gemini API (${decision.modelName ?? 'gemini-4-hydrogen'})`
                      : 'Rule-Based Logistics Engine'}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-semibold text-slate-50">
                  {mission.incidentTitle}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <StatusIndicator label={mission.priority} tone={priorityTone(mission.priority)} />
                <StatusIndicator
                  label={`Composite Score ${decision.overallConfidence}/100`}
                  tone="info"
                />
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {decision.factors.map((factor) => (
                <div
                  key={factor.dimension}
                  className="p-4 rounded-xl bg-[#0B111E] border border-slate-800/90"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-100">
                      {factor.dimension} Decision ·{' '}
                      <span className="text-[#00E5FF]">{factor.selectedOption}</span>
                    </div>
                    <span className="font-mono text-xs text-slate-200">
                      Score {factor.score}/100
                    </span>
                  </div>

                  <div className="mt-2 w-full h-1.5 bg-[#070B14] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB]"
                      style={{ width: `${factor.score}%` }}
                    />
                  </div>

                  <p className="mt-3 text-xs text-slate-200 leading-relaxed">
                    {factor.rationale}
                  </p>
                  <div className="mt-2 text-[11px] text-slate-400">
                    Alternatives evaluated: {factor.alternativesConsidered}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
