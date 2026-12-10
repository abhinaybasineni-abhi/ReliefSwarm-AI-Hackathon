import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../data/seedData';
import {
  addWarehouseStock,
  allocateWarehouseStock,
  editWarehouseStock,
  getLowStockAlerts,
  getRemainingStock,
  getTotalUnits,
} from './inventoryService';
import {
  assignVehicleToMission,
  isVehicleAvailableForMission,
  stepFleetSimulation,
} from './fleetService';
import { transitionMissionStatus } from './missionService';
import {
  finalizeOrchestrationArtifacts,
  getNextPrefixedId,
  INDIAN_FLOOD_DEMO_SCENARIO,
  runDisasterMonitoringAgent,
  runFleetCoordinationAgent,
  runMissionPlanningAgent,
  runMultiAgentPipeline,
  runRouteOptimizationAgent,
  runSupplyIntelligenceAgent,
  type MutableSharedEmergencyContext,
} from './agentEngine';

test('inventory remaining stock and allocation bounds prevent over-allocation', () => {
  const state = createInitialSeedState();
  const wh1 = state.warehouses[0];
  const rem = getRemainingStock(wh1);
  assert.equal(rem.food, wh1.availableStock.food - wh1.reservedStock.food);

  // Attempting to allocate beyond remaining stock must fail
  const overAlloc = allocateWarehouseStock(state.warehouses, wh1.id, {
    food: rem.food + 500,
    water: 0,
    medicine: 0,
    blankets: 0,
    kits: 0,
  });
  assert.equal(overAlloc.ok, false);
  assert.match(overAlloc.error ?? '', /Insufficient/);

  // Valid allocation succeeds and increments reservedStock
  const validAlloc = allocateWarehouseStock(state.warehouses, wh1.id, {
    food: 100,
    water: 200,
    medicine: 10,
    blankets: 50,
    kits: 20,
  });
  assert.equal(validAlloc.ok, true);
  const updatedWh1 = validAlloc.warehouses[0];
  assert.equal(updatedWh1.reservedStock.food, wh1.reservedStock.food + 100);
});

test('inventory add/edit validates reserved stock floor and low-stock alerts', () => {
  const state = createInitialSeedState();
  const wh3 = state.warehouses[2]; // Villupuram has 520 medicine <= 600 threshold
  const alerts = getLowStockAlerts(wh3);
  assert.ok(alerts.some((a) => a.resource === 'medicine'));

  const added = addWarehouseStock(state.warehouses, wh3.id, { medicine: 300 });
  assert.equal(added.ok, true);
  assert.equal(getLowStockAlerts(added.warehouses[2]).some((a) => a.resource === 'medicine'), false);

  const wh1 = state.warehouses[0];
  const badEdit = editWarehouseStock(state.warehouses, wh1.id, {
    ...wh1.availableStock,
    food: 100, // less than reservedStock.food (4200)
  });
  assert.equal(badEdit.ok, false);
});

test('fleet coordination prevents conflicting active mission assignments', () => {
  const state = createInitialSeedState();
  const busyVehicle = state.fleet.find((v) => v.id === 'FLT-01')!;
  const idleVehicle = state.fleet.find((v) => v.id === 'FLT-03')!;

  assert.equal(isVehicleAvailableForMission(busyVehicle, state.missions, 'MSN-403'), false);
  assert.equal(isVehicleAvailableForMission(idleVehicle, state.missions, 'MSN-403'), true);

  const conflict = assignVehicleToMission(state.fleet, state.missions, 'FLT-01', 'MSN-403');
  assert.equal(conflict.ok, false);
  assert.match(conflict.error ?? '', /busy/);

  const valid = assignVehicleToMission(state.fleet, state.missions, 'FLT-03', 'MSN-403');
  assert.equal(valid.ok, true);
  const updatedMsn = valid.missions.find((m) => m.id === 'MSN-403')!;
  assert.equal(updatedMsn.vehicleId, 'FLT-03');
  assert.equal(updatedMsn.status, 'Assigned');
});

