import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, FlaskConical, MapPin } from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { getLowStockAlerts, getRemainingStock, getTotalUnits } from '../services/inventoryService';
import {
  formatUtcTime,
  MetricTile,
  Panel,
  priorityTone,
  SectionHeader,
  severityTone,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

export function CommandCenterPage() {
  const {
    state,
    setActiveSection,
    setSelectedMissionId,
    globalSearch,
    swarmRunning,
    simStatus,
    simCurrentStep,
    pauseSimulation,
    resumeSimulation,
    runEmergencyCampaignFromCommandCenter,
  } = useSwarm();

  const metrics = useMemo(() => {
    const activeEmergencies = state.incidents.filter((i) => i.status !== 'Resolved').length;
    const affectedPop = state.incidents
      .filter((i) => i.status !== 'Resolved')
      .reduce((sum, i) => sum + i.affectedPopulation, 0);
    const totalAvailableSupplies = state.warehouses.reduce(
      (sum, w) => sum + getTotalUnits(getRemainingStock(w)),
      0
    );
    const activeVehicles = state.fleet.filter(
      (v) => v.status === 'Assigned' || v.status === 'In Transit'
    ).length;
    const pendingRequests = state.missions.filter(
      (m) => m.status === 'Pending' || m.status === 'Approved'
    ).length;
    const completedDeliveries = state.missions.filter((m) => m.status === 'Delivered').length;

    return {
      activeEmergencies,
      affectedPop,
      totalAvailableSupplies,
      activeVehicles,
      pendingRequests,
      completedDeliveries,
    };
  }, [state]);

  const severityChartData = useMemo(() => {
    const counts = { Critical: 0, High: 0, Moderate: 0, Low: 0 };
    for (const inc of state.incidents) {
      counts[inc.severity] += 1;
    }
    return [
      { name: 'Critical', count: counts.Critical, color: '#EF4444' },
      { name: 'High', count: counts.High, color: '#F59E0B' },
      { name: 'Moderate', count: counts.Moderate, color: '#00E5FF' },
      { name: 'Low', count: counts.Low, color: '#10B981' },
    ];
  }, [state.incidents]);

  const resourceChartData = useMemo(() => {
    const totals = { food: 0, water: 0, medicine: 0, blankets: 0, kits: 0 };
    for (const w of state.warehouses) {
      const rem = getRemainingStock(w);
      totals.food += rem.food;
      totals.water += rem.water;
      totals.medicine += rem.medicine;
      totals.blankets += rem.blankets;
      totals.kits += rem.kits;
    }
    return [
      { name: 'Food', units: totals.food },
      { name: 'Water (L)', units: totals.water },
      { name: 'Medicine', units: totals.medicine },
      { name: 'Blankets', units: totals.blankets },
      { name: 'Kits', units: totals.kits },
    ];
  }, [state.warehouses]);

  const q = globalSearch.trim().toLowerCase();
  const recentMissions = state.missions
    .filter(
      (m) =>
        !q ||
        m.id.toLowerCase().includes(q) ||
        m.locationName.toLowerCase().includes(q) ||
        m.incidentTitle.toLowerCase().includes(q)
    )
    .slice(0, 5);

  const emergencyAlerts = state.incidents
    .filter(
      (i) =>
        i.status !== 'Resolved' &&
        (!q ||
          i.id.toLowerCase().includes(q) ||
          i.locationName.toLowerCase().includes(q) ||
          i.disasterType.toLowerCase().includes(q))
    )
    .slice(0, 4);

  const lowStockWarnings = state.warehouses.flatMap((w) =>
    getLowStockAlerts(w).map((a) => ({ warehouse: w.name, ...a }))
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Emergency Operations Command Center"
        subtitle="Real-time disaster coordination, autonomous agent reasoning, warehouse reserves, and relief fleet telemetry across the simulated Nagapattinam District flood response theater."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveSection('live-map')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-700 bg-[#101827] hover:border-slate-600 text-slate-100 transition-colors whitespace-nowrap"
            >
              <MapPin className="w-4 h-4 text-[#00E5FF]" />
              <span>Open Operations Map</span>
            </button>
            <button
              type="button"
              disabled={swarmRunning}
              onClick={() => void runEmergencyCampaignFromCommandCenter()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#00E5FF] hover:bg-cyan-300 disabled:opacity-60 disabled:cursor-not-allowed text-[#070B14] transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-4 h-4" />
              <span>{swarmRunning ? 'Simulation Running...' : 'Run Emergency Simulation'}</span>
            </button>
          </div>
        }
      />

      {simStatus !== 'idle' && (
        <Panel className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-[#00E5FF]/40 bg-[#0D1628]">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <StatusIndicator
              label={
                simStatus === 'running'
                  ? `Simulation Running · Stage ${simCurrentStep}/8`
                  : simStatus === 'paused'
                    ? `Simulation Paused · Stage ${simCurrentStep}/8`
                    : 'Simulation Completed · Stage 8/8'
              }
              tone={
                simStatus === 'running'
                  ? 'info'
                  : simStatus === 'paused'
                    ? 'warning'
                    : 'success'
              }
            />
            <span className="text-slate-300">
              All Command Center KPIs, warehouse reserves, routes, and fleet assignments stay synchronized across modules.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {simStatus === 'running' && (
              <button
                type="button"
                onClick={pauseSimulation}
                className="px-3 py-1 text-xs font-medium rounded border border-[#F59E0B]/50 text-[#F59E0B] hover:bg-[#F59E0B]/10"
              >
                Pause
              </button>
            )}
            {simStatus === 'paused' && (
              <button
                type="button"
                onClick={() => void resumeSimulation()}
                className="px-3 py-1 text-xs font-medium rounded border border-[#10B981]/50 text-[#10B981] hover:bg-[#10B981]/10"
              >
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSection('simulation-lab')}
              className="px-3 py-1 text-xs font-medium rounded border border-[#00E5FF]/50 text-[#00E5FF] hover:bg-[#00E5FF]/10"
            >
              Open Simulation Controls
            </button>
          </div>
        </Panel>
      )}

      {/* Top 6 Operational KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <MetricTile
          label="Active Emergencies"
          value={metrics.activeEmergencies}
          subtext="Ongoing hazard zones"
          tone="red"
          onClick={() => setActiveSection('disaster-intelligence')}
        />
        <MetricTile
          label="Affected Population"
          value={metrics.affectedPop}
          subtext="Residents impacted"
          tone="amber"
          onClick={() => setActiveSection('disaster-intelligence')}
        />
        <MetricTile
          label="Available Supplies"
          value={metrics.totalAvailableSupplies}
          subtext="Unreserved units"
          tone="cyan"
          onClick={() => setActiveSection('supply-intelligence')}
        />
        <MetricTile
          label="Active Vehicles"
          value={metrics.activeVehicles}
          subtext={`Of ${state.fleet.length} fleet units`}
          tone="violet"
          onClick={() => setActiveSection('fleet-operations')}
        />
        <MetricTile
          label="Pending Requests"
          value={metrics.pendingRequests}
          subtext="Awaiting dispatch"
          tone="amber"
          onClick={() => setActiveSection('mission-control')}
        />
        <MetricTile
          label="Completed Deliveries"
          value={metrics.completedDeliveries}
          subtext="Verified drops"
          tone="emerald"
          onClick={() => setActiveSection('mission-control')}
        />
      </div>

      {/* Main Split: Emergency Alerts + Live Agent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Active Emergency Alerts
              </h2>
              <p className="text-xs text-slate-400">
                Prioritized hazard zones requiring logistics coordination
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('disaster-intelligence')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#00E5FF] hover:underline whitespace-nowrap"
            >
              <span>Manage all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-800/70">
            {emergencyAlerts.map((inc) => (
              <div
                key={inc.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono text-slate-200">{inc.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{inc.disasterType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{inc.locationName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {inc.affectedPopulation.toLocaleString()} affected
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-100 break-words">
                    {inc.title}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusIndicator label={inc.severity} tone={severityTone(inc.severity)} />
                  <StatusIndicator
                    label={inc.status}
                    tone={inc.status === 'Contained' ? 'success' : 'info'}
                  />
                </div>
              </div>
            ))}
          </div>

          {lowStockWarnings.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#F59E0B]">
                Low-stock buffer notice: {lowStockWarnings[0].warehouse} —{' '}
                {lowStockWarnings[0].label} ({lowStockWarnings[0].remaining} remaining)
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('supply-intelligence')}
                className="text-[#00E5FF] hover:underline"
              >
                Review inventory
              </button>
            </div>
          )}
        </Panel>

        <Panel className="p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Live Agent Activity
              </h2>
              <p className="text-xs text-slate-400">
                Central Orchestrator + 5 specialist agents
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('agent-network')}
              className="text-xs font-medium text-[#00E5FF] hover:underline whitespace-nowrap"
            >
              Inspect swarm
            </button>
          </div>

          <div className="mt-4 space-y-3 flex-1 overflow-y-auto max-h-72 pr-1">
            {state.executionLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-lg bg-[#0B111E] border border-slate-800/80"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="font-mono text-[#00E5FF]">{log.agentId}</span>
                  <span className="font-mono">{formatUtcTime(log.timestamp)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-200 leading-relaxed">
                  {log.message}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Charts Row: Mission Completion Trend + Resource Availability + Severity Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Mission Completion & Supply Flow
          </h2>
          <p className="text-xs text-slate-400">
            Cumulative relief throughput over operational cycle
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={state.analyticsHistory}>
                <defs>
                  <linearGradient id="cmdSupplyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00E5FF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B111E',
                    borderColor: '#1E293B',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="suppliesDispatched"
                  name="Supplies Dispatched"
                  stroke="#00E5FF"
                  strokeWidth={2}
                  fill="url(#cmdSupplyGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Unreserved Resource Availability
          </h2>
          <p className="text-xs text-slate-400">
            Aggregate remaining inventory across 4 depots
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B111E',
                    borderColor: '#1E293B',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="units" name="Remaining Units" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Emergency Severity Distribution
          </h2>
          <p className="text-xs text-slate-400">
            Active incident breakdown by impact tier
          </p>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={severityChartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#94A3B8" fontSize={11} width={68} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B111E',
                    borderColor: '#1E293B',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="count" name="Incidents" radius={[0, 4, 4, 0]}>
                  {severityChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Recent Missions Table (Desktop) & Responsive Cards (Mobile/Tablet) */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100">
              Recent Autonomous Relief Missions
            </h2>
            <p className="text-xs text-slate-400">
              Click any mission to inspect dispatch routing and AI decision rationale
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('mission-control')}
            className="text-xs font-medium text-[#00E5FF] hover:underline whitespace-nowrap shrink-0"
          >
            Open Mission Control
          </button>
        </div>

        {recentMissions.length === 0 ? (
          <div className="mt-4 p-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl bg-[#0B111E]">
            No relief missions match the active filter.
          </div>
        ) : (
          <>
            {/* Desktop Table (xl and above: >= 1280px) */}
            <div className="hidden xl:block mt-3">
              <table className="w-full table-fixed text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="w-[10%] py-2.5 pr-3 font-medium">Mission ID</th>
                    <th className="w-[25%] py-2.5 pr-3 font-medium">Location & Incident</th>
                    <th className="w-[13%] py-2.5 pr-3 font-medium">Priority</th>
                    <th className="w-[15%] py-2.5 pr-3 font-medium">Warehouse</th>
                    <th className="w-[12%] py-2.5 pr-3 font-medium">Vehicle</th>
                    <th className="w-[7%] py-2.5 pr-3 font-medium text-right">Units</th>
                    <th className="w-[11%] py-2.5 pr-3 font-medium">Status</th>
                    <th className="w-[7%] py-2.5 font-medium text-right">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentMissions.map((m) => (
                    <tr
                      key={m.id}
                      className="hover:bg-slate-800/35 transition-colors align-top"
                    >
                      <td className="py-3 pr-3 font-mono text-xs text-[#00E5FF] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMissionId(m.id);
                            setActiveSection('mission-control');
                          }}
                          className="hover:underline text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded"
                        >
                          {m.id}
                        </button>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-100 break-words">
                          {m.locationName}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400 whitespace-normal break-words leading-relaxed">
                          {m.incidentId} · {m.routeName}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <StatusIndicator label={m.priority} tone={priorityTone(m.priority)} />
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-300 whitespace-normal break-words leading-relaxed">
                        {m.warehouseName}
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-slate-300 break-words">
                        {m.vehicleCallsign ?? 'Unassigned'}
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-xs text-right text-slate-200 whitespace-nowrap">
                        {getTotalUnits(m.allocatedResources).toLocaleString()}
                      </td>
                      <td className="py-3 pr-3">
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
                      </td>
                      <td className="py-3 font-mono tabular-nums text-xs text-right text-slate-200 whitespace-nowrap">
                        {m.progressPercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & Compact Tablet Cards (< 1280px) */}
            <div className="xl:hidden mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {recentMissions.map((m) => (
                <article
                  key={m.id}
                  className="p-4 rounded-xl bg-[#0B111E] border border-slate-800/90 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/70">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMissionId(m.id);
                          setActiveSection('mission-control');
                        }}
                        className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-[#00E5FF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded"
                      >
                        <span>{m.id}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5">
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

                    <div>
                      <div className="text-sm font-semibold text-slate-100 break-words">
                        {m.locationName}
                      </div>
                      <div className="mt-1 text-xs text-slate-400 break-words leading-relaxed">
                        {m.incidentId} · {m.routeName}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2.5 border-t border-slate-800/70 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <div className="text-slate-400">Warehouse</div>
                        <div className="mt-0.5 text-slate-200 break-words">
                          {m.warehouseName}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-slate-400">Vehicle</div>
                        <div className="mt-0.5 font-mono text-slate-200 break-words">
                          {m.vehicleCallsign ?? 'Unassigned'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Units</div>
                        <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                          {getTotalUnits(m.allocatedResources).toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Progress</div>
                        <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                          {m.progressPercent}%
                        </div>
                      </div>
                    </div>
                    <div
                      aria-hidden="true"
                      className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all ${
                          m.status === 'Delivered' ? 'bg-[#10B981]' : 'bg-[#00E5FF]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, m.progressPercent))}%` }}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
