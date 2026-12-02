import type { ReactNode } from 'react'
import { kpis } from '../data/mockData'
import { serviceGraph } from '../data/serviceGraph'
import { statusOrder, statusStyles } from '../lib/status'

interface KpiCardProps {
  label: string
  value: string
  unit?: string
  footer: ReactNode
  children?: ReactNode
}

function KpiCard({ label, value, unit, footer, children }: KpiCardProps) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-panel p-5">
      <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">{label}</p>
      <p className="mt-3 flex items-baseline gap-1.5">
        <span className="text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</span>
        {unit && <span className="text-sm text-ink-muted">{unit}</span>}
      </p>
      {children}
      <div className="mt-auto pt-4 text-xs text-ink-muted">{footer}</div>
    </div>
  )
}

function StatusChip({ tone, children }: { tone: 'affected' | 'root-cause'; children: ReactNode }) {
  const s = statusStyles[tone]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium ${s.border} ${s.bg} ${s.text}`}
    >
      <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
        <path d="M6 1.5 11 10.5H1Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M6 5v2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="6" cy="8.9" r=".7" fill="currentColor" />
      </svg>
      {children}
    </span>
  )
}

export function KpiCards() {
  const counts = statusOrder.map((status) => ({
    status,
    count: serviceGraph.services.filter((s) => s.status === status).length,
  }))

  return (
    <div className="grid gap-4 sm:grid-cols-3 lg:gap-5">
      <KpiCard
        label="Services"
        value={String(serviceGraph.services.length)}
        footer={
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {counts.map(({ status, count }) => (
              <li key={status} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${statusStyles[status].dot}`} aria-hidden />
                <span className="tabular-nums text-ink">{count}</span> {statusStyles[status].label.toLowerCase()}
              </li>
            ))}
          </ul>
        }
      >
        <div className="mt-3 flex h-1.5 gap-0.5" aria-hidden>
          {counts.map(({ status, count }) => (
            <span
              key={status}
              className={`rounded-full ${statusStyles[status].dot}`}
              style={{ flexGrow: count }}
            />
          ))}
        </div>
      </KpiCard>

      <KpiCard
        label="Latency · p95"
        value={kpis.latencyMs.toLocaleString('en-US')}
        unit="ms"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Baseline <span className="text-ink tabular-nums">{kpis.latencyBaselineMs} ms</span>
            </span>
            <StatusChip tone="affected">SLO {kpis.latencySloMs} ms breached</StatusChip>
          </div>
        }
      />

      <KpiCard
        label="Availability"
        value={kpis.availability.toFixed(1)}
        unit="%"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Target <span className="text-ink tabular-nums">{kpis.availabilitySlo}%</span>
            </span>
            <StatusChip tone="root-cause">Error budget exhausted</StatusChip>
          </div>
        }
      />
    </div>
  )
}
