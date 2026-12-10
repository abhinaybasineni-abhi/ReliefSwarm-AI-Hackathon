import type { SupplyQuantities, Warehouse } from '../types/logistics';

export const SUPPLY_KEYS: (keyof SupplyQuantities)[] = [
  'food',
  'water',
  'medicine',
  'blankets',
  'kits',
];

export const SUPPLY_LABELS: Record<keyof SupplyQuantities, { label: string; unit: string }> = {
  food: { label: 'Food Packages', unit: 'pkgs' },
  water: { label: 'Drinking Water', unit: 'L' },
  medicine: { label: 'Medicines', unit: 'kits' },
  blankets: { label: 'Blankets', unit: 'units' },
  kits: { label: 'Emergency Kits', unit: 'kits' },
};

export function getRemainingStock(warehouse: Warehouse): SupplyQuantities {
  return {
    food: Math.max(0, warehouse.availableStock.food - warehouse.reservedStock.food),
    water: Math.max(0, warehouse.availableStock.water - warehouse.reservedStock.water),
    medicine: Math.max(0, warehouse.availableStock.medicine - warehouse.reservedStock.medicine),
    blankets: Math.max(0, warehouse.availableStock.blankets - warehouse.reservedStock.blankets),
    kits: Math.max(0, warehouse.availableStock.kits - warehouse.reservedStock.kits),
  };
}

export function getTotalUnits(q: SupplyQuantities): number {
  return q.food + q.water + q.medicine + q.blankets + q.kits;
}

export interface LowStockAlert {
  resource: keyof SupplyQuantities;
  label: string;
  remaining: number;
  threshold: number;
}

export function getLowStockAlerts(warehouse: Warehouse): LowStockAlert[] {
  const remaining = getRemainingStock(warehouse);
  const alerts: LowStockAlert[] = [];
  for (const key of SUPPLY_KEYS) {
    if (remaining[key] <= warehouse.lowStockThresholds[key]) {
      alerts.push({
        resource: key,
        label: SUPPLY_LABELS[key].label,
        remaining: remaining[key],
        threshold: warehouse.lowStockThresholds[key],
      });
    }
  }
  return alerts;
}

export interface InventoryActionResult {
  ok: boolean;
  error?: string;
  warehouses: Warehouse[];
}

export function addWarehouseStock(
  warehouses: Warehouse[],
  warehouseId: string,
  additions: Partial<SupplyQuantities>
): InventoryActionResult {
  const target = warehouses.find((w) => w.id === warehouseId);
  if (!target) {
    return { ok: false, error: `Warehouse ${warehouseId} not found.`, warehouses };
  }

  for (const key of SUPPLY_KEYS) {
    const val = additions[key] ?? 0;
    if (!Number.isFinite(val) || val < 0) {
      return {
        ok: false,
        error: `Stock addition for ${SUPPLY_LABELS[key].label} must be zero or positive.`,
        warehouses,
      };
    }
  }

  const next = warehouses.map((w) =>
    w.id === warehouseId
      ? {
          ...w,
          availableStock: {
            food: w.availableStock.food + Math.round(additions.food ?? 0),
            water: w.availableStock.water + Math.round(additions.water ?? 0),
            medicine: w.availableStock.medicine + Math.round(additions.medicine ?? 0),
            blankets: w.availableStock.blankets + Math.round(additions.blankets ?? 0),
            kits: w.availableStock.kits + Math.round(additions.kits ?? 0),
          },
        }
      : w
  );
  return { ok: true, warehouses: next };
}

