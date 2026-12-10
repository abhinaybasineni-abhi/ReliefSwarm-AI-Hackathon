import type {
  FleetVehicle,
  ReliefMission,
  VehicleStatus,
  Warehouse,
} from '../types/logistics';
import { interpolateWaypoints } from './geoUtils';
import { commitDeliveredStock } from './inventoryService';

export function isVehicleAvailableForMission(
  vehicle: FleetVehicle,
  missions: ReliefMission[],
  targetMissionId?: string
): boolean {
  if (vehicle.status === 'Maintenance') return false;
  if (vehicle.assignedMissionId && vehicle.assignedMissionId !== targetMissionId) {
    const linked = missions.find((m) => m.id === vehicle.assignedMissionId);
    if (linked && linked.status !== 'Delivered') {
      return false;
    }
  }
  const activeConflict = missions.find(
    (m) =>
      m.id !== targetMissionId &&
      m.vehicleId === vehicle.id &&
      m.status !== 'Delivered'
  );
  if (activeConflict) return false;

  return vehicle.status === 'Available' || vehicle.status === 'Delivered';
}

export interface FleetAssignmentResult {
  ok: boolean;
  error?: string;
  fleet: FleetVehicle[];
  missions: ReliefMission[];
}

export function assignVehicleToMission(
  fleet: FleetVehicle[],
  missions: ReliefMission[],
  vehicleId: string,
  missionId: string
): FleetAssignmentResult {
  const vehicle = fleet.find((v) => v.id === vehicleId);
  const mission = missions.find((m) => m.id === missionId);

  if (!vehicle) {
    return { ok: false, error: `Vehicle ${vehicleId} not found.`, fleet, missions };
  }
  if (!mission) {
    return { ok: false, error: `Mission ${missionId} not found.`, fleet, missions };
  }
  if (mission.status === 'Delivered') {
    return { ok: false, error: `Mission ${mission.id} is already delivered.`, fleet, missions };
  }

  if (!isVehicleAvailableForMission(vehicle, missions, missionId)) {
    return {
      ok: false,
      error: `${vehicle.callsign} (${vehicle.id}) is currently busy on active mission ${vehicle.assignedMissionId ?? 'assignment'} and cannot take a conflicting mission.`,
      fleet,
      missions,
    };
  }

  const now = new Date().toISOString();
  const previousVehicleId = mission.vehicleId;

  const nextFleet = fleet.map((v) => {
    if (previousVehicleId && v.id === previousVehicleId && v.id !== vehicleId) {
      return {
        ...v,
        status: 'Available' as VehicleStatus,
        assignedMissionId: null,
      };
    }
    if (v.id === vehicleId) {
      return {
        ...v,
        status: 'Assigned' as VehicleStatus,
        assignedMissionId: missionId,
      };
    }
    return v;
  });

  const nextMissions = missions.map((m) => {
    if (m.id !== missionId) return m;
    const nextStatus = m.status === 'Pending' || m.status === 'Approved' ? 'Assigned' : m.status;
    return {
      ...m,
      vehicleId: vehicle.id,
      vehicleCallsign: vehicle.callsign,
      status: nextStatus,
      progressPercent: Math.max(m.progressPercent, 25),
      timeline: [
        ...m.timeline,
        {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          status: nextStatus,
          label: `Vehicle ${vehicle.callsign} (${vehicle.type}) assigned`,
          actor: 'Fleet Operations',
        },
      ],
    };
  });

  return { ok: true, fleet: nextFleet, missions: nextMissions };
}

export function stepFleetSimulation(
  fleet: FleetVehicle[],
  missions: ReliefMission[],
  warehouses: Warehouse[]
): { fleet: FleetVehicle[]; missions: ReliefMission[]; warehouses: Warehouse[]; completedMissionIds: string[] } {
  const completedMissionIds: string[] = [];
  let nextWarehouses = warehouses;
  const now = new Date().toISOString();

  const updatedMissions = missions.map((mission) => {
    if (mission.status !== 'In Transit') return mission;

    const nextProgress = Math.min(100, mission.progressPercent + 16);
    if (nextProgress >= 100) {
      completedMissionIds.push(mission.id);
      nextWarehouses = commitDeliveredStock(
        nextWarehouses,
        mission.warehouseId,
        mission.allocatedResources
      );
      return {
        ...mission,
        status: 'Delivered' as const,
        progressPercent: 100,
        timeline: [
          ...mission.timeline,
          {
            id: `evt-${Date.now()}-${mission.id}`,
            timestamp: now,
            status: 'Delivered' as const,
            label: `Supplies delivered to ${mission.locationName}`,
            actor: mission.vehicleCallsign ?? 'Relief Vehicle',
          },
        ],
      };
    }

    return {
      ...mission,
      progressPercent: nextProgress,
    };
  });

  const updatedFleet = fleet.map((vehicle) => {
    if (!vehicle.assignedMissionId) return vehicle;
    const mission = updatedMissions.find((m) => m.id === vehicle.assignedMissionId);
    if (!mission) return vehicle;

    if (mission.status === 'Delivered') {
      const dest = mission.routeWaypoints[mission.routeWaypoints.length - 1] ?? vehicle.coordinates;
      return {
        ...vehicle,
        status: 'Available' as VehicleStatus,
        assignedMissionId: null,
        coordinates: dest,
        currentLocationName: mission.locationName,
        fuelPercent: Math.max(24, vehicle.fuelPercent - 6),
      };
    }

    if (mission.status === 'In Transit') {
      const nextCoords = interpolateWaypoints(mission.routeWaypoints, mission.progressPercent);
      return {
        ...vehicle,
        status: 'In Transit' as VehicleStatus,
        coordinates: nextCoords,
        currentLocationName: `En route to ${mission.locationName} (${mission.progressPercent}%)`,
        fuelPercent: Math.max(18, vehicle.fuelPercent - 2),
      };
    }

    return vehicle;
  });

  return {
    fleet: updatedFleet,
    missions: updatedMissions,
    warehouses: nextWarehouses,
    completedMissionIds,
  };
}
