import React, { useState } from 'react';
import { PackagePlus, Pencil, Send } from 'lucide-react';
import { useSwarm } from '../context/SwarmContext';
import {
  getLowStockAlerts,
  getRemainingStock,
  SUPPLY_KEYS,
  SUPPLY_LABELS,
} from '../services/inventoryService';
import type { SupplyQuantities, Warehouse } from '../types/logistics';
import {
  Panel,
  SectionHeader,
  StatusIndicator,
} from '../components/ui/CommandPrimitives';

type ModalMode =
  | { kind: 'add'; warehouseId: string }
  | { kind: 'edit'; warehouseId: string }
  | { kind: 'allocate'; warehouseId: string }
  | null;

const ZERO_STOCK: SupplyQuantities = {
  food: 0,
  water: 0,
  medicine: 0,
  blankets: 0,
  kits: 0,
};

export function SupplyIntelligencePage() {
  const { state, addStock, editStock, allocateStock, globalSearch } = useSwarm();

  const [modal, setModal] = useState<ModalMode>(null);
  const [formQuantities, setFormQuantities] = useState<SupplyQuantities>(ZERO_STOCK);
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [opStatus, setOpStatus] = useState<Warehouse['operationalStatus']>('Operational');
  const [modalError, setModalError] = useState('');

  const q = globalSearch.trim().toLowerCase();
  const warehouses = state.warehouses.filter(
    (w) =>
      !q ||
      w.id.toLowerCase().includes(q) ||
      w.name.toLowerCase().includes(q) ||
      w.locationName.toLowerCase().includes(q) ||
      w.supplierName.toLowerCase().includes(q)
  );

  const openModal = (kind: 'add' | 'edit' | 'allocate', w: Warehouse) => {
    setModalError('');
    setModal({ kind, warehouseId: w.id });
    if (kind === 'edit') {
      setFormQuantities({ ...w.availableStock });
      setSupplierName(w.supplierName);
      setSupplierContact(w.supplierContact);
      setOpStatus(w.operationalStatus);
    } else if (kind === 'add') {
      setFormQuantities({ food: 500, water: 1000, medicine: 100, blankets: 200, kits: 100 });
    } else {
      setFormQuantities({ food: 200, water: 500, medicine: 50, blankets: 100, kits: 50 });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;

    let res: { ok: boolean; error?: string };
    if (modal.kind === 'add') {
      res = addStock(modal.warehouseId, formQuantities);
    } else if (modal.kind === 'edit') {
      res = editStock(modal.warehouseId, formQuantities, {
        supplierName: supplierName.trim(),
        supplierContact: supplierContact.trim(),
        operationalStatus: opStatus,
      });
    } else {
      res = allocateStock(modal.warehouseId, formQuantities);
    }

    if (!res.ok) {
      setModalError(res.error ?? 'Operation rejected.');
      return;
    }
    setModal(null);
  };

  const activeWarehouse = modal
    ? state.warehouses.find((w) => w.id === modal.warehouseId)
    : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Supply Intelligence & Warehouse Inventory"
        subtitle="Track available, reserved, and remaining emergency supplies across regional depots. Enforces strict allocation limits against unreserved inventory."
      />

      {/* Warehouse Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {warehouses.map((w) => {
          const remaining = getRemainingStock(w);
          const lowAlerts = getLowStockAlerts(w);

          return (
            <Panel key={w.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-[#00E5FF]">{w.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{w.locationName}</span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-100">
                      {w.name}
                    </h2>
                    <div className="mt-1 text-xs text-slate-400">
                      Supplier: <span className="text-slate-200">{w.supplierName}</span> ·{' '}
                      <span className="font-mono">{w.supplierContact}</span>
                    </div>
                  </div>
                  <StatusIndicator
                    label={w.operationalStatus}
                    tone={
                      w.operationalStatus === 'Operational'
                        ? 'success'
                        : w.operationalStatus === 'Constrained'
                          ? 'warning'
                          : 'critical'
                    }
                  />
                </div>

                {lowAlerts.length > 0 && (
                  <div className="mt-3 p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#F59E0B]">
                    Low-stock alert:{' '}
                    {lowAlerts
                      .map((a) => `${a.label} (${a.remaining} <= ${a.threshold})`)
                      .join(' · ')}
                  </div>
                )}

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Supply Item</th>
                        <th className="py-2 px-3 font-medium text-right">Available</th>
                        <th className="py-2 px-3 font-medium text-right">Reserved</th>
                        <th className="py-2 pl-3 font-medium text-right">Remaining</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono">
                      {SUPPLY_KEYS.map((key) => {
                        const isLow = remaining[key] <= w.lowStockThresholds[key];
                        return (
                          <tr key={key}>
                            <td className="py-2 pr-3 font-sans text-slate-200">
                              {SUPPLY_LABELS[key].label}{' '}
                              <span className="text-slate-500">({SUPPLY_LABELS[key].unit})</span>
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300">
                              {w.availableStock[key].toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right text-[#F59E0B]">
                              {w.reservedStock[key].toLocaleString()}
                            </td>
                            <td
                              className={`py-2 pl-3 text-right font-semibold ${
                                isLow ? 'text-[#EF4444]' : 'text-[#10B981]'
                              }`}
                            >
                              {remaining[key].toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openModal('add', w)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#10B981]/15 border border-[#10B981]/35 text-[#10B981] hover:bg-[#10B981]/25 transition-colors"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Add Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal('allocate', w)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB]/20 border border-[#2563EB]/40 text-blue-300 hover:bg-[#2563EB]/30 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Allocate Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => openModal('edit', w)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-slate-100 hover:border-slate-600 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Hub</span>
                </button>
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Modal Form for Add / Edit / Allocate */}
      {modal && activeWarehouse && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage warehouse inventory"
          className="fixed inset-0 z-[1000] bg-black/75 flex items-center justify-center p-4"
        >
          <Panel className="w-full max-w-lg p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100">
              {modal.kind === 'add'
                ? `Replenish Stock · ${activeWarehouse.name}`
                : modal.kind === 'allocate'
                  ? `Allocate Inventory · ${activeWarehouse.name}`
                  : `Edit Warehouse & Stock · ${activeWarehouse.name}`}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {modal.kind === 'allocate'
                ? 'Allocations cannot exceed remaining unreserved warehouse inventory.'
                : modal.kind === 'edit'
                  ? 'Total available stock cannot be set below currently reserved mission stock.'
                  : 'Add incoming supplier shipments to available warehouse inventory.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {modalError && (
                <div className="p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                  {modalError}
                </div>
              )}

              {modal.kind === 'edit' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="wh-sup-name" className="block text-xs text-slate-400 mb-1">
                      Supplier Name
                    </label>
                    <input
                      id="wh-sup-name"
                      value={supplierName}
                      onChange={(e) => setSupplierName(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="wh-status" className="block text-xs text-slate-400 mb-1">
                      Operational Status
                    </label>
                    <select
                      id="wh-status"
                      value={opStatus}
                      onChange={(e) =>
                        setOpStatus(e.target.value as Warehouse['operationalStatus'])
                      }
                      className="w-full px-3 py-2 text-xs bg-[#070B14] border border-slate-700 rounded-lg text-slate-100"
                    >
                      <option value="Operational">Operational</option>
                      <option value="Constrained">Constrained</option>
                      <option value="Offline">Offline</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {SUPPLY_KEYS.map((key) => {
                  const rem = getRemainingStock(activeWarehouse)[key];
                  return (
                    <div key={key}>
                      <label
                        htmlFor={`inv-${key}`}
                        className="block text-xs text-slate-300 mb-1"
                      >
                        {SUPPLY_LABELS[key].label}
                      </label>
                      <input
                        id={`inv-${key}`}
                        type="number"
                        min={0}
                        value={formQuantities[key]}
                        onChange={(e) =>
                          setFormQuantities((prev) => ({
                            ...prev,
                            [key]: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono bg-[#070B14] border border-slate-700 rounded-lg text-slate-100"
                      />
                      {modal.kind === 'allocate' && (
                        <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                          Remaining: {rem.toLocaleString()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#00E5FF] text-[#070B14] hover:bg-cyan-300"
                >
                  {modal.kind === 'add'
                    ? 'Confirm Replenishment'
                    : modal.kind === 'allocate'
                      ? 'Reserve Inventory'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </Panel>
        </div>
      )}
    </div>
  );
}
