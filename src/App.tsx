import React, { useState } from 'react';
import { X } from 'lucide-react';
import { SwarmProvider, useSwarm } from './context/SwarmContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopNav } from './components/layout/TopNav';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { DisasterIntelligencePage } from './pages/DisasterIntelligencePage';
import { LiveOperationsMapPage } from './pages/LiveOperationsMapPage';
import { AgentNetworkPage } from './pages/AgentNetworkPage';
import { SimulationLabPage } from './pages/SimulationLabPage';
import { SupplyIntelligencePage } from './pages/SupplyIntelligencePage';
import { FleetOperationsPage } from './pages/FleetOperationsPage';
import { MissionControlPage } from './pages/MissionControlPage';
import { DecisionIntelligencePage } from './pages/DecisionIntelligencePage';
import { AnalyticsPage } from './pages/AnalyticsPage';

function CommandShell() {
  const { activeSection, loading, toast, clearToast } = useSwarm();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const renderSection = () => {
    switch (activeSection) {
      case 'command-center':
        return <CommandCenterPage />;
      case 'disaster-intelligence':
        return <DisasterIntelligencePage />;
      case 'live-map':
        return <LiveOperationsMapPage />;
      case 'agent-network':
        return <AgentNetworkPage />;
      case 'simulation-lab':
        return <SimulationLabPage />;
      case 'supply-intelligence':
        return <SupplyIntelligencePage />;
      case 'fleet-operations':
        return <FleetOperationsPage />;
      case 'mission-control':
        return <MissionControlPage />;
      case 'decision-intelligence':
        return <DecisionIntelligencePage />;
      case 'analytics':
        return <AnalyticsPage />;
      default:
        return <CommandCenterPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex command-grid-bg overflow-x-clip">
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopNav
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onOpenMobile={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-7 overflow-y-auto overflow-x-clip">
          {loading ? (
            <div className="space-y-4">
              <div className="h-14 rounded-xl bg-[#101827] border border-slate-800 animate-pulse" />
              <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-24 rounded-xl bg-[#101827] border border-slate-800 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 rounded-xl bg-[#101827] border border-slate-800 animate-pulse" />
            </div>
          ) : (
            renderSection()
          )}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[1100] w-[calc(100%-2rem)] max-w-md px-4 py-2.5 rounded-xl border shadow-2xl backdrop-blur-md flex items-start gap-3 text-xs ${
            toast.tone === 'error'
              ? 'bg-[#1A0E13]/95 border-[#EF4444]/60 text-red-200'
              : toast.tone === 'success'
                ? 'bg-[#0B1F19]/95 border-[#10B981]/60 text-emerald-200'
                : toast.tone === 'warning'
                  ? 'bg-[#1D160B]/95 border-[#F59E0B]/60 text-amber-200'
                  : 'bg-[#101827]/95 border-[#00E5FF]/50 text-slate-100'
          }`}
        >
          <span className="flex-1 leading-relaxed">{toast.text}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unexpected rendering error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#101827] border border-slate-800 rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-50">
              ReliefSwarm AI Recovery Mode
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              A rendering error interrupted the command interface:{' '}
              <span className="font-mono text-xs text-[#EF4444]">
                {this.state.errorMessage}
              </span>
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('reliefswarm_ai_state_v1');
                } catch {
                  // Ignore storage access errors
                }
                window.location.reload();
              }}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#00E5FF] text-[#070B14] hover:bg-cyan-300 transition-colors"
            >
              Reset Cache &amp; Reload Command Center
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <SwarmProvider>
        <CommandShell />
      </SwarmProvider>
    </AppErrorBoundary>
  );
}
