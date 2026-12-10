export type NavSectionId =
  | 'command-center'
  | 'disaster-intelligence'
  | 'live-map'
  | 'agent-network'
  | 'simulation-lab'
  | 'supply-intelligence'
  | 'fleet-operations'
  | 'mission-control'
  | 'decision-intelligence'
  | 'analytics';

export type DisasterType =
  | 'Flood'
  | 'Earthquake'
  | 'Cyclone'
  | 'Landslide'
  | 'Supply Disruption';

export type SeverityLevel = 'Low' | 'Moderate' | 'High' | 'Critical';

export type IncidentStatus =
  | 'Monitoring'
  | 'Active'
  | 'Dispatched'
  | 'Contained'
  | 'Resolved';

export interface SupplyQuantities {
  food: number; // packages
  water: number; // liters
  medicine: number; // medical kits
  blankets: number; // units
  kits: number; // emergency survival kits
}

export interface EmergencyIncident {
  id: string;
  title: string;
  locationName: string;
  coordinates: [number, number];
  disasterType: DisasterType;
  severity: SeverityLevel;
  affectedPopulation: number;
  requiredResources: SupplyQuantities;
  status: IncidentStatus;
  reportedAt: string;
  radiusKm: number;
  description: string;
  districtSector?: string;
  isSimulated: boolean;
}

export interface Warehouse {
  id: string;
  name: string;
  locationName: string;
  coordinates: [number, number];
  supplierName: string;
  supplierContact: string;
  availableStock: SupplyQuantities;
  reservedStock: SupplyQuantities;
  lowStockThresholds: SupplyQuantities;
  operationalStatus: 'Operational' | 'Constrained' | 'Offline';
  isSimulated: boolean;
}

export interface EmergencyShelter {
  id: string;
  name: string;
  facilityType?: 'Shelter' | 'Hospital';
  locationName: string;
  coordinates: [number, number];
  capacity: number;
  currentOccupancy: number;
  status: 'Open' | 'Near Capacity' | 'Full';
  isSimulated: boolean;
}

export interface BlockedRoad {
  id: string;
  name: string;
  corridor: string;
  coordinates: [number, number][];
  reason: string;
  severity: 'High' | 'Critical';
  estimatedClearanceHours: number;
  isSimulated: boolean;
}

export interface RouteCandidate {
  id: string;
  name: string;
  warehouseId: string;
  waypoints: [number, number][];
  distanceKm: number;
  estimatedMinutes: number;
  safetyScore: number; // 0-100
  avoidsBlockedRoadIds: string[];
  riskFactors: string[];
  isSimulated: boolean;
}

export type VehicleType =
  | 'Heavy Relief Truck'
  | 'Amphibious Carrier'
  | 'Cargo Helicopter'
  | 'Medical Cold-Chain Van'
  | 'All-Terrain Convoy';

export type VehicleStatus =
  | 'Available'
  | 'Assigned'
  | 'In Transit'
  | 'Delivered'
  | 'Maintenance';

export interface FleetVehicle {
  id: string;
  callsign: string;
  type: VehicleType;
  capacityTons: number;
  maxUnits: number;
  currentLocationName: string;
  coordinates: [number, number];
  status: VehicleStatus;
  assignedMissionId: string | null;
  fuelPercent: number;
  speedKmh: number;
  isSimulated: boolean;
}

export type MissionPriority =
  | 'P1 - Critical'
  | 'P2 - High'
  | 'P3 - Moderate'
  | 'P4 - Standard';

export type MissionStatus =
  | 'Pending'
  | 'Approved'
  | 'Assigned'
  | 'In Transit'
  | 'Delivered';

export interface MissionTimelineEvent {
  id: string;
  timestamp: string;
  status: MissionStatus;
  label: string;
  actor: string;
}

export interface DecisionFactor {
  dimension: 'Priority' | 'Warehouse' | 'Supplies' | 'Route' | 'Fleet';
  selectedOption: string;
  score: number; // 0-100
  rationale: string;
  alternativesConsidered: string;
}

export interface MissionDecisionRecord {
  missionId: string;
  incidentId: string;
  reasoningSource: 'gemini-api' | 'rule-based-fallback';
  modelName?: string;
  priorityScore: number;
  priorityReason: string;
  warehouseReason: string;
  allocationReason: string;
  routeReason: string;
  fleetReason: string;
  overallConfidence: number;
  factors: DecisionFactor[];
  generatedAt: string;
}

export interface ReliefMission {
  id: string;
  incidentId: string;
  incidentTitle: string;
  locationName: string;
  priority: MissionPriority;
  warehouseId: string;
  warehouseName: string;
  allocatedResources: SupplyQuantities;
  vehicleId: string | null;
  vehicleCallsign: string | null;
  routeId: string;
  routeName: string;
  routeWaypoints: [number, number][];
  distanceKm: number;
  estimatedMinutes: number;
  safetyScore: number;
  status: MissionStatus;
  progressPercent: number;
  createdAt: string;
  timeline: MissionTimelineEvent[];
  decision: MissionDecisionRecord;
  isSimulated: boolean;
}

export type AgentId =
  | 'disaster-monitor'
  | 'supply-intel'
  | 'route-optimizer'
  | 'fleet-coord'
  | 'mission-planner'
  | 'central-orchestrator';

