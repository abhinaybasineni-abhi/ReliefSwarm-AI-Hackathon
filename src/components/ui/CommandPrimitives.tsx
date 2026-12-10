import React from 'react';
import type { MissionPriority, SeverityLevel } from '../../types/logistics';

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`bg-[#101827] border border-slate-800/90 rounded-xl ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-50">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  subtext,
  tone = 'default',
  onClick,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'default' | 'cyan' | 'amber' | 'red' | 'emerald' | 'violet';
  onClick?: () => void;
}) {
  const toneColor: Record<NonNullable<typeof tone>, string> = {
    default: 'text-slate-50',
    cyan: 'text-[#00E5FF]',
    amber: 'text-[#F59E0B]',
    red: 'text-[#EF4444]',
    emerald: 'text-[#10B981]',
    violet: 'text-[#8B5CF6]',
  };

  const inner = (
    <div className="p-4 sm:p-5 flex flex-col justify-between h-full text-left">
      <div className="text-xs font-medium text-slate-400 tracking-wide">
        {label}
      </div>
      <div className={`mt-2 text-2xl sm:text-3xl font-mono font-semibold tracking-tight ${toneColor[tone]}`}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
      {subtext && (
        <div className="mt-2 text-xs text-slate-400 truncate">{subtext}</div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="bg-[#101827] border border-slate-800/90 hover:border-slate-700 rounded-xl transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="bg-[#101827] border border-slate-800/90 rounded-xl">
      {inner}
    </div>
  );
}

export function StatusIndicator({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'critical' | 'violet';
}) {
  const styles: Record<NonNullable<typeof tone>, string> = {
    neutral: 'text-slate-300 bg-slate-800/70 border-slate-700/80',
    info: 'text-[#00E5FF] bg-[#00E5FF]/10 border-[#00E5FF]/30',
    success: 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30',
    warning: 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    critical: 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30',
    violet: 'text-[#8B5CF6] bg-[#8B5CF6]/10 border-[#8B5CF6]/30',
  };

  const glyph: Record<NonNullable<typeof tone>, string> = {
    neutral: '▪',
    info: '◆',
    success: '✓',
    warning: '▲',
    critical: '✖',
    violet: '◈',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      <span aria-hidden="true">{glyph[tone]}</span>
      <span>{label}</span>
    </span>
  );
}

export function severityTone(sev: SeverityLevel): 'neutral' | 'info' | 'warning' | 'critical' {
  switch (sev) {
    case 'Critical':
      return 'critical';
    case 'High':
      return 'warning';
    case 'Moderate':
      return 'info';
    default:
      return 'neutral';
  }
}

export function priorityTone(p: MissionPriority): 'neutral' | 'info' | 'warning' | 'critical' {
  if (p.startsWith('P1')) return 'critical';
  if (p.startsWith('P2')) return 'warning';
  if (p.startsWith('P3')) return 'info';
  return 'neutral';
}

export function formatUtcTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl bg-[#0B111E]">
      <div className="text-sm font-medium text-slate-200">{title}</div>
      <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-blue-500 text-white transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
