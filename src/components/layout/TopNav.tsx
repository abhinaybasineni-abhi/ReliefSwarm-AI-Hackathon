import React, { useState } from 'react';
import {
  Bell,
  FlaskConical,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
} from 'lucide-react';
import { NAV_ITEMS } from './Sidebar';
import { useSwarm } from '../../context/SwarmContext';
import { formatUtcTime } from '../ui/CommandPrimitives';

export function TopNav({
  collapsed,
  onToggleCollapse,
  onOpenMobile,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobile: () => void;
}) {
  const {
    activeSection,
    setActiveSection,
    globalSearch,
    setGlobalSearch,
    state,
    markNotificationRead,
    markAllNotificationsRead,
    resetAllData,
  } = useSwarm();

  const [notifOpen, setNotifOpen] = useState(false);

  const currentTitle =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label ?? 'Command Center';
  const unreadCount = state.notifications.filter((n) => !n.read).length;

  return (
    <header className="h-16 px-4 sm:px-6 bg-[#0B111E]/95 border-b border-slate-800/90 flex items-center justify-between gap-4 shrink-0 relative z-[900]">
      {/* Zone 1: Sidebar control + Brand/Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-slate-50"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="lg:hidden font-semibold text-slate-50 whitespace-nowrap">
            ReliefSwarm AI
          </span>
          <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
            Operations
          </span>
          <span className="hidden sm:inline text-slate-600" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-slate-100 truncate">
            {currentTitle}
          </span>
        </div>
      </div>

      {/* Zone 2: Search Filter */}
      <div className="hidden md:flex items-center flex-1 max-w-sm">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Filter incidents, missions, hubs..."
            aria-label="Filter incidents, missions, hubs"
            className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#070B14] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
          />
        </div>
      </div>

      {/* Zone 3: Notifications + Primary CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notifOpen}
            className="relative p-2 rounded-lg border border-slate-800 bg-[#101827] text-slate-300 hover:text-slate-50 hover:border-slate-700 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded bg-[#EF4444] text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#101827] border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-100">
                  Operational Alerts
                </span>
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="text-xs text-[#00E5FF] hover:underline"
                >
                  Mark all read
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80">
                {state.notifications.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400 text-center">
                    No active notifications.
                  </div>
                ) : (
                  state.notifications.slice(0, 8).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setActiveSection(n.targetSection);
                        setNotifOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-800/60 transition-colors ${
                        n.read ? 'opacity-65' : 'bg-slate-800/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-medium ${
                            n.severity === 'critical'
                              ? 'text-[#EF4444]'
                              : n.severity === 'warning'
                                ? 'text-[#F59E0B]'
                                : n.severity === 'success'
                                  ? 'text-[#10B981]'
                                  : 'text-[#00E5FF]'
                          }`}
                        >
                          {n.title}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatUtcTime(n.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300 line-clamp-2">
                        {n.message}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void resetAllData()}
          title="Reset scenario data"
          aria-label="Reset scenario data"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 bg-[#101827] text-slate-300 hover:text-slate-100 hover:border-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('simulation-lab')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 shadow-[0_0_20px_rgba(37,99,235,0.3)]"
        >
          <FlaskConical className="w-4 h-4" />
          <span>Simulation Lab</span>
        </button>
      </div>
    </header>
  );
}
