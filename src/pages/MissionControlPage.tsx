import React, { useMemo, useState } from 'react';
import { CheckCircle2, MapPin, Truck } from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { isVehicleAvailableForMission } from '../services/fleetService';
import { getTotalUnits, SUPPLY_KEYS, SUPPLY_LABELS } from '../services/inventoryService';
import { MISSION_STATUS_ORDER } from '../services/missionService';
import type { MissionStatus } from '../types/logistics';
import {
  formatUtcTime,
  Panel,
  priorityTone,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

export function MissionControlPage() {
  const {
    state,
    selectedMissionId,
    setSelectedMissionId,
    changeMissionStatus,
    assignVehicle,
    setActiveSection,
    globalSearch,
  } = useSwarm();

  const [statusFilter, setStatusFilter] = useState<'All' | MissionStatus>('All');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [actionError, setActionError] = useState('');

  const q = globalSearch.trim().toLowerCase();
  const filteredMissions = useMemo(() => {
    return state.missions.filter((m) => {
      if (statusFilter !== 'All' && m.status !== statusFilter) return false;
      if (
        q &&
        !m.id.toLowerCase().includes(q) &&
        !m.locationName.toLowerCase().includes(q) &&
        !m.warehouseName.toLowerCase().includes(q) &&
        !m.incidentTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [globalSearch, state.missions, statusFilter]);

  const activeMission =
    state.missions.find((m) => m.id === selectedMissionId) ??
    filteredMissions[0] ??
    state.missions[0];

  const availableVehicles = state.fleet.filter((v) =>
    isVehicleAvailableForMission(v, state.missions, activeMission?.id)
  );

  const handleStatusChange = (missionId: string, nextStatus: MissionStatus) => {
    const res = changeMissionStatus(missionId, nextStatus);
    if (!res.ok) {
      setActionError(res.error ?? 'Could not transition mission status.');
    } else {
      setActionError('');
    }
  };

  const handleAssignVehicle = () => {
    if (!activeMission) return;
    const vId = selectedVehicleId || availableVehicles[0]?.id;
    if (!vId) {
      setActionError('No available vehicles to assign.');
      return;
    }
    const res = assignVehicle(vId, activeMission.id);
    if (!res.ok) {
      setActionError(res.error ?? 'Vehicle assignment failed.');
    } else {
      setActionError('');
      setSelectedVehicleId('');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Relief Mission Control"
        subtitle="Coordinate end-to-end relief dispatches from approval and vehicle assignment to delivery completion."
      />

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#101827] border border-slate-800 rounded-lg w-fit">
        {(['All', ...MISSION_STATUS_ORDER] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Missions List */}
        <div className="xl:col-span-7 space-y-3">
          {filteredMissions.map((m) => {
            const isSelected = activeMission?.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedMissionId(m.id);
                  setActionError('');
                }}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-[#0D1628] border-[#00E5FF]'
                    : 'bg-[#101827] border-slate-800/90 hover:border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-[#00E5FF]">{m.id}</span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-400">{m.incidentId}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusIndicator label={m.priority} tone={priorityTone(m.priority)} />
                    <StatusIndicator
                      label={m.status}
                      tone={
                        m.status === 'Delivered'
                          ? 'success'
                          : m.status === 'In Transit'
                            ? 'info'
                            : 'warning'
                      }
                    />
                  </div>
                </div>

                <div className="mt-2 text-sm font-semibold text-slate-100">
                  {m.incidentTitle}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <span>Depot: {m.warehouseName}</span>
                  <span>Vehicle: {m.vehicleCallsign ?? 'Unassigned'}</span>
                  <span className="font-mono">
                    {getTotalUnits(m.allocatedResources).toLocaleString()} units
                  </span>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1">
                    <span>{m.routeName}</span>
                    <span>{m.progressPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#070B14] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#00E5FF] transition-all"
                      style={{ width: `${m.progressPercent}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mission Details Panel */}
        <div className="xl:col-span-5">
          {activeMission && (
            <Panel className="p-5 sm:p-6 space-y-5 sticky top-4">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800/80">
                <div>
                  <div className="font-mono text-xs text-[#00E5FF]">
                    {activeMission.id} · {activeMission.locationName}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-100">
                    {activeMission.incidentTitle}
                  </h2>
                </div>
                <StatusIndicator
                  label={activeMission.status}
                  tone={
                    activeMission.status === 'Delivered'
                      ? 'success'
                      : activeMission.status === 'In Transit'
                        ? 'info'
                        : 'warning'
                  }
                />
              </div>

              {actionError && (
                <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                  {actionError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Selected Warehouse</div>
                  <div className="mt-1 font-medium text-slate-100">
                    {activeMission.warehouseName}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Assigned Vehicle</div>
                  <div className="mt-1 font-mono text-slate-100">
                    {activeMission.vehicleCallsign ?? 'Awaiting Assignment'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Recommended Route</div>
                  <div className="mt-1 font-medium text-slate-200">
                    {activeMission.routeName}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800">
                  <div className="text-slate-400">Distance & Safety</div>
                  <div className="mt-1 font-mono text-[#10B981]">
                    {activeMission.distanceKm} km · {activeMission.safetyScore}/100
                  </div>
                </div>
              </div>

              {/* Allocated Resources */}
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">
                  Allocated Relief Cargo
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center font-mono text-xs">
                  {SUPPLY_KEYS.map((k) => (
                    <div
                      key={k}
                      className="p-2 rounded-lg bg-[#0B111E] border border-slate-800"
                    >
                      <div className="text-[10px] font-sans text-slate-400">
                        {SUPPLY_LABELS[k].label.split(' ')[0]}
                      </div>
                      <div className="mt-1 font-semibold text-slate-100">
                        {activeMission.allocatedResources[k].toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Vehicle Assignment if unassigned */}
              {activeMission.status !== 'Delivered' && !activeMission.vehicleId && (
                <div className="p-3.5 rounded-xl bg-[#0B111E] border border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                    <Truck className="w-4 h-4 text-[#00E5FF]" />
                    <span>Assign Available Relief Vehicle</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Choose available vehicle"
                      value={selectedVehicleId || availableVehicles[0]?.id || ''}
                      onChange={(e) => setSelectedVehicleId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-100"
                    >
                      {availableVehicles.length === 0 ? (
                        <option value="">No idle vehicles available</option>
                      ) : (
                        availableVehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.callsign} · {v.type} ({v.capacityTons}t)
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handleAssignVehicle}
                      disabled={availableVehicles.length === 0}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#00E5FF] disabled:opacity-50 text-[#070B14]"
                    >
                      Assign
                    </button>
                  </div>
                </div>
              )}

              {/* Lifecycle Stage Transitions */}
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">
                  Update Mission Status
                </div>
                <div className="flex flex-wrap gap-2">
                  {MISSION_STATUS_ORDER.map((st) => {
                    const isCurrent = activeMission.status === st;
                    const isLocked = activeMission.status === 'Delivered';
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleStatusChange(activeMission.id, st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          isCurrent
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : isLocked
                              ? 'bg-[#070B14] border-slate-800 text-slate-600 cursor-not-allowed'
                              : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Delivery Progress Timeline */}
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2.5">
                  Delivery Progress Timeline
                </div>
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {activeMission.timeline.map((evt) => (
                    <div
                      key={evt.id}
                      className="flex items-start gap-2.5 text-xs p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-100">{evt.status}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatUtcTime(evt.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-300">{evt.label}</p>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Actor: {evt.actor}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSection('live-map')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF]"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#00E5FF]" />
                  <span>Track on Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('decision-intelligence')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF]"
                >
                  Inspect AI Rationale
                </button>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
