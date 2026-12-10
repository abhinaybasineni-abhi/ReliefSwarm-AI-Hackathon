import React, { useState } from 'react';
import { StepForward } from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { isVehicleAvailableForMission } from '../services/fleetService';
import type { VehicleStatus } from '../types/logistics';
import {
  Panel,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

export function FleetOperationsPage() {
  const {
    state,
    assignVehicle,
    changeVehicleStatus,
    advanceFleetTick,
    globalSearch,
  } = useSwarm();

  const [selectedMissionByVehicle, setSelectedMissionByVehicle] = useState<
    Record<string, string>
  >({});
  const [fleetError, setFleetError] = useState('');

  const assignableMissions = state.missions.filter((m) => m.status !== 'Delivered');
  const q = globalSearch.trim().toLowerCase();

  const fleet = state.fleet.filter(
    (v) =>
      !q ||
      v.id.toLowerCase().includes(q) ||
      v.callsign.toLowerCase().includes(q) ||
      v.type.toLowerCase().includes(q) ||
      v.currentLocationName.toLowerCase().includes(q)
  );

  const handleAssign = (vehicleId: string) => {
    const chosenMissionId =
      selectedMissionByVehicle[vehicleId] ||
      assignableMissions.find((m) => !m.vehicleId)?.id ||
      assignableMissions[0]?.id;

    if (!chosenMissionId) {
      setFleetError('No active missions available for vehicle assignment.');
      return;
    }

    const res = assignVehicle(vehicleId, chosenMissionId);
    if (!res.ok) {
      setFleetError(res.error ?? 'Conflict prevented vehicle assignment.');
    } else {
      setFleetError('');
    }
  };

  const handleStatusChange = (vehicleId: string, nextStatus: VehicleStatus) => {
    const res = changeVehicleStatus(vehicleId, nextStatus);
    if (!res.ok) {
      setFleetError(res.error ?? 'Could not update vehicle status.');
    } else {
      setFleetError('');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fleet Operations & Dispatch Coordination"
        subtitle="Manage relief vehicles, payload capacities, and active mission locks. Prevents any vehicle from taking conflicting active missions."
        action={
          <button
            type="button"
            onClick={advanceFleetTick}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
          >
            <StepForward className="w-4 h-4" />
            <span>Advance Transit Simulation</span>
          </button>
        }
      />

      {fleetError && (
        <div className="p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
          {fleetError}
        </div>
      )}

      <Panel className="p-4 sm:p-5">
        {/* Desktop Table (xl and above) */}
        <div className="hidden xl:block">
          <table className="w-full table-fixed text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="w-[15%] py-3 pr-3 font-medium">Vehicle ID & Callsign</th>
                <th className="w-[10%] py-3 pr-3 font-medium">Type</th>
                <th className="w-[11%] py-3 pr-3 font-medium text-right">Capacity</th>
                <th className="w-[18%] py-3 pr-3 font-medium">Current Location</th>
                <th className="w-[11%] py-3 pr-3 font-medium">Availability & Status</th>
                <th className="w-[12%] py-3 pr-3 font-medium">Assigned Mission</th>
                <th className="w-[23%] py-3 font-medium">Dispatch / Status Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {fleet.map((v) => {
                const isFree = isVehicleAvailableForMission(v, state.missions);
                const linkedMission = v.assignedMissionId
                  ? state.missions.find((m) => m.id === v.assignedMissionId)
                  : null;

                const defaultMissionChoice =
                  selectedMissionByVehicle[v.id] ||
                  assignableMissions.find((m) => !m.vehicleId)?.id ||
                  assignableMissions[0]?.id ||
                  '';

                return (
                  <tr key={v.id} className="hover:bg-slate-800/30 align-top">
                    <td className="py-3.5 pr-3">
                      <div className="font-mono text-xs text-[#00E5FF]">{v.id}</div>
                      <div className="font-semibold text-slate-100 break-words">{v.callsign}</div>
                    </td>
                    <td className="py-3.5 pr-3 text-xs text-slate-300 break-words">{v.type}</td>
                    <td className="py-3.5 pr-3 font-mono tabular-nums text-xs text-right text-slate-200 whitespace-nowrap">
                      {v.capacityTons}t · {v.maxUnits.toLocaleString()} u
                    </td>
                    <td className="py-3.5 pr-3 text-xs text-slate-300 break-words">
                      <div>{v.currentLocationName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Fuel {v.fuelPercent}% · {v.coordinates[0].toFixed(3)},{' '}
                        {v.coordinates[1].toFixed(3)}
                      </div>
                    </td>
                    <td className="py-3.5 pr-3">
                      <StatusIndicator
                        label={v.status}
                        tone={
                          v.status === 'Available'
                            ? 'success'
                            : v.status === 'In Transit'
                              ? 'info'
                              : v.status === 'Maintenance'
                                ? 'critical'
                                : 'warning'
                        }
                      />
                    </td>
                    <td className="py-3.5 pr-3 text-xs">
                      {linkedMission ? (
                        <div>
                          <span className="font-mono text-[#00E5FF]">
                            {linkedMission.id}
                          </span>
                          <div className="text-slate-400">
                            {linkedMission.status} ({linkedMission.progressPercent}%)
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-500">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Select mission for ${v.callsign}`}
                          value={defaultMissionChoice}
                          onChange={(e) =>
                            setSelectedMissionByVehicle((prev) => ({
                              ...prev,
                              [v.id]: e.target.value,
                            }))
                          }
                          className="px-2 py-1 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-200 max-w-[130px]"
                        >
                          {assignableMissions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id} ({m.locationName.split(' ')[0]})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleAssign(v.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                            isFree
                              ? 'bg-[#00E5FF]/15 border-[#00E5FF]/40 text-[#00E5FF] hover:bg-[#00E5FF]/25'
                              : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Assign
                        </button>
                        <select
                          aria-label={`Change delivery status for ${v.callsign}`}
                          value={v.status}
                          onChange={(e) =>
                            handleStatusChange(v.id, e.target.value as VehicleStatus)
                          }
                          className="px-2 py-1 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-200"
                        >
                          <option value="Available">Available</option>
                          <option value="Assigned">Assigned</option>
                          <option value="In Transit">In Transit</option>
                          <option value="Delivered">Delivered</option>
                          <option value="Maintenance">Maintenance</option>
                        </select>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile & Tablet Fleet Cards (< 1280px) */}
        <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
          {fleet.map((v) => {
            const isFree = isVehicleAvailableForMission(v, state.missions);
            const linkedMission = v.assignedMissionId
              ? state.missions.find((m) => m.id === v.assignedMissionId)
              : null;

            const defaultMissionChoice =
              selectedMissionByVehicle[v.id] ||
              assignableMissions.find((m) => !m.vehicleId)?.id ||
              assignableMissions[0]?.id ||
              '';

            return (
              <article
                key={v.id}
                className="p-4 rounded-xl bg-[#0B111E] border border-slate-800/90 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-800/70">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-[#00E5FF]">{v.id}</div>
                      <div className="text-sm font-semibold text-slate-100 break-words">
                        {v.callsign}
                      </div>
                      <div className="text-xs text-slate-400">{v.type}</div>
                    </div>
                    <StatusIndicator
                      label={v.status}
                      tone={
                        v.status === 'Available'
                          ? 'success'
                          : v.status === 'In Transit'
                            ? 'info'
                            : v.status === 'Maintenance'
                              ? 'critical'
                              : 'warning'
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-400">Capacity</div>
                      <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                        {v.capacityTons}t · {v.maxUnits.toLocaleString()} u
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Assigned Mission</div>
                      <div className="mt-0.5 text-slate-200">
                        {linkedMission ? (
                          <span>
                            <span className="font-mono text-[#00E5FF]">{linkedMission.id}</span>{' '}
                            <span className="text-slate-400">
                              ({linkedMission.progressPercent}%)
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <div className="text-slate-400">Current Location</div>
                      <div className="mt-0.5 text-slate-200 break-words">
                        {v.currentLocationName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Fuel {v.fuelPercent}% · {v.coordinates[0].toFixed(3)},{' '}
                        {v.coordinates[1].toFixed(3)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Select mission for ${v.callsign}`}
                    value={defaultMissionChoice}
                    onChange={(e) =>
                      setSelectedMissionByVehicle((prev) => ({
                        ...prev,
                        [v.id]: e.target.value,
                      }))
                    }
                    className="flex-1 min-w-[120px] px-2 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-200"
                  >
                    {assignableMissions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id} ({m.locationName.split(' ')[0]})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAssign(v.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                      isFree
                        ? 'bg-[#00E5FF]/15 border-[#00E5FF]/40 text-[#00E5FF] hover:bg-[#00E5FF]/25'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Assign
                  </button>
                  <select
                    aria-label={`Change delivery status for ${v.callsign}`}
                    value={v.status}
                    onChange={(e) =>
                      handleStatusChange(v.id, e.target.value as VehicleStatus)
                    }
                    className="px-2 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-200"
                  >
                    <option value="Available">Available</option>
                    <option value="Assigned">Assigned</option>
                    <option value="In Transit">In Transit</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </article>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
