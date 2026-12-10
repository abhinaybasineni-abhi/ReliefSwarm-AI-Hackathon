import type {
  EmergencyIncident,
  FleetVehicle,
  MissionStatus,
  ReliefMission,
  Warehouse,
} from '../types/logistics';
import { interpolateWaypoints } from './geoUtils';
import { commitDeliveredStock } from './inventoryService';

export const MISSION_STATUS_ORDER: MissionStatus[] = [
  'Pending',
  'Approved',
  'Assigned',
  'In Transit',
  'Delivered',
];

export interface MissionTransitionResult {
  ok: boolean;
  error?: string;
  missions: ReliefMission[];
  fleet: FleetVehicle[];
  warehouses: Warehouse[];
  incidents: EmergencyIncident[];
}

export function transitionMissionStatus(
  missions: ReliefMission[],
  fleet: FleetVehicle[],
  warehouses: Warehouse[],
  incidents: EmergencyIncident[],
  missionId: string,
  nextStatus: MissionStatus
): MissionTransitionResult {
  const mission = missions.find((m) => m.id === missionId);
  if (!mission) {
    return {
      ok: false,
      error: `Mission ${missionId} not found.`,
      missions,
      fleet,
      warehouses,
      incidents,
    };
  }

  if (mission.status === 'Delivered' && nextStatus !== 'Delivered') {
    return {
      ok: false,
      error: 'Delivered missions cannot revert to an active status.',
      missions,
      fleet,
      warehouses,
      incidents,
    };
  }

  if ((nextStatus === 'Assigned' || nextStatus === 'In Transit') && !mission.vehicleId) {
    return {
      ok: false,
      error: 'Assign a relief vehicle before moving this mission to Assigned or In Transit.',
      missions,
      fleet,
      warehouses,
      incidents,
    };
  }

  const now = new Date().toISOString();
  const progressMap: Record<MissionStatus, number> = {
    Pending: 10,
    Approved: 25,
    Assigned: 45,
    'In Transit': Math.max(60, mission.progressPercent),
    Delivered: 100,
  };

  let nextWarehouses = warehouses;
  if (nextStatus === 'Delivered' && mission.status !== 'Delivered') {
    nextWarehouses = commitDeliveredStock(
      warehouses,
      mission.warehouseId,
      mission.allocatedResources
    );
  }

  const nextProgress = progressMap[nextStatus];
  const nextMissions = missions.map((m) => {
    if (m.id !== missionId) return m;
    return {
      ...m,
      status: nextStatus,
      progressPercent: nextProgress,
      timeline: [
        ...m.timeline,
        {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          status: nextStatus,
          label: `Mission status updated to ${nextStatus}`,
          actor: 'Mission Control',
        },
      ],
    };
  });

  const nextFleet = fleet.map((v) => {
    if (v.id !== mission.vehicleId) return v;
    if (nextStatus === 'Delivered') {
      const dest = mission.routeWaypoints[mission.routeWaypoints.length - 1] ?? v.coordinates;
      return {
        ...v,
        status: 'Available' as const,
        assignedMissionId: null,
        coordinates: dest,
        currentLocationName: mission.locationName,
      };
    }
    if (nextStatus === 'In Transit') {
      return {
        ...v,
        status: 'In Transit' as const,
        assignedMissionId: mission.id,
        coordinates: interpolateWaypoints(mission.routeWaypoints, nextProgress),
        currentLocationName: `En route to ${mission.locationName}`,
      };
    }
    if (nextStatus === 'Assigned') {
      return {
        ...v,
        status: 'Assigned' as const,
        assignedMissionId: mission.id,
      };
    }
    return v;
  });

  const nextIncidents = incidents.map((inc) => {
    if (inc.id !== mission.incidentId) return inc;
    if (nextStatus === 'Delivered') {
      const hasOtherActive = nextMissions.some(
        (m) => m.incidentId === inc.id && m.id !== missionId && m.status !== 'Delivered'
      );
      return {
        ...inc,
        status: (hasOtherActive ? 'Dispatched' : 'Contained') as EmergencyIncident['status'],
      };
    }
    if (nextStatus === 'In Transit' || nextStatus === 'Assigned') {
      return { ...inc, status: 'Dispatched' as const };
    }
    return inc;
  });

  return {
    ok: true,
    missions: nextMissions,
    fleet: nextFleet,
    warehouses: nextWarehouses,
    incidents: nextIncidents,
  };
}