export type AgentRunStatus = 'Idle' | 'Analyzing' | 'Completed' | 'Failed';

export interface AgentNodeState {
  id: AgentId;
  name: string;
  shortName: string;
  role: string;
  status: AgentRunStatus;
  lastRunAt: string;
  currentTask: string;
  decisionsCount: number;
  executionTimeMs?: number;
  lastInputSummary?: string;
  lastDecisionSummary?: string;
}

export interface AgentExecutionRecord {
  agentId: AgentId;
  agentName: string;
  responsibility: string;
  status: AgentRunStatus;
  executionTimeMs: number;
  startedAt: string;
  completedAt: string;
  inputReceived: Record<string, unknown>;
  decisionProduced: Record<string, unknown>;
  summary: string;
  error?: string;
}

export interface SharedEmergencyContextSnapshot {
  incidentReport?: {
    incidentId: string;
    disasterType: DisasterType;
    locationName: string;
    coordinates: [number, number];
    severity: SeverityLevel;
    affectedPopulation: number;
    urgentRequirements: SupplyQuantities;
    priorityScore: number;
    priorityTier: MissionPriority;
    impactRadiusKm: number;
  };
  supplyAssessment?: {
    selectedWarehouseId: string;
    selectedWarehouseName: string;
    distanceKm: number;
    allocatedResources: SupplyQuantities;
    coveragePct: number;
    warehouseScore: number;
    shortages: string[];
    overAllocationPrevented: boolean;
  };
  routeAnalysis?: {
    selectedRouteId: string;
    selectedRouteName: string;
    distanceKm: number;
    estimatedMinutes: number;
    safetyScore: number;
    riskScore: number;
    avoidedBlockedRoadIds: string[];
    candidatesEvaluated: number;
  };
  fleetAssignment?: {
    assignedVehicleId: string | null;
    assignedVehicleCallsign: string | null;
    vehicleType: VehicleType | null;
    suitabilityScore: number;
    availablePoolCount: number;
    conflictChecked: boolean;
    trackingStatus: string;
  };
  missionPlan?: {
    missionId: string;
    priority: MissionPriority;
    status: MissionStatus;
    progressPercent: number;
    readinessScore: number;
    completionTrackingStage: string;
  };
  orchestratorSynthesis?: {
    overallConfidence: number;
    reasoningSource: 'gemini-api' | 'rule-based-fallback';
    modelName?: string;
    finalSummary: string;
  };
}

export interface OrchestrationTrace {
  traceId: string;
  incidentId: string;
  missionId: string;
  triggeredAt: string;
  totalExecutionTimeMs: number;
  reasoningSource: 'gemini-api' | 'rule-based-fallback';
  modelName?: string;
  geminiError?: string;
  sharedContext: SharedEmergencyContextSnapshot;
  agentRuns: AgentExecutionRecord[];
  finalDecisionSummary: string;
}

export interface AgentMessage {
  id: string;
  timestamp: string;
  fromAgent: AgentId;
  toAgent: AgentId;
  missionId?: string;
  incidentId?: string;
  summary: string;
  structuredPayload: Record<string, string | number | boolean>;
  channel: 'telemetry' | 'inventory' | 'routing' | 'dispatch' | 'planning' | 'orchestration';
}

export interface ExecutionLog {
  id: string;
  timestamp: string;
  agentId: AgentId;
  level: 'info' | 'warning' | 'critical' | 'success';
  message: string;
  missionId?: string;
}

export interface NotificationItem {
  id: string;
  timestamp: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  read: boolean;
  targetSection: NavSectionId;
}

export interface AnalyticsSnapshot {
  label: string;
  incidents: number;
  missionsCompleted: number;
  suppliesDispatched: number;
  agentDecisions: number;
}

export interface SimulationInput {
  disasterType: DisasterType;
  locationName: string;
  coordinates?: [number, number];
  severity: SeverityLevel;
  affectedPopulation: number;
  requiredResources: SupplyQuantities;
  useGeminiAI: boolean;
}

export interface AgentOrchestrationOutput {
  incident: EmergencyIncident;
  mission: ReliefMission;
  updatedWarehouses: Warehouse[];
  updatedFleet: FleetVehicle[];
  messages: AgentMessage[];
  logs: ExecutionLog[];
  reasoningSource: 'gemini-api' | 'rule-based-fallback';
  geminiError?: string;
  trace: OrchestrationTrace;
  stepSummaries: {
    step: number;
    agentId: AgentId;
    title: string;
    detail: string;
    score?: number;
  }[];
}

export interface ReliefSwarmState {
  incidents: EmergencyIncident[];
  warehouses: Warehouse[];
  shelters: EmergencyShelter[];
  blockedRoads: BlockedRoad[];
  fleet: FleetVehicle[];
  missions: ReliefMission[];
  agents: AgentNodeState[];
  agentMessages: AgentMessage[];
  executionLogs: ExecutionLog[];
  notifications: NotificationItem[];
  analyticsHistory: AnalyticsSnapshot[];
  latestOrchestrationTrace?: OrchestrationTrace;
  orchestrationHistory?: OrchestrationTrace[];
  scenarioLabel?: string;
  lastUpdatedAt: string;
}

export type SimulationRunStatus = 'idle' | 'running' | 'paused' | 'completed';