test('mission lifecycle transition and fleet simulation delivery frees vehicle and commits stock', () => {
  const state = createInitialSeedState();
  const wh1Before = state.warehouses[0];
  const msn401 = state.missions.find((m) => m.id === 'MSN-401')!;

  const delivered = transitionMissionStatus(
    state.missions,
    state.fleet,
    state.warehouses,
    state.incidents,
    'MSN-401',
    'Delivered'
  );
  assert.equal(delivered.ok, true);

  const wh1After = delivered.warehouses[0];
  assert.equal(
    wh1After.availableStock.food,
    wh1Before.availableStock.food - msn401.allocatedResources.food
  );
  assert.equal(
    wh1After.reservedStock.food,
    wh1Before.reservedStock.food - msn401.allocatedResources.food
  );

  const freedTruck = delivered.fleet.find((v) => v.id === 'FLT-02')!;
  assert.equal(freedTruck.status, 'Available');
  assert.equal(freedTruck.assignedMissionId, null);

  // Step simulation advances MSN-402 progress
  const stepped = stepFleetSimulation(delivered.fleet, delivered.missions, delivered.warehouses);
  const msn402After = stepped.missions.find((m) => m.id === 'MSN-402')!;
  assert.ok(msn402After.progressPercent > 64);
});

test('multi-agent pipeline creates incident, allocates stock, routes safely, assigns idle vehicle, and produces mission', () => {
  const state = createInitialSeedState();
  const output = runMultiAgentPipeline(state, {
    disasterType: 'Earthquake',
    locationName: 'Nellore Coastal Plain',
    severity: 'Critical',
    affectedPopulation: 19500,
    requiredResources: {
      food: 2500,
      water: 5000,
      medicine: 400,
      blankets: 1500,
      kits: 700,
    },
    useGeminiAI: false,
  });

  assert.equal(output.incident.disasterType, 'Earthquake');
  assert.equal(output.mission.priority, 'P1 - Critical');
  assert.ok(output.mission.safetyScore >= 50);
  assert.ok(output.mission.vehicleId !== null);
  assert.equal(output.stepSummaries.length, 6);
  assert.equal(output.mission.decision.factors.length, 5);
  assert.equal(output.reasoningSource, 'rule-based-fallback');
});

test('6-node collaborative swarm executes shared context pipeline for Indian district major flood demo', () => {
  const state = createInitialSeedState();
  const output = runMultiAgentPipeline(state, {
    ...INDIAN_FLOOD_DEMO_SCENARIO,
    useGeminiAI: false,
  });

  assert.equal(output.incident.locationName, 'Nagapattinam District, Tamil Nadu');
  assert.equal(output.incident.disasterType, 'Flood');
  assert.equal(output.mission.priority, 'P1 - Critical');
  assert.ok(
    output.mission.safetyScore >= 75,
    `Expected safe Nagapattinam bypass route >= 75, got ${output.mission.safetyScore}`
  );
  assert.match(output.mission.routeName, /Detour|Bypass/i);

  // Exact sequential agent collaboration order
  assert.deepEqual(
    output.trace.agentRuns.map((r) => r.agentId),
    [
      'disaster-monitor',
      'supply-intel',
      'route-optimizer',
      'fleet-coord',
      'mission-planner',
      'central-orchestrator',
    ]
  );

  for (const run of output.trace.agentRuns) {
    assert.equal(run.status, 'Completed');
    assert.ok(run.executionTimeMs > 0);
    assert.ok(Object.keys(run.inputReceived).length > 0);
    assert.ok(Object.keys(run.decisionProduced).length > 0);
  }

  // Verify Shared Emergency Context slices populated across all stages
  assert.ok(output.trace.sharedContext.incidentReport);
  assert.ok(output.trace.sharedContext.supplyAssessment?.overAllocationPrevented);
  assert.ok(typeof output.trace.sharedContext.routeAnalysis?.riskScore === 'number');
  assert.ok(output.trace.sharedContext.fleetAssignment?.conflictChecked);
  assert.equal(output.trace.sharedContext.missionPlan?.missionId, output.mission.id);
  assert.equal(output.trace.sharedContext.orchestratorSynthesis?.reasoningSource, 'rule-based-fallback');

  // Explicit agent-to-agent handoffs
  assert.equal(output.messages[0].fromAgent, 'disaster-monitor');
  assert.equal(output.messages[0].toAgent, 'supply-intel');
  assert.equal(output.messages[1].fromAgent, 'supply-intel');
  assert.equal(output.messages[1].toAgent, 'route-optimizer');
  assert.equal(output.messages[2].fromAgent, 'route-optimizer');
  assert.equal(output.messages[2].toAgent, 'fleet-coord');
  assert.equal(output.messages[3].fromAgent, 'fleet-coord');
  assert.equal(output.messages[3].toAgent, 'mission-planner');
  assert.equal(output.messages[4].fromAgent, 'mission-planner');
  assert.equal(output.messages[4].toAgent, 'central-orchestrator');
});

