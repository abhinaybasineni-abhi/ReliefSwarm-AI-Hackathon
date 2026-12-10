import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Layers,
  LocateFixed,
  Pause,
  Play,
  StepForward,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import { getRemainingStock, getTotalUnits } from '../services/inventoryService';
import type { SeverityLevel } from '../types/logistics';
import {
  Panel,
  priorityTone,
  SectionHeader,
  severityTone,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

type LayerKey =
  | 'incidents'
  | 'zones'
  | 'warehouses'
  | 'shelters'
  | 'vehicles'
  | 'blockedRoads'
  | 'routes';

type SelectedEntity =
  | { kind: 'incident'; id: string }
  | { kind: 'warehouse'; id: string }
  | { kind: 'shelter'; id: string }
  | { kind: 'vehicle'; id: string }
  | { kind: 'mission'; id: string }
  | { kind: 'blocked'; id: string }
  | null;

const THEATER_CENTER: [number, number] = [11.35, 79.55];
const NAGAPATTINAM_FOCUS: [number, number] = [10.82, 79.79];

export function LiveOperationsMapPage() {
  const {
    state,
    selectedIncidentId,
    selectedMissionId,
    advanceFleetTick,
    setActiveSection,
    setSelectedMissionId,
  } = useSwarm();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    incidents: true,
    zones: true,
    warehouses: true,
    shelters: true,
    vehicles: true,
    blockedRoads: true,
    routes: true,
  });

  const [severityFilter, setSeverityFilter] = useState<'All' | SeverityLevel>('All');
  const [highlightedMissionId, setHighlightedMissionId] = useState<string>(
    selectedMissionId ?? 'All'
  );
  const [autoTransit, setAutoTransit] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntity>(
    selectedIncidentId
      ? { kind: 'incident', id: selectedIncidentId }
      : selectedMissionId
        ? { kind: 'mission', id: selectedMissionId }
        : { kind: 'incident', id: state.incidents[0]?.id ?? 'INC-101' }
  );

  const [mapZoom, setMapZoom] = useState(8);
  const [mapCenter, setMapCenter] = useState<[number, number]>(THEATER_CENTER);
  const [mapDimensions, setMapDimensions] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  // Initialize Leaflet map once + bind ResizeObserver for invalidateSize
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const initialInc = selectedIncidentId
      ? state.incidents.find((i) => i.id === selectedIncidentId)
      : null;
    const initialCenter: [number, number] = initialInc ? initialInc.coordinates : THEATER_CENTER;
    const initialZoom = initialInc ? 10 : 8;

    const map = L.map(container, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: true,
    });

    // Tactical coordinate grid layer as resilient under-layer when offline
    const TacticalGrid = L.GridLayer.extend({
      createTile: function () {
        const tile = document.createElement('canvas');
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const ctx = tile.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#070B14';
          ctx.fillRect(0, 0, size.x, size.y);
          ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
          ctx.lineWidth = 1;
          for (let i = 0; i <= size.x; i += 64) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i, size.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, i);
            ctx.lineTo(size.x, i);
            ctx.stroke();
          }
        }
        return tile;
      },
    });
    new (TacticalGrid as unknown as new () => L.GridLayer)().addTo(map);

    // OpenStreetMap tile layer with dark command tone via CSS filter
    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors · Simulated Logistics Overlay',
      maxZoom: 18,
      className: 'brightness-[0.52] contrast-[1.15] invert hue-rotate-180 saturate-[0.5]',
    });
    osmLayer.addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const syncViewportTelemetry = () => {
      const c = map.getCenter();
      setMapZoom(map.getZoom());
      setMapCenter([Number(c.lat.toFixed(3)), Number(c.lng.toFixed(3))]);
      const rect = container.getBoundingClientRect();
      setMapDimensions({ w: Math.round(rect.width), h: Math.round(rect.height) });
    };

    map.on('zoomend moveend', syncViewportTelemetry);

    const invalidate = () => {
      map.invalidateSize({ animate: false });
      syncViewportTelemetry();
    };

    const rafId = requestAnimationFrame(invalidate);
    const settleTimer = setTimeout(invalidate, 180);

    const observer = new ResizeObserver(() => {
      invalidate();
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
      observer.disconnect();
      map.off('zoomend moveend', syncViewportTelemetry);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (selectedMissionId) {
      setHighlightedMissionId(selectedMissionId);
      setSelectedEntity({ kind: 'mission', id: selectedMissionId });
    }
  }, [selectedMissionId]);

  useEffect(() => {
    if (!selectedIncidentId) return;
    const inc = state.incidents.find((i) => i.id === selectedIncidentId);
    if (!inc) return;
    setSelectedEntity({ kind: 'incident', id: inc.id });
    mapRef.current?.invalidateSize({ animate: false });
    mapRef.current?.setView(inc.coordinates, 10);
  }, [selectedIncidentId]);

  useEffect(() => {
    if (!autoTransit) return;
    const interval = setInterval(() => {
      advanceFleetTick();
    }, 3000);
    return () => clearInterval(interval);
  }, [advanceFleetTick, autoTransit]);

  // Re-render markers & routes whenever state or filters change
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const filteredIncidents = state.incidents.filter(
      (i) => severityFilter === 'All' || i.severity === severityFilter
    );

    // 1. Disaster Zones (radius circles)
    if (layers.zones) {
      for (const inc of filteredIncidents) {
        const color =
          inc.severity === 'Critical'
            ? '#EF4444'
            : inc.severity === 'High'
              ? '#F59E0B'
              : '#00E5FF';
        const circle = L.circle(inc.coordinates, {
          radius: inc.radiusKm * 1000,
          color,
          weight: 1.5,
          opacity: 0.75,
          fillColor: color,
          fillOpacity: 0.12,
        });
        circle.on('click', () => setSelectedEntity({ kind: 'incident', id: inc.id }));
        circle.addTo(group);
      }
    }

    // 2. Blocked Roads
    if (layers.blockedRoads) {
      for (const blk of state.blockedRoads) {
        const line = L.polyline(blk.coordinates, {
          color: '#EF4444',
          weight: 5,
          dashArray: '8 6',
          opacity: 0.9,
        });
        line.bindPopup(
          `<div class="text-xs"><div class="font-semibold text-red-400">Blocked Corridor · ${blk.id}</div><div class="mt-1 font-medium">${blk.name}</div><div class="mt-1 text-slate-300">${blk.reason}</div></div>`
        );
        line.on('click', () => setSelectedEntity({ kind: 'blocked', id: blk.id }));
        line.addTo(group);
      }
    }

    // 3. Delivery Routes
    if (layers.routes) {
      for (const msn of state.missions) {
        if (highlightedMissionId !== 'All' && msn.id !== highlightedMissionId) continue;
        const isHighlighted = highlightedMissionId === msn.id;
        const color =
          msn.status === 'Delivered'
            ? '#10B981'
            : isHighlighted
              ? '#00E5FF'
              : '#2563EB';
        const poly = L.polyline(msn.routeWaypoints, {
          color,
          weight: isHighlighted ? 4.5 : 3,
          opacity: msn.status === 'Delivered' ? 0.55 : 0.9,
          dashArray: msn.status === 'Approved' ? '6 6' : undefined,
        });
        poly.bindPopup(
          `<div class="text-xs"><div class="font-mono text-cyan-400">${msn.id} · ${msn.status}</div><div class="mt-1 font-medium">${msn.routeName}</div><div class="mt-1 text-slate-300">${msn.distanceKm} km · Safety ${msn.safetyScore}/100</div></div>`
        );
        poly.on('click', () => {
          setHighlightedMissionId(msn.id);
          setSelectedEntity({ kind: 'mission', id: msn.id });
          if (msn.routeWaypoints.length >= 2) {
            map.fitBounds(L.latLngBounds(msn.routeWaypoints), { padding: [60, 60], maxZoom: 10 });
          }
        });
        poly.addTo(group);
      }
    }

    // 4. Relief Warehouses
    if (layers.warehouses) {
      for (const wh of state.warehouses) {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:26px;height:26px;background:#101827;border:2px solid #00E5FF;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#00E5FF;font-family:monospace;font-size:10px;font-weight:700;box-shadow:0 0 12px rgba(0,229,255,0.35);">W</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        const marker = L.marker(wh.coordinates, {
          icon,
          riseOnHover: true,
          title: `${wh.id} ${wh.name}`,
          alt: `${wh.id} ${wh.name}`,
        });
        marker.bindPopup(
          `<div class="text-xs"><div class="font-mono text-cyan-400">${wh.id} · Warehouse</div><div class="mt-1 font-semibold">${wh.name}</div><div class="mt-1 text-slate-300">Remaining: ${getTotalUnits(getRemainingStock(wh)).toLocaleString()} units</div></div>`
        );
        marker.on('click', () => setSelectedEntity({ kind: 'warehouse', id: wh.id }));
        marker.addTo(group);
      }
    }

    // 5. Emergency Shelters & Hospitals
    if (layers.shelters) {
      for (const sh of state.shelters) {
        const isHospital = sh.facilityType === 'Hospital';
        const icon = L.divIcon({
          className: '',
          html: isHospital
            ? `<div style="width:24px;height:24px;background:#4C0519;border:2px solid #FB7185;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#FFE4E6;font-family:monospace;font-size:11px;font-weight:800;box-shadow:0 0 10px rgba(251,113,133,0.4);">H</div>`
            : `<div style="width:22px;height:22px;background:#064E3B;border:2px solid #10B981;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#A7F3D0;font-family:monospace;font-size:10px;font-weight:700;">S</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        const marker = L.marker(sh.coordinates, {
          icon,
          riseOnHover: true,
          title: `${sh.id} ${sh.name}`,
          alt: `${sh.id} ${sh.name}`,
        });
        marker.bindPopup(
          `<div class="text-xs"><div class="font-mono ${isHospital ? 'text-rose-300' : 'text-emerald-400'}">${sh.id} · ${isHospital ? 'Emergency Hospital' : 'Emergency Shelter'}</div><div class="mt-1 font-semibold">${sh.name}</div><div class="mt-1 text-slate-300">${sh.currentOccupancy.toLocaleString()} / ${sh.capacity.toLocaleString()} (${sh.status})</div></div>`
        );
        marker.on('click', () => setSelectedEntity({ kind: 'shelter', id: sh.id }));
        marker.addTo(group);
      }
    }

    // 6. Emergency Locations
    if (layers.incidents) {
      for (const inc of filteredIncidents) {
        const bg =
          inc.severity === 'Critical'
            ? '#EF4444'
            : inc.severity === 'High'
              ? '#F59E0B'
              : '#00E5FF';
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:28px;height:28px;background:${bg};border:2px solid #070B14;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#070B14;font-weight:800;font-size:12px;box-shadow:0 0 16px ${bg}88;">!</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const marker = L.marker(inc.coordinates, {
          icon,
          riseOnHover: true,
          title: `${inc.id} ${inc.title}`,
          alt: `${inc.id} ${inc.title}`,
        });
        marker.bindPopup(
          `<div class="text-xs"><div class="font-mono text-amber-300">${inc.id} · ${inc.severity}</div><div class="mt-1 font-semibold">${inc.title}</div><div class="mt-1 text-slate-300">${inc.affectedPopulation.toLocaleString()} affected</div></div>`
        );
        marker.on('click', () => setSelectedEntity({ kind: 'incident', id: inc.id }));
        marker.addTo(group);
      }
    }

    // 7. Relief Vehicles
    if (layers.vehicles) {
      for (const v of state.fleet) {
        const border =
          v.status === 'In Transit'
            ? '#00E5FF'
            : v.status === 'Assigned'
              ? '#8B5CF6'
              : '#94A3B8';
        const icon = L.divIcon({
          className: '',
          html: `<div style="padding:2px 6px;background:#0B111E;border:1.5px solid ${border};border-radius:4px;color:#F8FAFC;font-family:monospace;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 4px 10px rgba(0,0,0,0.6);">${v.callsign}</div>`,
          iconSize: [94, 20],
          iconAnchor: [47, 26],
        });
        const marker = L.marker(v.coordinates, {
          icon,
          riseOnHover: true,
          title: `${v.id} ${v.callsign}`,
          alt: `${v.id} ${v.callsign}`,
        });
        marker.bindPopup(
          `<div class="text-xs"><div class="font-mono text-cyan-300">${v.callsign} · ${v.status}</div><div class="mt-1">${v.type} (${v.capacityTons}t)</div><div class="mt-1 text-slate-300">${v.currentLocationName}</div></div>`
        );
        marker.on('click', () => setSelectedEntity({ kind: 'vehicle', id: v.id }));
        marker.addTo(group);
      }
    }
  }, [highlightedMissionId, layers, severityFilter, state]);

  const handleSelectRoute = (missionId: string) => {
    setHighlightedMissionId(missionId);
    if (missionId === 'All') {
      mapRef.current?.setView(THEATER_CENTER, 8);
      return;
    }
    const target = state.missions.find((m) => m.id === missionId);
    if (target) {
      setSelectedEntity({ kind: 'mission', id: target.id });
      if (mapRef.current && target.routeWaypoints.length >= 2) {
        mapRef.current.fitBounds(L.latLngBounds(target.routeWaypoints), {
          padding: [60, 60],
          maxZoom: 10,
        });
      }
    }
  };

  const handleResetMapView = () => {
    setHighlightedMissionId('All');
    mapRef.current?.invalidateSize({ animate: false });
    mapRef.current?.setView(THEATER_CENTER, 8);
  };

  const detailContent = useMemo(() => {
    if (!selectedEntity) return null;
    if (selectedEntity.kind === 'incident') {
      const inc = state.incidents.find((i) => i.id === selectedEntity.id);
      if (!inc) return null;
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#00E5FF]">{inc.id} · Simulated Zone</span>
            <StatusIndicator label={inc.severity} tone={severityTone(inc.severity)} />
          </div>
          <h3 className="text-sm font-semibold text-slate-100">{inc.title}</h3>
          <p className="text-xs text-slate-300">{inc.description}</p>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-[#070B14] p-3 rounded-lg border border-slate-800">
            <div>Pop: {inc.affectedPopulation.toLocaleString()}</div>
            <div>Radius: {inc.radiusKm} km</div>
            <div>Lat: {inc.coordinates[0]}</div>
            <div>Lon: {inc.coordinates[1]}</div>
          </div>
        </div>
      );
    }
    if (selectedEntity.kind === 'warehouse') {
      const wh = state.warehouses.find((w) => w.id === selectedEntity.id);
      if (!wh) return null;
      const rem = getRemainingStock(wh);
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#00E5FF]">{wh.id} · Relief Depot</span>
            <StatusIndicator
              label={wh.operationalStatus}
              tone={wh.operationalStatus === 'Operational' ? 'success' : 'warning'}
            />
          </div>
          <h3 className="text-sm font-semibold text-slate-100">{wh.name}</h3>
          <div className="text-xs text-slate-400">Supplier: {wh.supplierName}</div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-[#070B14] p-3 rounded-lg border border-slate-800">
            <div>Food: {rem.food.toLocaleString()}</div>
            <div>Water: {rem.water.toLocaleString()} L</div>
            <div>Med: {rem.medicine.toLocaleString()}</div>
            <div>Blankets: {rem.blankets.toLocaleString()}</div>
          </div>
        </div>
      );
    }
    if (selectedEntity.kind === 'vehicle') {
      const v = state.fleet.find((f) => f.id === selectedEntity.id);
      if (!v) return null;
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#00E5FF] whitespace-nowrap">
              {v.id} · Simulated Telemetry
            </span>
            <StatusIndicator
              label={v.status}
              tone={v.status === 'Available' ? 'success' : 'info'}
            />
          </div>
          <h3 className="text-sm font-semibold text-slate-100">{v.callsign}</h3>
          <div className="text-xs text-slate-300">
            {v.type} · {v.capacityTons}t capacity · Fuel {v.fuelPercent}%
          </div>
          <div className="text-xs text-slate-400">{v.currentLocationName}</div>
        </div>
      );
    }
    if (selectedEntity.kind === 'mission') {
      const m = state.missions.find((ms) => ms.id === selectedEntity.id);
      if (!m) return null;
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-[#00E5FF]">{m.id}</span>
            <StatusIndicator label={m.priority} tone={priorityTone(m.priority)} />
          </div>
          <h3 className="text-sm font-semibold text-slate-100">{m.routeName}</h3>
          <div className="text-xs text-slate-300">
            {m.warehouseName} → {m.locationName}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-[#070B14] p-3 rounded-lg border border-slate-800">
            <div>Dist: {m.distanceKm} km</div>
            <div>Safety: {m.safetyScore}/100</div>
            <div>ETA: {m.estimatedMinutes} min</div>
            <div>Progress: {m.progressPercent}%</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedMissionId(m.id);
              setActiveSection('mission-control');
            }}
            className="w-full py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white"
          >
            Inspect Mission Details
          </button>
        </div>
      );
    }
    if (selectedEntity.kind === 'shelter') {
      const sh = state.shelters.find((s) => s.id === selectedEntity.id);
      if (!sh) return null;
      const isHospital = sh.facilityType === 'Hospital';
      return (
        <div className="space-y-2">
          <span
            className={`font-mono text-xs ${
              isHospital ? 'text-[#FB7185]' : 'text-[#10B981]'
            }`}
          >
            {sh.id} · {isHospital ? 'Emergency Hospital' : 'Emergency Shelter'}
          </span>
          <h3 className="text-sm font-semibold text-slate-100">{sh.name}</h3>
          <div className="text-xs text-slate-400">{sh.locationName}</div>
          <div className="text-xs text-slate-300 font-mono">
            Occupancy: {sh.currentOccupancy.toLocaleString()} / {sh.capacity.toLocaleString()} ({sh.status})
          </div>
        </div>
      );
    }
    if (selectedEntity.kind === 'blocked') {
      const blk = state.blockedRoads.find((b) => b.id === selectedEntity.id);
      if (!blk) return null;
      return (
        <div className="space-y-2">
          <span className="font-mono text-xs text-[#EF4444]">{blk.id} · Blocked Road</span>
          <h3 className="text-sm font-semibold text-slate-100">{blk.name}</h3>
          <p className="text-xs text-slate-300">{blk.reason}</p>
          <div className="text-xs font-mono text-slate-400">
            Est. clearance: {blk.estimatedClearanceHours}h
          </div>
        </div>
      );
    }
    return null;
  }, [selectedEntity, setActiveSection, setSelectedMissionId, state]);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Live Geospatial Operations Map"
        subtitle="Interactive Leaflet & OpenStreetMap theater view. All marker coordinates, roadblocks, routes, and vehicle positions represent simulated disaster logistics telemetry."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={advanceFleetTick}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#101827] hover:border-[#00E5FF] text-slate-100 transition-colors"
            >
              <StepForward className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>Step Vehicle Transit</span>
            </button>
            <button
              type="button"
              onClick={() => setAutoTransit((a) => !a)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                autoTransit
                  ? 'bg-[#10B981] text-[#070B14]'
                  : 'bg-[#2563EB] hover:bg-blue-500 text-white'
              }`}
            >
              {autoTransit ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{autoTransit ? 'Pause Simulation' : 'Auto-Simulate Vehicles'}</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5 items-stretch">
        {/* Map Canvas */}
        <div className="xl:col-span-3 relative isolate rounded-xl overflow-hidden border border-slate-800 bg-[#070B14] h-[500px] sm:h-[580px] xl:h-[calc(100vh-236px)] xl:min-h-[540px]">
          <div
            ref={mapContainerRef}
            data-testid="operations-leaflet-map"
            data-zoom={mapZoom}
            data-width={mapDimensions.w}
            data-height={mapDimensions.h}
            className="absolute inset-0 w-full h-full"
          />

          {/* Top-Left Map Overlay Controls */}
          <div className="absolute top-3 left-3 right-14 z-[800] flex flex-wrap items-center gap-2 pointer-events-none">
            <div className="pointer-events-auto max-w-full truncate px-3 py-1.5 rounded-lg bg-[#0B111E] border border-slate-700 text-xs text-slate-200 shadow-lg">
              Simulated Locations & Routes · OpenStreetMap Layer
            </div>
            <select
              aria-label="Highlight delivery route"
              value={highlightedMissionId}
              onChange={(e) => handleSelectRoute(e.target.value)}
              className="pointer-events-auto max-w-full px-2.5 py-1.5 rounded-lg bg-[#0B111E] border border-slate-700 text-xs text-slate-100 shadow-lg focus:outline-none focus:border-[#00E5FF]"
            >
              <option value="All">All Delivery Routes ({state.missions.length})</option>
              {state.missions.map((m) => (
                <option key={m.id} value={m.id}>
                  Highlight {m.id} ({m.locationName})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                mapRef.current?.invalidateSize({ animate: false });
                mapRef.current?.setView(NAGAPATTINAM_FOCUS, 10);
              }}
              className="pointer-events-auto whitespace-nowrap px-3 py-1.5 rounded-lg bg-[#0B111E] hover:bg-[#132238] border border-[#00E5FF]/60 text-xs font-medium text-[#00E5FF] shadow-lg transition-colors"
            >
              Focus Nagapattinam Zone
            </button>
          </div>

          {/* Bottom-Left Tactical Zoom & Coordinate Readout */}
          <div className="absolute bottom-3 left-3 z-[800] px-2.5 py-1 rounded bg-[#0B111E] border border-slate-800 text-[11px] font-mono text-slate-300 shadow-lg pointer-events-none">
            Zoom {mapZoom} · {mapCenter[0].toFixed(3)}°N, {mapCenter[1].toFixed(3)}°E
          </div>

          {/* Top-Right Custom Zoom & Center Controls */}
          <div className="absolute top-3 right-3 z-[800] flex flex-col gap-1.5">
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={() => mapRef.current?.zoomIn()}
              className="p-2 rounded-lg bg-[#0B111E]/95 border border-slate-700 text-slate-200 hover:text-[#00E5FF]"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={() => mapRef.current?.zoomOut()}
              className="p-2 rounded-lg bg-[#0B111E]/95 border border-slate-700 text-slate-200 hover:text-[#00E5FF]"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Reset map theater view"
              onClick={handleResetMapView}
              className="p-2 rounded-lg bg-[#0B111E]/95 border border-slate-700 text-slate-200 hover:text-[#00E5FF]"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Side Map Inspector, Layers & Filters */}
        <div className="space-y-4 xl:max-h-[calc(100vh-236px)] xl:overflow-y-auto pr-0.5">
          <Panel className="p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100 pb-3 border-b border-slate-800">
              <Layers className="w-4 h-4 text-[#00E5FF]" />
              <span>Map Layers & Filters</span>
            </div>

            <div className="mt-3 space-y-2 text-xs">
              {(
                [
                  ['incidents', 'Emergency Locations', '#EF4444'],
                  ['zones', 'Disaster Impact Zones', '#F59E0B'],
                  ['warehouses', 'Relief Warehouses (W)', '#00E5FF'],
                  ['shelters', 'Shelters (S) & Hospitals (H)', '#10B981'],
                  ['vehicles', 'Relief Vehicles', '#8B5CF6'],
                  ['blockedRoads', 'Blocked Roads', '#EF4444'],
                  ['routes', 'Delivery Routes', '#2563EB'],
                ] as const
              ).map(([key, label, dotColor]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 py-1 cursor-pointer text-slate-300 hover:text-slate-100"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={layers[key]}
                      onChange={(e) =>
                        setLayers((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="rounded border-slate-700 bg-[#070B14] accent-[#00E5FF]"
                    />
                    <span>{label}</span>
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                </label>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800">
              <label htmlFor="map-sev-filter" className="block text-xs text-slate-400 mb-1">
                Incident Severity Filter
              </label>
              <select
                id="map-sev-filter"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as 'All' | SeverityLevel)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-100"
              >
                <option value="All">All Severities</option>
                <option value="Critical">Critical Only</option>
                <option value="High">High Only</option>
                <option value="Moderate">Moderate Only</option>
                <option value="Low">Low Only</option>
              </select>
            </div>
          </Panel>

          <Panel className="p-4">
            <div className="text-sm font-semibold text-slate-100 pb-3 border-b border-slate-800">
              Selected Location Details
            </div>
            <div className="mt-3">
              {detailContent ?? (
                <p className="text-xs text-slate-400">
                  Click any marker, zone, roadblock, or route on the map to inspect operational telemetry.
                </p>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
