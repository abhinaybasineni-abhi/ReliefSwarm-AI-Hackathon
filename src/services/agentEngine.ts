import type {
  AgentExecutionRecord,
  AgentMessage,
  AgentOrchestrationOutput,
  BlockedRoad,
  DecisionFactor,
  DisasterType,
  EmergencyIncident,
  ExecutionLog,
  FleetVehicle,
  MissionPriority,
  OrchestrationTrace,
  ReliefMission,
  ReliefSwarmState,
  RouteCandidate,
  SeverityLevel,
  SharedEmergencyContextSnapshot,
  SimulationInput,
  SupplyQuantities,
  Warehouse,
} from '../types/logistics';
import { haversineKm, routeIntersectsBlockedSegment } from './geoUtils';
import {
  allocateWarehouseStock,
  getRemainingStock,
  getTotalUnits,
  SUPPLY_KEYS,
} from './inventoryService';
import { isVehicleAvailableForMission } from './fleetService';

export const PRESET_LOCATIONS: Record<string, [number, number]> = {
  'Nagapattinam District, Tamil Nadu': [10.7672, 79.8449],
  'Keechankuppam, Nagapattinam District': [10.7525, 79.8488],
  'Velankanni, Nagapattinam District': [10.6819, 79.8437],
  'Kilvelur, Nagapattinam District': [10.7654, 79.7445],
  'Sirkazhi, Nagapattinam District': [11.2392, 79.7362],
  'Thirukkuvalai, Nagapattinam District': [10.5855, 79.7985],
  'Nagapattinam Estuary': [10.7672, 79.8449],
  'Thanjavur Cauvery Delta': [10.787, 79.1378],
  'Cuddalore Coastal Basin': [11.748, 79.7714],
  'Puducherry Delta Sector': [11.9416, 79.8083],
  'Chennai North Port': [13.1167, 80.295],
  'Tirupati Foothills': [13.6288, 79.4192],
  'Vellore Valley Hub': [12.9165, 79.1325],
  'Nellore Coastal Plain': [14.4426, 79.9865],
  'Kanchipuram River Crossing': [12.8342, 79.7036],
  'Villupuram Rail Junction': [11.9401, 79.4861],
};

export const INDIAN_FLOOD_DEMO_SCENARIO: SimulationInput = {
  disasterType: 'Flood',
  locationName: 'Nagapattinam District, Tamil Nadu',
  coordinates: [10.7672, 79.8449],
  severity: 'Critical',
  affectedPopulation: 32500,
  requiredResources: {
    food: 5200,
    water: 11000,
    medicine: 750,
    blankets: 3400,
    kits: 1500,
  },
  useGeminiAI: true,
};

export function resolveLocationCoordinates(
  locationName: string,
  explicit?: [number, number]
): [number, number] {
  if (explicit && Number.isFinite(explicit[0]) && Number.isFinite(explicit[1])) {
    return explicit;
  }
  const normalized = locationName.trim().toLowerCase();
  for (const [name, coords] of Object.entries(PRESET_LOCATIONS)) {
    if (
      name.toLowerCase() === normalized ||
      name.toLowerCase().includes(normalized) ||
      normalized.includes(name.toLowerCase().split(' ')[0].replace(',', ''))
    ) {
      return coords;
    }
  }
  let hash = 0;
  for (let i = 0; i < locationName.length; i++) {
    hash = (hash * 31 + locationName.charCodeAt(i)) % 10000;
  }
  const lat = 11.4 + (hash % 260) / 100;
  const lon = 79.1 + (Math.floor(hash / 7) % 110) / 100;
  return [Number(lat.toFixed(4)), Number(lon.toFixed(4))];
}

export interface GeminiReasoningBrief {
  priorityReason?: string;
  warehouseReason?: string;
  allocationReason?: string;
  routeReason?: string;
  fleetReason?: string;
  missionPlanReason?: string;
  orchestratorSummary?: string;
  modelName?: string;
}

export interface MutableSharedEmergencyContext {
  traceId: string;
  incidentId: string;
  missionId: string;
  input: SimulationInput;
  snapshot: SharedEmergencyContextSnapshot;
  agentRuns: AgentExecutionRecord[];
  incident?: EmergencyIncident;
  updatedWarehouses?: Warehouse[];
  warehouseRunnerUp?: string;
  selectedRoute?: RouteCandidate;
  routeAlternatives?: string;
  selectedVehicle?: FleetVehicle | null;
  vehicleAlternatives?: string;
  mission?: ReliefMission;
  updatedFleet?: FleetVehicle[];
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function getNextPrefixedId(
  existingIds: string[],
  prefix: string,
  minStart: number
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}(\\d+)$`);
  let maxNum = minStart - 1;
  for (const id of existingIds) {
    const match = pattern.exec(id);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}${maxNum + 1}`;
}

function computePriority(
  disasterType: DisasterType,
  severity: SeverityLevel,
  affectedPopulation: number,
  requiredResources: SupplyQuantities
): { priority: MissionPriority; score: number; reason: string } {
  const sevScoreMap: Record<SeverityLevel, number> = {
    Low: 25,
    Moderate: 50,
    High: 76,
    Critical: 92,
  };
  const typeWeight: Record<DisasterType, number> = {
    Cyclone: 6,
    Earthquake: 7,
    Flood: 5,
    Landslide: 4,
    'Supply Disruption': 2,
  };
  const popBoost = Math.min(8, Math.round(affectedPopulation / 4000));
  const medBoost = requiredResources.medicine >= 400 ? 2 : 0;
  const score = Math.min(
    99,
    sevScoreMap[severity] + typeWeight[disasterType] + popBoost + medBoost
  );

  let priority: MissionPriority = 'P4 - Standard';
  if (score >= 86) priority = 'P1 - Critical';
  else if (score >= 68) priority = 'P2 - High';
  else if (score >= 45) priority = 'P3 - Moderate';

  const reason = `Severity ${severity} ${disasterType} impacting ${affectedPopulation.toLocaleString()} residents with ${getTotalUnits(requiredResources).toLocaleString()} requested units yields priority score ${score}/100 (${priority}).`;
  return { priority, score, reason };
}

