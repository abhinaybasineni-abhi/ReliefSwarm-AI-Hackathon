import React from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  ClipboardCheck,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Network,
  Package,
  Truck,
  X,
} from 'lucide-react';
import type { NavSectionId } from '../../types/logistics';
import { useSwarm } from '../../context/SwarmContext';

export interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'command-center', label: 'Command Center', icon: LayoutDashboard },
  { id: 'disaster-intelligence', label: 'Disaster Intelligence', icon: AlertTriangle },
  { id: 'live-map', label: 'Live Operations Map', icon: MapIcon },
  { id: 'agent-network', label: 'AI Agent Network', icon: Network },
  { id: 'simulation-lab', label: 'Simulation Lab', icon: FlaskConical },
  { id: 'supply-intelligence', label: 'Supply Intelligence', icon: Package },
  { id: 'fleet-operations', label: 'Fleet Operations', icon: Truck },
  { id: 'mission-control', label: 'Mission Control', icon: ClipboardCheck },
  { id: 'decision-intelligence', label: 'Decision Intelligence', icon: BrainCircuit },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function Sidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { activeSection, setActiveSection, state } = useSwarm();

  const activeIncidentsCount = state.incidents.filter((i) => i.status !== 'Resolved').length;
  const activeMissionsCount = state.missions.filter((m) => m.status !== 'Delivered').length;

  const renderNavList = (isCompact: boolean) => (
    <nav aria-label="Primary sections" className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        const badgeCount =
          item.id === 'disaster-intelligence'
            ? activeIncidentsCount
            : item.id === 'mission-control'
              ? activeMissionsCount
              : null;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setActiveSection(item.id);
              onCloseMobile();
            }}
            aria-current={isActive ? 'page' : undefined}
            title={isCompact ? item.label : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
              isActive
                ? 'bg-[#00E5FF]/10 text-[#00E5FF] border border-[#00E5FF]/30'
                : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-50 border border-transparent'
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#00E5FF]' : 'text-slate-400'}`} />
            {!isCompact && (
              <>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {badgeCount !== null && (
                  <span className="font-mono text-xs text-slate-400 tabular-nums">
                    {badgeCount}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#0B111E] border-r border-slate-800/90 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-800/90 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#00E5FF]/15 border border-[#00E5FF]/40 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-[#00E5FF]" />
          </div>
          {!collapsed && (
            <span className="font-semibold tracking-tight text-slate-50 whitespace-nowrap">
              ReliefSwarm AI
            </span>
          )}
        </div>

        {renderNavList(collapsed)}

        {!collapsed && (
          <div className="p-4 border-t border-slate-800/90 text-xs text-slate-400 space-y-1">
            <div className="text-slate-300 font-medium">Nagapattinam Theater</div>
            <div>Simulated Operations Dataset</div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[950] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#0B111E] border-r border-slate-800 flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#00E5FF]/15 border border-[#00E5FF]/40 flex items-center justify-center">
                  <Activity className="w-4 h-4 text-[#00E5FF]" />
                </div>
                <span className="font-semibold text-slate-50 whitespace-nowrap">
                  ReliefSwarm AI
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavList(false)}
          </aside>
        </div>
      )}
    </>
  );
}
