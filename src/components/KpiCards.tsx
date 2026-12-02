import type { ReactNode } from 'react'
import { serviceById, serviceGraph } from '../data/serviceGraph'
import { useSimulation } from '../simulation/SimulationContext'
import { ENTRY_SERVICE_ID, slo } from '../simulation/config'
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

type ChipTone = 'ok' | 'affected' | 'root-cause'

function StatusChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  const s = statusStyles[tone === 'ok' ? 'healthy' : tone]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium ${s.border} ${s.bg} ${s.text}`}>
      <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
        {tone === 'ok' ? (
          <path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <>
            <path d="M6 1.5 11 10.5H1Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M6 5v2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="6" cy="8.9" r=".7" fill="currentColor" />
          </>
        )}
      </svg>
      {children}
    </span>
  )
}

export function KpiCards() {
  const { frame } = useSimulation()
  const states = Object.values(frame.services)
  const counts = statusOrder.map((status) => ({
    status,
    count: states.filter((s) => s.status === status).length,
  }))

  const entry = frame.services[ENTRY_SERVICE_ID]
  const baselineLatency = serviceById.get(ENTRY_SERVICE_ID)?.latencyMs ?? 0
  const availability = 100 - entry.errorRate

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
          {counts
            .filter(({ count }) => count > 0)
            .map(({ status, count }) => (
              <span
                key={status}
                className={`rounded-full transition-[flex-grow] duration-500 ${statusStyles[status].dot}`}
                style={{ flexGrow: count }}
              />
            ))}
        </div>
      </KpiCard>

      <KpiCard
        label="Latency · p95"
        value={entry.latencyMs.toLocaleString('en-US')}
        unit="ms"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Baseline <span className="text-ink tabular-nums">{baselineLatency} ms</span>
            </span>
            {entry.latencyMs > slo.latencyMs ? (
              <StatusChip tone="affected">SLO {slo.latencyMs} ms breached</StatusChip>
            ) : (
              <StatusChip tone="ok">Within SLO</StatusChip>
            )}
          </div>
        }
      />

      <KpiCard
        label="Availability"
        value={availability.toFixed(1)}
        unit="%"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Target <span className="text-ink tabular-nums">{slo.availability}%</span>
            </span>
            {availability < slo.availability ? (
              <StatusChip tone="root-cause">Below target</StatusChip>
            ) : (
              <StatusChip tone="ok">On target</StatusChip>
            )}
          </div>
        }
      />
    </div>
  )
}
