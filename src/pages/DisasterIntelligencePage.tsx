import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { PRESET_LOCATIONS } from '../services/agentEngine';
import type {
  DisasterType,
  IncidentStatus,
  SeverityLevel,
} from '../types/logistics';
import {
  EmptyState,
  formatUtcTime,
  Panel,
  SectionHeader,
  severityTone,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

const DISASTER_TYPES: DisasterType[] = [
  'Flood',
  'Earthquake',
  'Cyclone',
  'Landslide',
  'Supply Disruption',
];

const SEVERITIES: SeverityLevel[] = ['Low', 'Moderate', 'High', 'Critical'];
const STATUSES: IncidentStatus[] = [
  'Monitoring',
  'Active',
  'Dispatched',
  'Contained',
  'Resolved',
];

export function DisasterIntelligencePage() {
  const {
    state,
    globalSearch,
    createIncident,
    updateIncidentStatus,
    setActiveSection,
    setSelectedIncidentId,
  } = useSwarm();

  const [typeFilter, setTypeFilter] = useState<'All' | DisasterType>('All');
  const [severityFilter, setSeverityFilter] = useState<'All' | SeverityLevel>('All');
  const [showForm, setShowForm] = useState(false);

  // Create Incident Form State
  const [title, setTitle] = useState('');
  const [locationName, setLocationName] = useState('Keechankuppam, Nagapattinam District');
  const [disasterType, setDisasterType] = useState<DisasterType>('Flood');
  const [severity, setSeverity] = useState<SeverityLevel>('High');
  const [affectedPopulation, setAffectedPopulation] = useState('8500');
  const [food, setFood] = useState('1800');
  const [water, setWater] = useState('4200');
  const [medicine, setMedicine] = useState('320');
  const [blankets, setBlankets] = useState('1100');
  const [kits, setKits] = useState('500');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');

  const filteredIncidents = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.incidents.filter((inc) => {
      if (typeFilter !== 'All' && inc.disasterType !== typeFilter) return false;
      if (severityFilter !== 'All' && inc.severity !== severityFilter) return false;
      if (
        q &&
        !inc.id.toLowerCase().includes(q) &&
        !inc.title.toLowerCase().includes(q) &&
        !inc.locationName.toLowerCase().includes(q) &&
        !inc.disasterType.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [globalSearch, severityFilter, state.incidents, typeFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !locationName.trim()) {
      setFormError('Incident title and location name are required.');
      return;
    }
    const pop = Number(affectedPopulation);
    if (!Number.isFinite(pop) || pop <= 0) {
      setFormError('Affected population must be a positive number.');
      return;
    }
    setFormError('');
    createIncident({
      title,
      locationName,
      disasterType,
      severity,
      affectedPopulation: Math.round(pop),
      requiredResources: {
        food: Math.max(0, Number(food) || 0),
        water: Math.max(0, Number(water) || 0),
        medicine: Math.max(0, Number(medicine) || 0),
        blankets: Math.max(0, Number(blankets) || 0),
        kits: Math.max(0, Number(kits) || 0),
      },
      description,
    });
    setTitle('');
    setDescription('');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Disaster Intelligence"
        subtitle="Monitor regional floods, earthquakes, cyclones, landslides, and supply chain disruptions. Create or update active emergency incidents."
        action={
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{showForm ? 'Close Incident Form' : 'Report New Incident'}</span>
          </button>
        }
      />

      {showForm && (
        <Panel className="p-5">
          <h2 className="text-base font-semibold text-slate-100">
            Create Emergency Incident
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Registers a simulated disaster incident into persistent command operations
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {formError && (
              <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="inc-title" className="block text-xs font-medium text-slate-300 mb-1">
                  Incident Title
                </label>
                <input
                  id="inc-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Coastal Tidal Flooding — Nagapattinam Sector"
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>

              <div>
                <label htmlFor="inc-location" className="block text-xs font-medium text-slate-300 mb-1">
                  Location
                </label>
                <input
                  id="inc-location"
                  list="preset-loc-list"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
                <datalist id="preset-loc-list">
                  {Object.keys(PRESET_LOCATIONS).map((loc) => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="inc-type" className="block text-xs font-medium text-slate-300 mb-1">
                  Disaster Type
                </label>
                <select
                  id="inc-type"
                  value={disasterType}
                  onChange={(e) => setDisasterType(e.target.value as DisasterType)}
                  className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                >
                  {DISASTER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inc-sev" className="block text-xs font-medium text-slate-300 mb-1">
                  Severity Level
                </label>
                <select
                  id="inc-sev"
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
                <label htmlFor="inc-pop" className="block text-xs font-medium text-slate-300 mb-1">
                  Affected Population
                </label>
                <input
                  id="inc-pop"
                  type="number"
                  min={1}
                  value={affectedPopulation}
                  onChange={(e) => setAffectedPopulation(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { id: 'req-food', label: 'Food (pkgs)', val: food, set: setFood },
                { id: 'req-water', label: 'Water (L)', val: water, set: setWater },
                { id: 'req-med', label: 'Medicine (kits)', val: medicine, set: setMedicine },
                { id: 'req-blank', label: 'Blankets', val: blankets, set: setBlankets },
                { id: 'req-kits', label: 'Emergency Kits', val: kits, set: setKits },
              ].map((field) => (
                <div key={field.id}>
                  <label htmlFor={field.id} className="block text-xs font-medium text-slate-400 mb-1">
                    {field.label}
                  </label>
                  <input
                    id={field.id}
                    type="number"
                    min={0}
                    value={field.val}
                    onChange={(e) => field.set(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>
              ))}
            </div>

            <div>
              <label htmlFor="inc-desc" className="block text-xs font-medium text-slate-300 mb-1">
                Field Situation Summary
              </label>
              <textarea
                id="inc-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe damage conditions, road access constraints, or immediate shelter needs..."
                className="w-full px-3 py-2 text-sm bg-[#070B14] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-[#00E5FF]"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#00E5FF] text-[#070B14] hover:bg-cyan-300"
              >
                Save Incident
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#101827] border border-slate-800 rounded-lg">
          {(['All', ...DISASTER_TYPES] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                typeFilter === t
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="sev-filter" className="text-xs text-slate-400">
            Severity:
          </label>
          <select
            id="sev-filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'All' | SeverityLevel)}
            className="px-3 py-1.5 text-xs bg-[#101827] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-[#00E5FF]"
          >
            <option value="All">All Severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s === 'Moderate' ? 'Medium (Moderate)' : s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Incidents Grid */}
      {filteredIncidents.length === 0 ? (
        <EmptyState
          title="No matching incidents"
          message="Adjust your disaster type or severity filters, or report a new emergency incident."
          actionLabel="Report New Incident"
          onAction={() => setShowForm(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredIncidents.map((inc) => (
            <Panel key={inc.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-[#00E5FF]">{inc.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{inc.disasterType}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatUtcTime(inc.reportedAt)}</span>
                      {inc.isSimulated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-400">Simulated Telemetry</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-100">
                      {inc.title}
                    </h3>
                  </div>
                  <StatusIndicator label={inc.severity} tone={severityTone(inc.severity)} />
                </div>

                <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                  {inc.description}
                </p>

                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-[#0B111E] border border-slate-800/80 text-xs">
                  <div>
                    <div className="text-slate-400">Location</div>
                    <div className="mt-0.5 font-medium text-slate-200">{inc.locationName}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Affected Pop.</div>
                    <div className="mt-0.5 font-mono text-slate-100">
                      {inc.affectedPopulation.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Coordinates</div>
                    <div className="mt-0.5 font-mono text-slate-300">
                      {inc.coordinates[0].toFixed(3)}, {inc.coordinates[1].toFixed(3)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 font-mono">
                  <span>Food: {inc.requiredResources.food.toLocaleString()}</span>
                  <span>Water: {inc.requiredResources.water.toLocaleString()} L</span>
                  <span>Med: {inc.requiredResources.medicine.toLocaleString()}</span>
                  <span>Blankets: {inc.requiredResources.blankets.toLocaleString()}</span>
                  <span>Kits: {inc.requiredResources.kits.toLocaleString()}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor={`status-${inc.id}`} className="text-xs text-slate-400">
                    Status:
                  </label>
                  <select
                    id={`status-${inc.id}`}
                    value={inc.status}
                    onChange={(e) => updateIncidentStatus(inc.id, e.target.value as IncidentStatus)}
                    className="px-2.5 py-1 text-xs bg-[#070B14] border border-slate-700 rounded text-slate-100 focus:outline-none focus:border-[#00E5FF]"
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIncidentId(inc.id);
                      setActiveSection('live-map');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF] transition-colors"
                  >
                    View on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIncidentId(inc.id);
                      setActiveSection('simulation-lab');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB]/20 border border-[#2563EB]/40 text-blue-300 hover:bg-[#2563EB]/30 transition-colors"
                  >
                    Simulate Response
                  </button>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
