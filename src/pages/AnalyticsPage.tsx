import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSwarm } from '../context/SwarmContext';
import { getRemainingStock, getTotalUnits } from '../services/inventoryService';
import { Panel, SectionHeader } from '../components/ui/CommandPrimitives';

const TOOLTIP_STYLE = {
  backgroundColor: '#0B111E',
  borderColor: '#1E293B',
  fontSize: '12px',
  color: '#F1F5F9',
};

export function AnalyticsPage() {
  const { state } = useSwarm();

  const supplyDistribution = useMemo(() => {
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
      { category: 'Food', units: totals.food },
      { category: 'Water', units: totals.water },
      { category: 'Medicine', units: totals.medicine },
      { category: 'Blankets', units: totals.blankets },
      { category: 'Kits', units: totals.kits },
    ];
  }, [state.warehouses]);

  const warehouseUtilization = useMemo(() => {
    return state.warehouses.map((w) => ({
      name: w.id,
      reserved: getTotalUnits(w.reservedStock),
      remaining: getTotalUnits(getRemainingStock(w)),
    }));
  }, [state.warehouses]);

  const fleetUtilization = useMemo(() => {
    const counts: Record<string, number> = {
      Available: 0,
      Assigned: 0,
      'In Transit': 0,
      Maintenance: 0,
    };
    for (const v of state.fleet) {
      counts[v.status] = (counts[v.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [state.fleet]);

  const missionBreakdown = useMemo(() => {
    const counts: Record<string, number> = {
      Pending: 0,
      Approved: 0,
      Assigned: 0,
      'In Transit': 0,
      Delivered: 0,
    };
    for (const m of state.missions) {
      counts[m.status] = (counts[m.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [state.missions]);

  const agentActivity = useMemo(() => {
    return state.agents.map((a) => ({
      name: a.shortName,
      decisions: a.decisionsCount,
    }));
  }, [state.agents]);

  const severityDistribution = useMemo(() => {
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

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Operational Logistics Analytics"
        subtitle="Live Recharts telemetry covering emergency trends, supply distribution, warehouse utilization, fleet deployment, mission completion, and multi-agent activity."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Emergency Response & Dispatch Trends
          </h2>
          <p className="text-xs text-slate-400">
            Cumulative dispatched supplies and agent decisions across operational cycle
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={state.analyticsHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="suppliesDispatched"
                  name="Supplies Dispatched"
                  stroke="#00E5FF"
                  fill="#00E5FF"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Warehouse Stock Utilization
          </h2>
          <p className="text-xs text-slate-400">
            Reserved mission stock vs remaining unreserved buffer per depot
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={warehouseUtilization}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="reserved" name="Reserved" stackId="a" fill="#F59E0B" />
                <Bar dataKey="remaining" name="Remaining" stackId="a" fill="#10B981" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Supply Distribution by Category
          </h2>
          <p className="text-xs text-slate-400">
            Unreserved stock levels across all 5 emergency categories
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={supplyDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="units" name="Units" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Fleet Utilization & Availability
          </h2>
          <p className="text-xs text-slate-400">
            Current operational status across all relief vehicles
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fleetUtilization}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="status" stroke="#94A3B8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Vehicles" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Mission Completion Pipeline
          </h2>
          <p className="text-xs text-slate-400">
            Count of missions in each coordination lifecycle stage
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={missionBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="status" stroke="#94A3B8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Missions" fill="#00E5FF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            AI Agent Activity & Severity Breakdown
          </h2>
          <p className="text-xs text-slate-400">
            Decision volume by agent and incident severity distribution
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 h-96 sm:h-64">
            <div className="w-full h-full min-h-[160px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={agentActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                  <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={10} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="decisions" name="Decisions" fill="#10B981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full h-full min-h-[160px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={severityDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} />
                  <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={10} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" name="Incidents" radius={[4, 4, 0, 0]}>
                    {severityDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
