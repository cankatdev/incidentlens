import { useSimulation } from '../simulation/SimulationContext'
import { clock, incidentMeta } from '../simulation/config'

function LensMark() {
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#161a22" stroke="#2e3442" />
      <circle cx="14" cy="14" r="6.5" fill="none" stroke="#338ced" strokeWidth="2.25" />
      <path d="m19 19 5.5 5.5" stroke="#e7e9ee" strokeWidth="2.25" strokeLinecap="round" />
      <circle cx="14" cy="14" r="2" fill="#dc3c3d" />
    </svg>
  )
}

export function TopBar() {
  const { incidentActive, scenario, tick } = useSimulation()

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <LensMark />
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-tight text-ink">IncidentLens</p>
            <p className="text-xs text-ink-faint">Interactive Cloud Incident Simulator</p>
          </div>
        </div>

        <div className="hidden h-8 w-px bg-line md:block" aria-hidden />

        <div className="flex flex-wrap items-center gap-3" aria-live="polite">
          {incidentActive ? (
            <>
              <span className="inline-flex items-center gap-2 rounded-full border border-root/40 bg-root/10 px-3 py-1 text-xs font-medium text-root-ink">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full rounded-full bg-root opacity-60 motion-safe:animate-ping" />
                  <span className="relative inline-flex size-2 rounded-full bg-root" />
                </span>
                Incident detected
              </span>
              <p className="text-xs text-ink-muted">
                <span className="font-mono text-ink">{incidentMeta.id}</span>
                <span className="mx-2 text-ink-faint">·</span>
                {scenario.name}
                <span className="mx-2 text-ink-faint">·</span>
                <span className="rounded border border-line-strong px-1.5 py-0.5 font-mono text-[11px] text-ink">
                  {incidentMeta.severity}
                </span>
              </p>
            </>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/5 px-3 py-1 text-xs font-medium text-ink-muted">
              <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                <path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              All systems operational
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-4 text-xs text-ink-faint">
          <span className="hidden sm:inline">{incidentMeta.environment}</span>
          <span>
            Updated <span className="font-mono text-ink-muted">{clock(tick)} UTC</span>
          </span>
        </div>
      </div>
    </header>
  )
}
