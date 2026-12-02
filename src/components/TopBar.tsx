import { ROUTES, hrefFor, useRoute } from '../lib/router'
import type { Route } from '../lib/router'
import { useSimulation } from '../simulation/SimulationContext'
import { clock, incidentMeta } from '../simulation/config'

const LABELS: Record<Route, string> = {
  overview: 'Overview',
  scenarios: 'Scenarios',
  postmortem: 'Postmortem',
}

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

function Nav() {
  const route = useRoute()
  const { completedRun } = useSimulation()
  return (
    <nav aria-label="Main" className="flex items-center gap-1 rounded-lg border border-line bg-panel p-1">
      {ROUTES.map((r) => {
        const active = r === route
        return (
          <a
            key={r}
            href={hrefFor(r)}
            aria-current={active ? 'page' : undefined}
            className={`relative rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-series ${
              active ? 'bg-panel-raised text-ink shadow-sm shadow-black/40' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {LABELS[r]}
            {r === 'postmortem' && completedRun && !active && (
              <span className="absolute top-1 right-1 size-1.5 rounded-full bg-series" aria-label="report ready" />
            )}
          </a>
        )
      })}
    </nav>
  )
}

export function TopBar() {
  const { incidentActive, scenario, tick } = useSimulation()

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <a href={hrefFor('overview')} className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-series">
          <LensMark />
          <div className="leading-tight">
            <p className="text-[15px] font-semibold tracking-tight text-ink">IncidentLens</p>
            <p className="text-xs text-ink-faint">Interactive Cloud Incident Simulator</p>
          </div>
        </a>

        <Nav />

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
              <p className="hidden text-xs text-ink-muted 2xl:block">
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
          <span className="hidden lg:inline">{incidentMeta.environment}</span>
          <span>
            Updated <span className="font-mono text-ink-muted">{clock(tick)} UTC</span>
          </span>
        </div>
      </div>
    </header>
  )
}