test('Nagapattinam District flood scenario connects all severities, hospitals/shelters, blocked roads, and full delivery lifecycle', () => {
  const scenario = createInitialSeedState();

  // Multi-village flood severities across Nagapattinam District
  const severities = new Set(scenario.incidents.map((i) => i.severity));
  assert.ok(severities.has('Critical'));
  assert.ok(severities.has('High'));
  assert.ok(severities.has('Moderate'));
  assert.ok(scenario.incidents.length >= 5);

  // Shelters + Hospitals both represented
  assert.ok(scenario.shelters.some((s) => s.facilityType === 'Hospital'));
  assert.ok(scenario.shelters.some((s) => s.facilityType === 'Shelter'));

  // Blocked routes in Nagapattinam
  assert.ok(scenario.blockedRoads.length >= 4);

  // Full end-to-end workflow: Detection -> Agents -> In Transit -> Delivered
  const sim = runMultiAgentPipeline(scenario, {
    ...INDIAN_FLOOD_DEMO_SCENARIO,
    locationName: 'Keechankuppam, Nagapattinam District',
    useGeminiAI: false,
  });
  assert.ok(
    sim.mission.safetyScore >= 75,
    `Expected safe Keechankuppam bypass >= 75, got ${sim.mission.safetyScore}`
  );

  const whBefore = scenario.warehouses.find((w) => w.id === sim.mission.warehouseId)!;
  const whAfterAlloc = sim.updatedWarehouses.find((w) => w.id === sim.mission.warehouseId)!;
  assert.equal(
    whAfterAlloc.reservedStock.food,
    whBefore.reservedStock.food + sim.mission.allocatedResources.food
  );

  // Transition Assigned -> In Transit -> Delivered
  const inTransit = transitionMissionStatus(
    [sim.mission, ...scenario.missions],
    sim.updatedFleet,
    sim.updatedWarehouses,
    [sim.incident, ...scenario.incidents],
    sim.mission.id,
    'In Transit'
  );
  assert.equal(inTransit.ok, true);

  const delivered = transitionMissionStatus(
    inTransit.missions,
    inTransit.fleet,
    inTransit.warehouses,
    inTransit.incidents,
    sim.mission.id,
    'Delivered'
  );
  assert.equal(delivered.ok, true);

  const finalizedMission = delivered.missions.find((m) => m.id === sim.mission.id)!;
  assert.equal(finalizedMission.status, 'Delivered');
  assert.equal(finalizedMission.progressPercent, 100);

  const releasedVehicle = delivered.fleet.find((v) => v.id === sim.mission.vehicleId)!;
  assert.equal(releasedVehicle.status, 'Available');
  assert.equal(releasedVehicle.assignedMissionId, null);

  const finalizedInc = delivered.incidents.find((i) => i.id === sim.incident.id)!;
  assert.equal(finalizedInc.status, 'Contained');
});