function selectOptimalWarehouse(
  warehouses: Warehouse[],
  targetCoords: [number, number],
  required: SupplyQuantities
) {
  const operational = warehouses.filter((w) => w.operationalStatus !== 'Offline');
  const pool = operational.length > 0 ? operational : warehouses;

  const scored = pool.map((w) => {
    const rem = getRemainingStock(w);
    const dist = haversineKm(w.coordinates, targetCoords);
    let satisfiedUnits = 0;
    let totalReq = 0;
    const shortages: string[] = [];

    for (const key of SUPPLY_KEYS) {
      const req = required[key];
      totalReq += req;
      const alloc = Math.min(req, rem[key]);
      satisfiedUnits += alloc;
      if (req > rem[key]) {
        shortages.push(`${key} short by ${req - rem[key]}`);
      }
    }

    const coverageRatio = totalReq === 0 ? 1 : satisfiedUnits / totalReq;
    const distanceScore = Math.max(10, 100 - dist * 0.45);
    const statusBonus = w.operationalStatus === 'Operational' ? 8 : 0;
    const score = Math.round(coverageRatio * 68 + distanceScore * 0.24 + statusBonus);

    return {
      warehouse: w,
      rem,
      dist,
      coveragePct: Math.round(coverageRatio * 100),
      shortages,
      score: Math.min(99, score),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0];
  const runnerUp = scored[1];

  const allocation: SupplyQuantities = {
    food: Math.min(required.food, winner.rem.food),
    water: Math.min(required.water, winner.rem.water),
    medicine: Math.min(required.medicine, winner.rem.medicine),
    blankets: Math.min(required.blankets, winner.rem.blankets),
    kits: Math.min(required.kits, winner.rem.kits),
  };

  if (getTotalUnits(allocation) === 0 && getTotalUnits(winner.rem) > 0) {
    for (const key of SUPPLY_KEYS) {
      if (winner.rem[key] > 0) {
        allocation[key] = Math.min(10, winner.rem[key]);
        break;
      }
    }
  }

  const reason = `Selected ${winner.warehouse.name} (${winner.dist} km away, ${winner.coveragePct}% coverage, score ${winner.score}/100).${
    winner.shortages.length
      ? ` Shortages flagged: ${winner.shortages.join(', ')}.`
      : ' 100% of requested food, water, medicine, blankets & kits available in unreserved stock.'
  }`;
  const alternatives = runnerUp
    ? `${runnerUp.warehouse.name} (${runnerUp.dist} km, ${runnerUp.coveragePct}% coverage, score ${runnerUp.score})`
    : 'No secondary hub evaluated';

  return {
    warehouse: winner.warehouse,
    allocation,
    score: winner.score,
    coveragePct: winner.coveragePct,
    distanceKm: winner.dist,
    shortages: winner.shortages,
    reason,
    alternatives,
  };
}

function buildRouteCandidates(
  warehouse: Warehouse,
  targetCoords: [number, number],
  blockedRoads: BlockedRoad[],
  disasterType: DisasterType
): {
  selectedRoute: RouteCandidate;
  alternatives: string;
  reason: string;
  candidatesEvaluated: number;
} {
  const [lat1, lon1] = warehouse.coordinates;
  const [lat2, lon2] = targetCoords;
  const midLat = (lat1 + lat2) / 2;
  const midLon = (lon1 + lon2) / 2;

  const directWaypoints: [number, number][] = [
    warehouse.coordinates,
    [Number((midLat + 0.004).toFixed(4)), Number(midLon.toFixed(4))],
    targetCoords,
  ];
  const westernWaypoints: [number, number][] = [
    warehouse.coordinates,
    [Number((midLat + 0.16).toFixed(4)), Number((midLon - 0.24).toFixed(4))],
    [Number((lat2 + 0.12).toFixed(4)), Number((lon2 - 0.18).toFixed(4))],
    targetCoords,
  ];
  const southernBypassWaypoints: [number, number][] = [
    warehouse.coordinates,
    [Number((midLat - 0.18).toFixed(4)), Number((midLon - 0.14).toFixed(4))],
    [Number((lat2 - 0.1).toFixed(4)), Number((lon2 - 0.14).toFixed(4))],
    targetCoords,
  ];

  const rawDefs = [
    {
      id: `RT-DIRECT-${Date.now().toString().slice(-4)}`,
      name: `${warehouse.locationName.split(' ')[0]} Direct Express Corridor`,
      waypoints: directWaypoints,
      baseSafety: disasterType === 'Flood' || disasterType === 'Cyclone' ? 76 : 84,
      speedKmh: 58,
    },
    {
      id: `RT-WEST-${Date.now().toString().slice(-4)}`,
      name: 'Inland Ridge Detour Corridor',
      waypoints: westernWaypoints,
      baseSafety: 92,
      speedKmh: 50,
    },
    {
      id: `RT-SOUTH-${Date.now().toString().slice(-4)}`,
      name: 'NH-83 Southern Basin Bypass Route',
      waypoints: southernBypassWaypoints,
      baseSafety: 90,
      speedKmh: 49,
    },
  ];

  const evaluated: RouteCandidate[] = rawDefs.map((def) => {
    let totalKm = 0;
    for (let i = 0; i < def.waypoints.length - 1; i++) {
      totalKm += haversineKm(def.waypoints[i], def.waypoints[i + 1]);
    }
    totalKm = Math.round(totalKm * 10) / 10;

    const intersecting = blockedRoads.filter((b) =>
      routeIntersectsBlockedSegment(def.waypoints, b.coordinates, 2.2)
    );
    const penalty = intersecting.reduce(
      (acc, b) => acc + (b.severity === 'Critical' ? 38 : 24),
      0
    );
    const safetyScore = Math.max(18, Math.min(98, def.baseSafety - penalty));
    const delayMins = intersecting.length * 45;
    const estimatedMinutes = Math.max(
      18,
      Math.round((totalKm / def.speedKmh) * 60) + delayMins
    );

    return {
      id: def.id,
      name: def.name,
      warehouseId: warehouse.id,
      waypoints: def.waypoints,
      distanceKm: totalKm,
      estimatedMinutes,
      safetyScore,
      avoidsBlockedRoadIds: blockedRoads
        .filter((b) => !intersecting.some((ib) => ib.id === b.id))
        .map((b) => b.id),
      riskFactors:
        intersecting.length > 0
          ? intersecting.map((b) => `Intersects ${b.name} (${b.reason})`)
          : ['Clear of active roadblocks'],
      isSimulated: true,
    };
  });

  evaluated.sort((a, b) => {
    const scoreA =
      a.safetyScore * 0.72 + Math.max(0, 100 - a.estimatedMinutes * 0.4) * 0.28;
    const scoreB =
      b.safetyScore * 0.72 + Math.max(0, 100 - b.estimatedMinutes * 0.4) * 0.28;
    return scoreB - scoreA;
  });

  const best = evaluated[0];
  const alt = evaluated[1];
  const riskScore = 100 - best.safetyScore;
  const reason = `Evaluated ${evaluated.length} corridors; selected ${best.name} (${best.distanceKm} km, ~${best.estimatedMinutes} min, safety ${best.safetyScore}/100, risk ${riskScore}/100). ${best.riskFactors.join('; ')}.`;
  const alternatives = alt
    ? `${alt.name} (${alt.distanceKm} km, safety ${alt.safetyScore}/100, risk ${100 - alt.safetyScore}/100: ${alt.riskFactors[0]})`
    : 'Single corridor evaluated';

  return {
    selectedRoute: best,
    alternatives,
    reason,
    candidatesEvaluated: evaluated.length,
  };
}

function selectOptimalVehicle(
  fleet: FleetVehicle[],
  missions: ReliefMission[],
  warehouse: Warehouse,
  allocation: SupplyQuantities,
  disasterType: DisasterType,
  severity: SeverityLevel
) {
  const candidates = fleet.filter((v) => isVehicleAvailableForMission(v, missions));
  if (candidates.length === 0) {
    return {
      vehicle: null as FleetVehicle | null,
      score: 0,
      availablePoolCount: 0,
      reason:
        'No idle relief vehicles available; mission staged in Approved state awaiting fleet release.',
      alternatives: 'All fleet units currently assigned or in transit',
    };
  }

  const totalUnits = getTotalUnits(allocation);

  const scored = candidates.map((v) => {
    const distFromWh = haversineKm(v.coordinates, warehouse.coordinates);
    let terrainBonus = 0;
    if (disasterType === 'Flood' && v.type === 'Amphibious Carrier') terrainBonus = 22;
    else if ((disasterType === 'Landslide' || severity === 'Critical') && v.type === 'Cargo Helicopter')
      terrainBonus = 20;
    else if (allocation.medicine >= 350 && v.type === 'Medical Cold-Chain Van')
      terrainBonus = 18;
    else if (totalUnits >= 5000 && v.type === 'Heavy Relief Truck') terrainBonus = 16;
    else if (v.type === 'All-Terrain Convoy') terrainBonus = 12;

    const capacityRatio = Math.min(1, v.maxUnits / Math.max(500, totalUnits));
    const proximityScore = Math.max(10, 100 - distFromWh * 0.4);
    const fuelBonus = v.fuelPercent >= 70 ? 8 : 2;
    const score = Math.min(
      99,
      Math.round(capacityRatio * 36 + proximityScore * 0.34 + terrainBonus + fuelBonus)
    );
    return { vehicle: v, score, distFromWh };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  const alt = scored[1];
  const reason = `Assigned ${best.vehicle.callsign} (${best.vehicle.type}, ${best.vehicle.capacityTons}t capacity, ${best.vehicle.fuelPercent}% fuel, ${best.distFromWh} km from ${warehouse.name}, suitability ${best.score}/100) without schedule conflict.`;
  const alternatives = alt
    ? `${alt.vehicle.callsign} (${alt.vehicle.type}, score ${alt.score})`
    : 'No secondary available units';

  return {
    vehicle: best.vehicle,
    score: best.score,
    availablePoolCount: candidates.length,
    reason,
    alternatives,
  };
}

/** Agent 1: Disaster Monitoring Agent */
export function runDisasterMonitoringAgent(
  ctx: MutableSharedEmergencyContext,
  state: ReliefSwarmState
): { priorityEval: ReturnType<typeof computePriority>; coords: [number, number] } {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const coords = resolveLocationCoordinates(ctx.input.locationName, ctx.input.coordinates);
  const priorityEval = computePriority(
    ctx.input.disasterType,
    ctx.input.severity,
    ctx.input.affectedPopulation,
    ctx.input.requiredResources
  );
  const radiusMap: Record<SeverityLevel, number> = {
    Low: 6,
    Moderate: 11,
    High: 17,
    Critical: 24,
  };
  const impactRadiusKm = radiusMap[ctx.input.severity];
  const nearbyShelters = state.shelters.filter(
    (s) => haversineKm(coords, s.coordinates) <= 120
  ).length;

  const newIncident: EmergencyIncident = {
    id: ctx.incidentId,
    title: `${ctx.input.severity} ${ctx.input.disasterType} — ${ctx.input.locationName}`,
    locationName: ctx.input.locationName,
    coordinates: coords,
    disasterType: ctx.input.disasterType,
    severity: ctx.input.severity,
    affectedPopulation: ctx.input.affectedPopulation,
    requiredResources: { ...ctx.input.requiredResources },
    status: 'Active',
    reportedAt: startedAt,
    radiusKm: impactRadiusKm,
    description: `Simulated ${ctx.input.severity.toLowerCase()} ${ctx.input.disasterType.toLowerCase()} emergency impacting ${ctx.input.affectedPopulation.toLocaleString()} residents in ${ctx.input.locationName}.`,
    isSimulated: true,
  };

  ctx.incident = newIncident;
  ctx.snapshot.incidentReport = {
    incidentId: ctx.incidentId,
    disasterType: ctx.input.disasterType,
    locationName: ctx.input.locationName,
    coordinates: coords,
    severity: ctx.input.severity,
    affectedPopulation: ctx.input.affectedPopulation,
    urgentRequirements: { ...ctx.input.requiredResources },
    priorityScore: priorityEval.score,
    priorityTier: priorityEval.priority,
    impactRadiusKm,
  };

  const elapsed = Math.max(12, Math.round(nowMs() - t0));
  const completedAt = new Date().toISOString();
  ctx.agentRuns.push({
    agentId: 'disaster-monitor',
    agentName: 'Disaster Monitoring Agent',
    responsibility:
      'Analyses disaster type, severity, affected locations, and urgent requirements.',
    status: 'Completed',
    executionTimeMs: elapsed,
    startedAt,
    completedAt,
    inputReceived: {
      disasterType: ctx.input.disasterType,
      locationName: ctx.input.locationName,
      severity: ctx.input.severity,
      affectedPopulation: ctx.input.affectedPopulation,
      requestedUnits: getTotalUnits(ctx.input.requiredResources),
    },
    decisionProduced: {
      incidentId: ctx.incidentId,
      coordinates: coords,
      priorityTier: priorityEval.priority,
      priorityScore: priorityEval.score,
      impactRadiusKm,
      nearbySheltersChecked: nearbyShelters,
    },
    summary: priorityEval.reason,
  });

  return { priorityEval, coords };
}

/** Agent 2: Supply Intelligence Agent */
export function runSupplyIntelligenceAgent(
  ctx: MutableSharedEmergencyContext,
  state: ReliefSwarmState
) {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const report = ctx.snapshot.incidentReport;
  if (!report) {
    throw new Error('Supply Intelligence Agent missing incidentReport in shared context.');
  }

  const supplyEval = selectOptimalWarehouse(
    state.warehouses,
    report.coordinates,
    report.urgentRequirements
  );
  const allocRes = allocateWarehouseStock(
    state.warehouses,
    supplyEval.warehouse.id,
    supplyEval.allocation
  );
  if (!allocRes.ok) {
    const completedAt = new Date().toISOString();
    ctx.agentRuns.push({
      agentId: 'supply-intel',
      agentName: 'Supply Intelligence Agent',
      responsibility:
        'Inspects warehouse food, water, medicine & kits; detects shortages and prevents over-allocation.',
      status: 'Failed',
      executionTimeMs: Math.max(10, Math.round(nowMs() - t0)),
      startedAt,
      completedAt,
      inputReceived: {
        incidentId: report.incidentId,
        requiredResources: report.urgentRequirements,
      },
      decisionProduced: {
        error: allocRes.error ?? 'Allocation rejected',
      },
      summary: allocRes.error ?? 'Stock reservation rejected to protect safety bounds.',
      error: allocRes.error,
    });
    throw new Error(allocRes.error ?? 'Over-allocation prevented.');
  }

  ctx.updatedWarehouses = allocRes.warehouses;
  ctx.warehouseRunnerUp = supplyEval.alternatives;
  ctx.snapshot.supplyAssessment = {
    selectedWarehouseId: supplyEval.warehouse.id,
    selectedWarehouseName: supplyEval.warehouse.name,
    distanceKm: supplyEval.distanceKm,
    allocatedResources: supplyEval.allocation,
    coveragePct: supplyEval.coveragePct,
    warehouseScore: supplyEval.score,
    shortages: supplyEval.shortages,
    overAllocationPrevented: true,
  };

  const elapsed = Math.max(14, Math.round(nowMs() - t0));
  ctx.agentRuns.push({
    agentId: 'supply-intel',
    agentName: 'Supply Intelligence Agent',
    responsibility:
      'Inspects warehouse food, water, medicine & kits; detects shortages and prevents over-allocation.',
    status: 'Completed',
    executionTimeMs: elapsed,
    startedAt,
    completedAt: new Date().toISOString(),
    inputReceived: {
      incidentId: report.incidentId,
      targetCoordinates: report.coordinates,
      urgentRequirements: report.urgentRequirements,
      warehousesEvaluated: state.warehouses.length,
    },
    decisionProduced: {
      selectedWarehouseId: supplyEval.warehouse.id,
      selectedWarehouseName: supplyEval.warehouse.name,
      allocatedResources: supplyEval.allocation,
      totalAllocatedUnits: getTotalUnits(supplyEval.allocation),
      coveragePct: supplyEval.coveragePct,
      shortages: supplyEval.shortages,
      overAllocationPrevented: true,
    },
    summary: supplyEval.reason,
  });

  return supplyEval;
}

/** Agent 3: Route Optimization Agent */
export function runRouteOptimizationAgent(
  ctx: MutableSharedEmergencyContext,
  state: ReliefSwarmState,
  selectedWarehouse: Warehouse
) {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const report = ctx.snapshot.incidentReport;
  if (!report) {
    throw new Error('Route Optimization Agent missing incidentReport in shared context.');
  }

  const routeEval = buildRouteCandidates(
    selectedWarehouse,
    report.coordinates,
    state.blockedRoads,
    report.disasterType
  );
  const riskScore = 100 - routeEval.selectedRoute.safetyScore;

  ctx.selectedRoute = routeEval.selectedRoute;
  ctx.routeAlternatives = routeEval.alternatives;
  ctx.snapshot.routeAnalysis = {
    selectedRouteId: routeEval.selectedRoute.id,
    selectedRouteName: routeEval.selectedRoute.name,
    distanceKm: routeEval.selectedRoute.distanceKm,
    estimatedMinutes: routeEval.selectedRoute.estimatedMinutes,
    safetyScore: routeEval.selectedRoute.safetyScore,
    riskScore,
    avoidedBlockedRoadIds: routeEval.selectedRoute.avoidsBlockedRoadIds,
    candidatesEvaluated: routeEval.candidatesEvaluated,
  };

  const elapsed = Math.max(16, Math.round(nowMs() - t0));
  ctx.agentRuns.push({
    agentId: 'route-optimizer',
    agentName: 'Route Optimization Agent',
    responsibility:
      'Evaluates roadblocks & flood zones, scores corridor risk, and picks safest route.',
    status: 'Completed',
    executionTimeMs: elapsed,
    startedAt,
    completedAt: new Date().toISOString(),
    inputReceived: {
      originWarehouseId: selectedWarehouse.id,
      originCoords: selectedWarehouse.coordinates,
      destinationCoords: report.coordinates,
      activeRoadblocks: state.blockedRoads.map((b) => b.id),
      disasterType: report.disasterType,
    },
    decisionProduced: {
      selectedRouteId: routeEval.selectedRoute.id,
      selectedRouteName: routeEval.selectedRoute.name,
      distanceKm: routeEval.selectedRoute.distanceKm,
      estimatedMinutes: routeEval.selectedRoute.estimatedMinutes,
      safetyScore: routeEval.selectedRoute.safetyScore,
      riskScore,
      avoidedBlockedRoadIds: routeEval.selectedRoute.avoidsBlockedRoadIds,
    },
    summary: routeEval.reason,
  });

  return routeEval;
}

/** Agent 4: Fleet Coordination Agent */
export function runFleetCoordinationAgent(
  ctx: MutableSharedEmergencyContext,
  state: ReliefSwarmState,
  selectedWarehouse: Warehouse
) {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const report = ctx.snapshot.incidentReport;
  const supply = ctx.snapshot.supplyAssessment;
  const route = ctx.snapshot.routeAnalysis;
  if (!report || !supply || !route) {
    throw new Error('Fleet Coordination Agent missing upstream shared context.');
  }

  const fleetEval = selectOptimalVehicle(
    state.fleet,
    state.missions,
    selectedWarehouse,
    supply.allocatedResources,
    report.disasterType,
    report.severity
  );

  let updatedFleet = state.fleet;
  if (fleetEval.vehicle) {
    updatedFleet = state.fleet.map((v) =>
      v.id === fleetEval.vehicle!.id
        ? {
            ...v,
            status: 'Assigned' as const,
            assignedMissionId: ctx.missionId,
            currentLocationName: `Staged at ${selectedWarehouse.name} for ${ctx.missionId}`,
          }
        : v
    );
    if (ctx.incident) {
      ctx.incident = { ...ctx.incident, status: 'Dispatched' };
    }
  }

  ctx.selectedVehicle = fleetEval.vehicle;
  ctx.vehicleAlternatives = fleetEval.alternatives;
  ctx.updatedFleet = updatedFleet;
  ctx.snapshot.fleetAssignment = {
    assignedVehicleId: fleetEval.vehicle?.id ?? null,
    assignedVehicleCallsign: fleetEval.vehicle?.callsign ?? null,
    vehicleType: fleetEval.vehicle?.type ?? null,
    suitabilityScore: fleetEval.score,
    availablePoolCount: fleetEval.availablePoolCount,
    conflictChecked: true,
    trackingStatus: fleetEval.vehicle ? 'Assigned (35% Staged)' : 'Queued (Awaiting Release)',
  };

  const elapsed = Math.max(13, Math.round(nowMs() - t0));
  ctx.agentRuns.push({
    agentId: 'fleet-coord',
    agentName: 'Fleet Coordination Agent',
    responsibility:
      'Inspects vehicle capacity & availability, blocks conflicts, and tracks transit progress.',
    status: 'Completed',
    executionTimeMs: elapsed,
    startedAt,
    completedAt: new Date().toISOString(),
    inputReceived: {
      warehouseId: selectedWarehouse.id,
      payloadUnits: getTotalUnits(supply.allocatedResources),
      routeName: route.selectedRouteName,
      totalFleetChecked: state.fleet.length,
      idlePoolCount: fleetEval.availablePoolCount,
    },
    decisionProduced: {
      assignedVehicleId: fleetEval.vehicle?.id ?? 'NONE',
      assignedVehicleCallsign: fleetEval.vehicle?.callsign ?? 'Queued',
      vehicleType: fleetEval.vehicle?.type ?? 'Unassigned',
      suitabilityScore: fleetEval.score,
      conflictChecked: true,
    },
    summary: fleetEval.reason,
  });

  return fleetEval;
}

function buildMissionDecisionAndFactors(
  ctx: MutableSharedEmergencyContext,
  selectedWarehouseName: string,
  geminiBrief?: GeminiReasoningBrief
) {
  const report = ctx.snapshot.incidentReport!;
  const supply = ctx.snapshot.supplyAssessment!;
  const route = ctx.snapshot.routeAnalysis!;
  const fleet = ctx.snapshot.fleetAssignment!;

  const readinessScore = Math.round(
    (report.priorityScore +
      supply.warehouseScore +
      route.safetyScore +
      (ctx.selectedVehicle ? fleet.suitabilityScore : 60)) /
      4
  );

  const reasoningSource: 'gemini-api' | 'rule-based-fallback' = geminiBrief
    ? 'gemini-api'
    : 'rule-based-fallback';

  const priorityReason =
    geminiBrief?.priorityReason ||
    `Severity ${report.severity} ${report.disasterType} impacting ${report.affectedPopulation.toLocaleString()} residents yields ${report.priorityTier} (${report.priorityScore}/100).`;
  const warehouseReason =
    geminiBrief?.warehouseReason ||
    `Selected ${supply.selectedWarehouseName} (${supply.distanceKm} km, ${supply.coveragePct}% coverage, score ${supply.warehouseScore}/100).`;
  const allocationReason =
    geminiBrief?.allocationReason ||
    `Reserved ${supply.allocatedResources.food} food, ${supply.allocatedResources.water}L water, ${supply.allocatedResources.medicine} medicine, ${supply.allocatedResources.blankets} blankets, ${supply.allocatedResources.kits} kits without over-allocation.`;
  const routeReason =
    geminiBrief?.routeReason ||
    `Cleared ${route.selectedRouteName} (${route.distanceKm} km, ~${route.estimatedMinutes} min, safety ${route.safetyScore}/100, risk ${route.riskScore}/100).`;
  const fleetReason =
    geminiBrief?.fleetReason ||
    (ctx.selectedVehicle
      ? `Dispatched ${ctx.selectedVehicle.callsign} (${ctx.selectedVehicle.type}, suitability ${fleet.suitabilityScore}/100) with zero schedule conflicts.`
      : 'No idle fleet unit available; mission staged in Approved queue.');

  const factors: DecisionFactor[] = [
    {
      dimension: 'Priority',
      selectedOption: report.priorityTier,
      score: report.priorityScore,
      rationale: priorityReason,
      alternativesConsidered: 'Lower urgency tiers excluded by severity & population exposure',
    },
    {
      dimension: 'Warehouse',
      selectedOption: selectedWarehouseName,
      score: supply.warehouseScore,
      rationale: warehouseReason,
      alternativesConsidered: ctx.warehouseRunnerUp ?? 'Single depot evaluated',
    },
    {
      dimension: 'Supplies',
      selectedOption: `${getTotalUnits(supply.allocatedResources).toLocaleString()} units reserved (${supply.coveragePct}% coverage)`,
      score: supply.coveragePct,
      rationale: allocationReason,
      alternativesConsidered:
        supply.shortages.length > 0
          ? `Shortfalls flagged: ${supply.shortages.join(', ')}`
          : '100% requested quantities fulfilled within unreserved bounds',
    },
    {
      dimension: 'Route',
      selectedOption: route.selectedRouteName,
      score: route.safetyScore,
      rationale: routeReason,
      alternativesConsidered: ctx.routeAlternatives ?? 'Alternative corridors ranked lower',
    },
    {
      dimension: 'Fleet',
      selectedOption: ctx.selectedVehicle
        ? `${ctx.selectedVehicle.callsign} (${ctx.selectedVehicle.type})`
        : 'Pending Fleet Release',
      score: ctx.selectedVehicle ? fleet.suitabilityScore : 50,
      rationale: fleetReason,
      alternativesConsidered: ctx.vehicleAlternatives ?? 'No idle secondary fleet unit',
    },
  ];

  return {
    readinessScore,
    reasoningSource,
    priorityReason,
    warehouseReason,
    allocationReason,
    routeReason,
    fleetReason,
    factors,
  };
}

/** Agent 5: Mission Planning Agent */
export function runMissionPlanningAgent(
  ctx: MutableSharedEmergencyContext,
  selectedWarehouse: Warehouse,
  geminiBrief?: GeminiReasoningBrief,
  options?: { forcePendingAssignment?: boolean }
) {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const report = ctx.snapshot.incidentReport;
  const supply = ctx.snapshot.supplyAssessment;
  const route = ctx.snapshot.routeAnalysis;
  const fleet = ctx.snapshot.fleetAssignment;
  if (!report || !supply || !route || !fleet || !ctx.selectedRoute || !ctx.incident) {
    throw new Error('Mission Planning Agent missing required shared context slices.');
  }

  const stageApprovedOnly = Boolean(options?.forcePendingAssignment);
  const missionStatus = stageApprovedOnly
    ? ('Approved' as const)
    : ctx.selectedVehicle
      ? ('Assigned' as const)
      : ('Approved' as const);
  const progressPercent = missionStatus === 'Assigned' ? 35 : 25;

  const decisionEval = buildMissionDecisionAndFactors(ctx, selectedWarehouse.name, geminiBrief);

  const mission: ReliefMission = {
    id: ctx.missionId,
    incidentId: ctx.incidentId,
    incidentTitle: ctx.incident.title,
    locationName: report.locationName,
    priority: report.priorityTier,
    warehouseId: selectedWarehouse.id,
    warehouseName: selectedWarehouse.name,
    allocatedResources: supply.allocatedResources,
    vehicleId: ctx.selectedVehicle?.id ?? null,
    vehicleCallsign: ctx.selectedVehicle?.callsign ?? null,
    routeId: route.selectedRouteId,
    routeName: route.selectedRouteName,
    routeWaypoints: ctx.selectedRoute.waypoints,
    distanceKm: route.distanceKm,
    estimatedMinutes: route.estimatedMinutes,
    safetyScore: route.safetyScore,
    status: missionStatus,
    progressPercent,
    createdAt: startedAt,
    timeline: [
      {
        id: `tl-1-${ctx.missionId}`,
        timestamp: startedAt,
        status: 'Pending',
        label: `Structured report generated for ${report.locationName}`,
        actor: 'Disaster Monitoring Agent',
      },
      {
        id: `tl-2-${ctx.missionId}`,
        timestamp: startedAt,
        status: 'Approved',
        label: `Reserved ${getTotalUnits(supply.allocatedResources).toLocaleString()} units at ${selectedWarehouse.name}`,
        actor: 'Supply Intelligence Agent',
      },
      ...(!stageApprovedOnly && ctx.selectedVehicle
        ? [
            {
              id: `tl-3-${ctx.missionId}`,
              timestamp: startedAt,
              status: 'Assigned' as const,
              label: `Mission Planning Agent paired ${ctx.selectedVehicle.callsign} on ${route.selectedRouteName}`,
              actor: 'Mission Planning Agent',
            },
          ]
        : []),
    ],
    decision: {
      missionId: ctx.missionId,
      incidentId: ctx.incidentId,
      reasoningSource: decisionEval.reasoningSource,
      modelName: geminiBrief?.modelName,
      priorityScore: report.priorityScore,
      priorityReason: decisionEval.priorityReason,
      warehouseReason: decisionEval.warehouseReason,
      allocationReason: decisionEval.allocationReason,
      routeReason: decisionEval.routeReason,
      fleetReason: decisionEval.fleetReason,
      overallConfidence: decisionEval.readinessScore,
      factors: decisionEval.factors,
      generatedAt: startedAt,
    },
    isSimulated: true,
  };

  ctx.mission = mission;
  ctx.snapshot.missionPlan = {
    missionId: ctx.missionId,
    priority: report.priorityTier,
    status: missionStatus,
    progressPercent,
    readinessScore: decisionEval.readinessScore,
    completionTrackingStage:
      missionStatus === 'Assigned'
        ? 'Dispatched for Transit'
        : ctx.selectedVehicle
          ? 'Planned · Pending Orchestrator Sign-Off'
          : 'Awaiting Fleet Release',
  };

  const planSummary =
    geminiBrief?.missionPlanReason ||
    `Combined 4 specialist assessments into ${report.priorityTier} relief mission ${ctx.missionId} (${missionStatus}, readiness ${decisionEval.readinessScore}/100).`;

  const elapsed = Math.max(12, Math.round(nowMs() - t0));
  ctx.agentRuns = ctx.agentRuns.filter((r) => r.agentId !== 'mission-planner');
  ctx.agentRuns.push({
    agentId: 'mission-planner',
    agentName: 'Mission Planning Agent',
    responsibility:
      'Combines specialist outputs, prioritises requests, builds relief missions, and tracks completion.',
    status: 'Completed',
    executionTimeMs: elapsed,
    startedAt,
    completedAt: new Date().toISOString(),
    inputReceived: {
      incidentId: report.incidentId,
      priorityTier: report.priorityTier,
      warehouseId: supply.selectedWarehouseId,
      routeSafetyScore: route.safetyScore,
      vehicleCallsign: fleet.assignedVehicleCallsign ?? 'Queued',
    },
    decisionProduced: {
      missionId: ctx.missionId,
      priority: report.priorityTier,
      status: missionStatus,
      progressPercent,
      readinessScore: decisionEval.readinessScore,
    },
    summary: planSummary,
  });

  return { mission, readinessScore: decisionEval.readinessScore, planSummary };
}

/** Finalizes Central AI Orchestrator artifacts from an already-executed 5-stage context without duplicating allocations or vehicle locks */
export function finalizeOrchestrationArtifacts(
  ctx: MutableSharedEmergencyContext,
  state: ReliefSwarmState,
  geminiBrief?: GeminiReasoningBrief,
  measuredTiming?: Partial<Record<AgentExecutionRecord['agentId'], number>>,
  geminiError?: string
): AgentOrchestrationOutput {
  const orchStart = nowMs();
  const now = new Date().toISOString();
  const report = ctx.snapshot.incidentReport;
  const supply = ctx.snapshot.supplyAssessment;
  const route = ctx.snapshot.routeAnalysis;
  const fleet = ctx.snapshot.fleetAssignment;
  if (!report || !supply || !route || !fleet || !ctx.incident || !ctx.mission) {
    throw new Error('Central AI Orchestrator missing upstream shared context slices.');
  }

  const reasoningSource: 'gemini-api' | 'rule-based-fallback' = geminiBrief
    ? 'gemini-api'
    : 'rule-based-fallback';
  const decisionEval = buildMissionDecisionAndFactors(
    ctx,
    supply.selectedWarehouseName,
    geminiBrief
  );
  const finalStatus = ctx.selectedVehicle ? ('Assigned' as const) : ('Approved' as const);
  const finalProgress = ctx.selectedVehicle
    ? Math.max(ctx.mission.progressPercent, 35)
    : Math.max(ctx.mission.progressPercent, 25);

  const hasAssignedEvent = ctx.mission.timeline.some((evt) => evt.status === 'Assigned');
  const updatedMission: ReliefMission = {
    ...ctx.mission,
    status: finalStatus,
    progressPercent: finalProgress,
    timeline:
      ctx.selectedVehicle && !hasAssignedEvent
        ? [
            ...ctx.mission.timeline,
            {
              id: `tl-3-${ctx.missionId}`,
              timestamp: now,
              status: 'Assigned' as const,
              label: `Central Orchestrator dispatched ${ctx.selectedVehicle.callsign} on ${route.selectedRouteName}`,
              actor: 'Central AI Orchestrator',
            },
          ]
        : ctx.mission.timeline,
    decision: {
      ...ctx.mission.decision,
      reasoningSource,
      modelName: geminiBrief?.modelName,
      priorityReason: decisionEval.priorityReason,
      warehouseReason: decisionEval.warehouseReason,
      allocationReason: decisionEval.allocationReason,
      routeReason: decisionEval.routeReason,
      fleetReason: decisionEval.fleetReason,
      overallConfidence: decisionEval.readinessScore,
      factors: decisionEval.factors,
      generatedAt: now,
    },
  };
  ctx.mission = updatedMission;
  ctx.snapshot.missionPlan = {
    missionId: ctx.missionId,
    priority: report.priorityTier,
    status: finalStatus,
    progressPercent: finalProgress,
    readinessScore: decisionEval.readinessScore,
    completionTrackingStage: ctx.selectedVehicle
      ? 'Dispatched for Transit'
      : 'Awaiting Fleet Release',
  };

  if (geminiBrief?.missionPlanReason) {
    const plannerRun = ctx.agentRuns.find((r) => r.agentId === 'mission-planner');
    if (plannerRun) {
      plannerRun.summary = geminiBrief.missionPlanReason;
      plannerRun.decisionProduced = {
        ...plannerRun.decisionProduced,
        status: finalStatus,
        progressPercent: finalProgress,
      };
    }
  } else {
    const plannerRun = ctx.agentRuns.find((r) => r.agentId === 'mission-planner');
    if (plannerRun) {
      plannerRun.decisionProduced = {
        ...plannerRun.decisionProduced,
        status: finalStatus,
        progressPercent: finalProgress,
      };
    }
  }

  const overallConfidence = decisionEval.readinessScore;
  const finalSummary =
    geminiBrief?.orchestratorSummary ||
    `Central Orchestrator committed ${ctx.missionId} (${updatedMission.priority}) via ${
      reasoningSource === 'gemini-api'
        ? `Gemini AI (${geminiBrief?.modelName ?? 'gemini-4-hydrogen'})`
        : 'Rule-Based Fallback Engine'
    }: ${getTotalUnits(supply.allocatedResources).toLocaleString()} units from ${supply.selectedWarehouseName}, safe corridor ${route.selectedRouteName} (${route.safetyScore}/100 safety), ${
      ctx.selectedVehicle ? `assigned ${ctx.selectedVehicle.callsign}` : 'awaiting vehicle'
    }.`;

  ctx.snapshot.orchestratorSynthesis = {
    overallConfidence,
    reasoningSource,
    modelName: geminiBrief?.modelName,
    finalSummary,
  };

  const orchElapsed = Math.max(
    18,
    measuredTiming?.['central-orchestrator'] ?? Math.round(nowMs() - orchStart + 24)
  );
  ctx.agentRuns = ctx.agentRuns.filter((r) => r.agentId !== 'central-orchestrator');
  ctx.agentRuns.push({
    agentId: 'central-orchestrator',
    agentName: 'Central AI Orchestrator',
    responsibility:
      'Coordinates all 5 specialised agents via shared emergency context and commits final action plans.',
    status: 'Completed',
    executionTimeMs: orchElapsed,
    startedAt: now,
    completedAt: new Date().toISOString(),
    inputReceived: {
      traceId: ctx.traceId,
      specialistAgentsCompleted: 5,
      sharedContextSections: 5,
      geminiRequested: ctx.input.useGeminiAI,
    },
    decisionProduced: {
      missionId: ctx.missionId,
      status: updatedMission.status,
      overallConfidence,
      reasoningSource,
      modelName: geminiBrief?.modelName ?? 'deterministic-fallback',
    },
    summary: finalSummary,
  });

  if (measuredTiming) {
    for (const run of ctx.agentRuns) {
      const override = measuredTiming[run.agentId];
      if (typeof override === 'number' && override > 0) {
        run.executionTimeMs = override;
      }
    }
  }

  const totalExecutionTimeMs = ctx.agentRuns.reduce((sum, r) => sum + r.executionTimeMs, 0);

  const trace: OrchestrationTrace = {
    traceId: ctx.traceId,
    incidentId: ctx.incidentId,
    missionId: ctx.missionId,
    triggeredAt: now,
    totalExecutionTimeMs,
    reasoningSource,
    modelName: geminiBrief?.modelName,
    geminiError,
    sharedContext: ctx.snapshot,
    agentRuns: ctx.agentRuns,
    finalDecisionSummary: finalSummary,
  };

  const disasterSummary =
    ctx.agentRuns.find((r) => r.agentId === 'disaster-monitor')?.summary ??
    `${report.severity} ${report.disasterType} in ${report.locationName}`;
  const supplySummary =
    ctx.agentRuns.find((r) => r.agentId === 'supply-intel')?.summary ??
    supply.selectedWarehouseName;
  const routeSummary =
    ctx.agentRuns.find((r) => r.agentId === 'route-optimizer')?.summary ??
    route.selectedRouteName;
  const fleetSummary =
    ctx.agentRuns.find((r) => r.agentId === 'fleet-coord')?.summary ??
    (fleet.assignedVehicleCallsign ?? 'Awaiting fleet');
  const missionSummary =
    ctx.agentRuns.find((r) => r.agentId === 'mission-planner')?.summary ??
    updatedMission.id;

  const stamp = Date.now();
  const messages: AgentMessage[] = [
    {
      id: `msg-${stamp}-1`,
      timestamp: now,
      fromAgent: 'disaster-monitor',
      toAgent: 'supply-intel',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: `Incident report ${ctx.incidentId} -> Supply Agent (${updatedMission.priority}, ${report.affectedPopulation.toLocaleString()} affected)`,
      structuredPayload: {
        disasterType: report.disasterType,
        severity: report.severity,
        affectedPopulation: report.affectedPopulation,
        priorityScore: report.priorityScore,
      },
      channel: 'telemetry',
    },
    {
      id: `msg-${stamp}-2`,
      timestamp: now,
      fromAgent: 'supply-intel',
      toAgent: 'route-optimizer',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: `Reserved ${getTotalUnits(supply.allocatedResources).toLocaleString()} units at ${supply.selectedWarehouseName} -> Route Agent (${supply.coveragePct}% coverage)`,
      structuredPayload: {
        warehouseId: supply.selectedWarehouseId,
        coveragePct: supply.coveragePct,
        food: supply.allocatedResources.food,
        water: supply.allocatedResources.water,
        medicine: supply.allocatedResources.medicine,
      },
      channel: 'inventory',
    },
    {
      id: `msg-${stamp}-3`,
      timestamp: now,
      fromAgent: 'route-optimizer',
      toAgent: 'fleet-coord',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: `Safest corridor ${route.selectedRouteName} -> Fleet Agent (Risk ${route.riskScore}/100, ${route.estimatedMinutes} min)`,
      structuredPayload: {
        distanceKm: route.distanceKm,
        estimatedMinutes: route.estimatedMinutes,
        safetyScore: route.safetyScore,
        riskScore: route.riskScore,
      },
      channel: 'routing',
    },
    {
      id: `msg-${stamp}-4`,
      timestamp: now,
      fromAgent: 'fleet-coord',
      toAgent: 'mission-planner',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: ctx.selectedVehicle
        ? `Assigned ${ctx.selectedVehicle.callsign} -> Mission Planning Agent (conflict-free)`
        : 'Zero idle vehicles -> Mission Planning Agent (staged queue)',
      structuredPayload: {
        vehicleId: ctx.selectedVehicle?.id ?? 'NONE',
        suitabilityScore: fleet.suitabilityScore,
        conflictChecked: true,
      },
      channel: 'dispatch',
    },
    {
      id: `msg-${stamp}-5`,
      timestamp: now,
      fromAgent: 'mission-planner',
      toAgent: 'central-orchestrator',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: `Coordinated blueprint ${ctx.missionId} (${updatedMission.priority}) -> Central Orchestrator`,
      structuredPayload: {
        missionId: ctx.missionId,
        status: updatedMission.status,
        readinessScore: overallConfidence,
      },
      channel: 'planning',
    },
    {
      id: `msg-${stamp}-6`,
      timestamp: now,
      fromAgent: 'central-orchestrator',
      toAgent: 'fleet-coord',
      incidentId: ctx.incidentId,
      missionId: ctx.missionId,
      summary: `Published autonomous mission ${ctx.missionId} via ${
        reasoningSource === 'gemini-api' ? 'Gemini AI' : 'Rule-Based Fallback'
      }`,
      structuredPayload: {
        missionId: ctx.missionId,
        status: updatedMission.status,
        confidence: overallConfidence,
      },
      channel: 'orchestration',
    },
  ];

  const logs: ExecutionLog[] = [
    {
      id: `log-${stamp}-1`,
      timestamp: now,
      agentId: 'disaster-monitor',
      level: report.severity === 'Critical' ? 'critical' : 'warning',
      message: `${ctx.incidentId} analysed: ${ctx.incident.title} (${report.affectedPopulation.toLocaleString()} affected).`,
      missionId: ctx.missionId,
    },
    {
      id: `log-${stamp}-2`,
      timestamp: now,
      agentId: 'supply-intel',
      level: supply.shortages.length > 0 ? 'warning' : 'success',
      message: `${supply.selectedWarehouseName} allocated ${getTotalUnits(supply.allocatedResources).toLocaleString()} units (${supply.coveragePct}% coverage).`,
      missionId: ctx.missionId,
    },
    {
      id: `log-${stamp}-3`,
      timestamp: now,
      agentId: 'route-optimizer',
      level: 'info',
      message: `Compared 3 routes; selected ${route.selectedRouteName} (safety ${route.safetyScore}/100, risk ${route.riskScore}/100).`,
      missionId: ctx.missionId,
    },
    {
      id: `log-${stamp}-4`,
      timestamp: now,
      agentId: 'fleet-coord',
      level: ctx.selectedVehicle ? 'success' : 'warning',
      message: ctx.selectedVehicle
        ? `Locked ${ctx.selectedVehicle.callsign} onto ${ctx.missionId} with conflict check passed.`
        : `No idle vehicle available for ${ctx.missionId}; awaiting fleet release.`,
      missionId: ctx.missionId,
    },
    {
      id: `log-${stamp}-5`,
      timestamp: now,
      agentId: 'mission-planner',
      level: 'info',
      message: `Mission Planning Agent compiled ${ctx.missionId} (${updatedMission.priority}, readiness ${overallConfidence}%).`,
      missionId: ctx.missionId,
    },
    {
      id: `log-${stamp}-6`,
      timestamp: now,
      agentId: 'central-orchestrator',
      level: 'success',
      message: `Central Orchestrator published ${ctx.missionId} (${reasoningSource === 'gemini-api' ? 'Gemini AI' : 'Rule-Based Fallback'}) in ${totalExecutionTimeMs}ms.`,
      missionId: ctx.missionId,
    },
  ];

  return {
    incident: ctx.incident,
    mission: updatedMission,
    updatedWarehouses: ctx.updatedWarehouses ?? state.warehouses,
    updatedFleet: ctx.updatedFleet ?? state.fleet,
    messages,
    logs,
    reasoningSource,
    geminiError,
    trace,
    stepSummaries: [
      {
        step: 1,
        agentId: 'disaster-monitor',
        title: 'Incident Analysis & Requirements',
        detail: disasterSummary,
        score: report.priorityScore,
      },
      {
        step: 2,
        agentId: 'supply-intel',
        title: 'Warehouse Inventory & Shortages',
        detail: supplySummary,
        score: supply.warehouseScore,
      },
      {
        step: 3,
        agentId: 'route-optimizer',
        title: 'Roadblocks & Safe Route Selection',
        detail: routeSummary,
        score: route.safetyScore,
      },
      {
        step: 4,
        agentId: 'fleet-coord',
        title: 'Fleet Availability & Vehicle Lock',
        detail: fleetSummary,
        score: fleet.suitabilityScore,
      },
      {
        step: 5,
        agentId: 'mission-planner',
        title: 'Coordinated Relief Mission Plan',
        detail: missionSummary,
        score: overallConfidence,
      },
      {
        step: 6,
        agentId: 'central-orchestrator',
        title: 'Central AI Orchestrator Decision',
        detail: finalSummary,
        score: overallConfidence,
      },
    ],
  };
}

/** Central AI Orchestrator: Coordinates all 5 agents & synthesizes final Relief Delivery Mission */
export function runMultiAgentPipeline(
  state: ReliefSwarmState,
  input: SimulationInput,
  geminiBrief?: GeminiReasoningBrief,
  measuredTiming?: Partial<Record<AgentExecutionRecord['agentId'], number>>,
  geminiError?: string
): AgentOrchestrationOutput {
  const incidentId = getNextPrefixedId(
    state.incidents.map((i) => i.id),
    'INC-',
    101
  );
  const missionId = getNextPrefixedId(
    state.missions.map((m) => m.id),
    'MSN-',
    401
  );
  const traceId = `TRC-${missionId}`;

  const ctx: MutableSharedEmergencyContext = {
    traceId,
    incidentId,
    missionId,
    input,
    snapshot: {},
    agentRuns: [],
  };

  // Sequential Collaboration Pipeline:
  // Emergency Incident -> Disaster Monitoring -> Supply Intelligence -> Route Optimization -> Fleet Coordination -> Mission Planning -> Central Orchestrator
  runDisasterMonitoringAgent(ctx, state);
  const supplyEval = runSupplyIntelligenceAgent(ctx, state);
  runRouteOptimizationAgent(ctx, state, supplyEval.warehouse);
  runFleetCoordinationAgent(ctx, state, supplyEval.warehouse);
  runMissionPlanningAgent(ctx, supplyEval.warehouse, geminiBrief);

  return finalizeOrchestrationArtifacts(
    ctx,
    state,
    geminiBrief,
    measuredTiming,
    geminiError
  );
}