export function editWarehouseStock(
  warehouses: Warehouse[],
  warehouseId: string,
  updatedAvailable: SupplyQuantities,
  supplierUpdates?: { supplierName: string; supplierContact: string; operationalStatus: Warehouse['operationalStatus'] }
): InventoryActionResult {
  const target = warehouses.find((w) => w.id === warehouseId);
  if (!target) {
    return { ok: false, error: `Warehouse ${warehouseId} not found.`, warehouses };
  }

  for (const key of SUPPLY_KEYS) {
    const val = updatedAvailable[key];
    if (!Number.isFinite(val) || val < 0) {
      return {
        ok: false,
        error: `${SUPPLY_LABELS[key].label} stock cannot be negative.`,
        warehouses,
      };
    }
    if (val < target.reservedStock[key]) {
      return {
        ok: false,
        error: `Cannot reduce ${SUPPLY_LABELS[key].label} below currently reserved mission stock (${target.reservedStock[key]}).`,
        warehouses,
      };
    }
  }

  const next = warehouses.map((w) =>
    w.id === warehouseId
      ? {
          ...w,
          availableStock: {
            food: Math.round(updatedAvailable.food),
            water: Math.round(updatedAvailable.water),
            medicine: Math.round(updatedAvailable.medicine),
            blankets: Math.round(updatedAvailable.blankets),
            kits: Math.round(updatedAvailable.kits),
          },
          ...(supplierUpdates ? supplierUpdates : {}),
        }
      : w
  );
  return { ok: true, warehouses: next };
}

export function allocateWarehouseStock(
  warehouses: Warehouse[],
  warehouseId: string,
  allocation: SupplyQuantities
): InventoryActionResult {
  const target = warehouses.find((w) => w.id === warehouseId);
  if (!target) {
    return { ok: false, error: `Warehouse ${warehouseId} not found.`, warehouses };
  }

  if (target.operationalStatus === 'Offline') {
    return { ok: false, error: `${target.name} is offline and cannot allocate inventory.`, warehouses };
  }

  const remaining = getRemainingStock(target);
  let totalRequested = 0;

  for (const key of SUPPLY_KEYS) {
    const req = allocation[key];
    if (!Number.isFinite(req) || req < 0) {
      return {
        ok: false,
        error: `Requested ${SUPPLY_LABELS[key].label} must be zero or positive.`,
        warehouses,
      };
    }
    totalRequested += req;
    if (req > remaining[key]) {
      return {
        ok: false,
        error: `Insufficient ${SUPPLY_LABELS[key].label} in ${target.name}: requested ${req}, remaining ${remaining[key]}.`,
        warehouses,
      };
    }
  }

  if (totalRequested === 0) {
    return { ok: false, error: 'Specify at least one unit to allocate.', warehouses };
  }

  const next = warehouses.map((w) =>
    w.id === warehouseId
      ? {
          ...w,
          reservedStock: {
            food: w.reservedStock.food + Math.round(allocation.food),
            water: w.reservedStock.water + Math.round(allocation.water),
            medicine: w.reservedStock.medicine + Math.round(allocation.medicine),
            blankets: w.reservedStock.blankets + Math.round(allocation.blankets),
            kits: w.reservedStock.kits + Math.round(allocation.kits),
          },
        }
      : w
  );
  return { ok: true, warehouses: next };
}

export function commitDeliveredStock(
  warehouses: Warehouse[],
  warehouseId: string,
  delivered: SupplyQuantities
): Warehouse[] {
  return warehouses.map((w) => {
    if (w.id !== warehouseId) return w;
    return {
      ...w,
      availableStock: {
        food: Math.max(0, w.availableStock.food - delivered.food),
        water: Math.max(0, w.availableStock.water - delivered.water),
        medicine: Math.max(0, w.availableStock.medicine - delivered.medicine),
        blankets: Math.max(0, w.availableStock.blankets - delivered.blankets),
        kits: Math.max(0, w.availableStock.kits - delivered.kits),
      },
      reservedStock: {
        food: Math.max(0, w.reservedStock.food - delivered.food),
        water: Math.max(0, w.reservedStock.water - delivered.water),
        medicine: Math.max(0, w.reservedStock.medicine - delivered.medicine),
        blankets: Math.max(0, w.reservedStock.blankets - delivered.blankets),
        kits: Math.max(0, w.reservedStock.kits - delivered.kits),
      },
    };
  });
}