test('progressive stages 1-8 keep shared state synchronized without double inventory deduction', () => {
  const state = createInitialSeedState();
  const sumUnreserved = (s: typeof state) =>
    s.warehouses.reduce((sum, w) => sum + getTotalUnits(getRemainingStock(w)), 0);

  const initialSupply = sumUnreserved(state);
  const incidentId = getNextPrefixedId(state.incidents.map((i) => i.id), 'INC-', 101);
  const missionId = getNextPrefixedId(state.missions.map((m) => m.id), 'MSN-', 401);
  assert.equal(incidentId, 'INC-106');
  assert.equal(missionId, 'MSN-405');

  const ctx: MutableSharedEmergencyContext = {
    traceId: `TRC-${missionId}`,
    incidentId,
    missionId,
    input: { ...INDIAN_FLOOD_DEMO_SCENARIO, useGeminiAI: false },
    snapshot: {},
    agentRuns: [],
  };

  // Stage 1: Incident detected
  runDisasterMonitoringAgent(ctx, state);
  const s1 = { ...state, incidents: [ctx.incident!, ...state.incidents] };
  assert.equal(s1.incidents.length, 6);

  // Stage 2: Stock reserved once
  const supplyEval = runSupplyIntelligenceAgent(ctx, s1);
  const allocatedTotal = getTotalUnits(supplyEval.allocation);
  const s2 = { ...s1, warehouses: ctx.updatedWarehouses! };
  assert.equal(sumUnreserved(s2), initialSupply - allocatedTotal);

  // Stage 3 & 4: Route & Fleet lock
  runRouteOptimizationAgent(ctx, s2, supplyEval.warehouse);
  const fleetEval = runFleetCoordinationAgent(ctx, s2, supplyEval.warehouse);
  assert.ok(fleetEval.vehicle !== null);
  const s4 = {
    ...s2,
    fleet: ctx.updatedFleet!,
    incidents: s2.incidents.map((i) => (i.id === incidentId ? { ...i, status: 'Dispatched' as const } : i)),
  };
  assert.equal(s4.fleet.filter((v) => v.status === 'Assigned' || v.status === 'In Transit').length, 3);

  // Stage 5: Mission planned in Approved status (Pending Requests +1)
  runMissionPlanningAgent(ctx, supplyEval.warehouse, undefined, { forcePendingAssignment: true });
  assert.equal(ctx.mission!.status, 'Approved');
  const s5 = { ...s4, missions: [ctx.mission!, ...s4.missions] };
  assert.equal(s5.missions.filter((m) => m.status === 'Pending' || m.status === 'Approved').length, 2);

  // Stage 6: Finalized in-place without second warehouse deduction or vehicle swap
  const finalized = finalizeOrchestrationArtifacts(ctx, s5);
  assert.equal(finalized.mission.status, 'Assigned');
  const s6 = {
    ...s5,
    missions: s5.missions.map((m) => (m.id === finalized.mission.id ? finalized.mission : m)),
  };
  assert.equal(sumUnreserved(s6), initialSupply - allocatedTotal);
  assert.equal(s6.missions.filter((m) => m.status === 'Pending' || m.status === 'Approved').length, 1);

  // Stage 7 & 8: In Transit -> Delivered commits stock once and releases vehicle
  const s7 = transitionMissionStatus(s6.missions, s6.fleet, s6.warehouses, s6.incidents, missionId, 'In Transit');
  assert.equal(s7.ok, true);
  const s8 = transitionMissionStatus(s7.missions, s7.fleet, s7.warehouses, s7.incidents, missionId, 'Delivered');
  assert.equal(s8.ok, true);

  const deliveredSupply = s8.warehouses.reduce((sum, w) => sum + getTotalUnits(getRemainingStock(w)), 0);
  // Remaining unreserved remains (initialSupply - allocatedTotal) while availableStock dropped by allocatedTotal
  assert.equal(deliveredSupply, initialSupply - allocatedTotal);
  const initialTotalAvailable = state.warehouses.reduce((sum, w) => sum + getTotalUnits(w.availableStock), 0);
  const finalTotalAvailable = s8.warehouses.reduce((sum, w) => sum + getTotalUnits(w.availableStock), 0);
  assert.equal(finalTotalAvailable, initialTotalAvailable - allocatedTotal);
  assert.equal(s8.fleet.filter((v) => v.status === 'Assigned' || v.status === 'In Transit').length, 2);
  assert.equal(s8.missions.filter((m) => m.status === 'Delivered').length, 2);
});

test('getNextPrefixedId generates unique monotonic IDs without colliding after gaps', () => {
  assert.equal(getNextPrefixedId(['INC-101', 'INC-103', 'INC-105'], 'INC-', 101), 'INC-106');
  assert.equal(getNextPrefixedId([], 'MSN-', 401), 'MSN-401');
  assert.equal(getNextPrefixedId(['MSN-401', 'MSN-405'], 'MSN-', 401), 'MSN-406');
});

test('seed warehouse reservedStock matches active non-delivered mission allocations', () => {
  const seed = createInitialSeedState();
  for (const wh of seed.warehouses) {
    const activeAllocated = seed.missions
      .filter((m) => m.warehouseId === wh.id && m.status !== 'Delivered')
      .reduce((acc, m) => acc + getTotalUnits(m.allocatedResources), 0);
    assert.equal(
      getTotalUnits(wh.reservedStock),
      activeAllocated,
      `Expected ${wh.id} reservedStock (${getTotalUnits(wh.reservedStock)}) to equal active mission allocations (${activeAllocated})`
    );
  }
});


