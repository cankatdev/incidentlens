import { useMemo } from 'react'
import { serviceById, serviceGraph } from '../data/serviceGraph'
import { scenarios, simulate } from '../engine'
import type { Scenario } from '../engine'
import { ServiceIcon } from '../components/serviceMap/ServiceIcon'
import { formatLatency, statusStyles } from '../lib/status'
import { hrefFor, navigate } from '../lib/router'
import { useSimulation } from '../simulation/SimulationContext'
import { ENTRY_SERVICE_ID, SIM_TICKS } from '../simulation/config'

/** Noise-free preview of where a scenario ends up, from the same engine. */
function expectedImpact(scenario: Scenario) {
  const result = simulate(serviceGraph, scenario, { ticks: SIM_TICKS })
  const last = result.frames[result.frames.length - 1].services
  return {
    affected: result.impactOrder,
    latencyMs: last[ENTRY_SERVICE_ID].latencyMs,
    availability: 100 - last[ENTRY_SERVICE_ID].errorRate,
    timeToUserImpact:
      result.firstImpactTick[ENTRY_SERVICE_ID] === null ? null : result.firstImpactTick[ENTRY_SERVICE_ID]! - result.faultStartTick,
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel-raised px-3 py-2.5">
      <dt className="text-[11px] text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{value}</dd>
    </div>
  )
}

function ScenarioCard({ scenario }: { scenario: Scenario }) {
  const sim = useSimulation()
  const impact = useMemo(() => expectedImpact(scenario), [scenario])
  const target = serviceById.get(scenario.targetServiceId)
  const selected = sim.scenario.id === scenario.id
  const running = sim.phase === 'running'
  const hasReport = sim.completedRun?.scenario.id === scenario.id

  return (
    <article
      className={`flex flex-col rounded-xl border bg-panel p-5 transition-colors duration-200 ${selected ? 'border-series/50' : 'border-line hover:border-line-strong'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas/60 text-ink-muted">
            {target && <ServiceIcon kind={target.kind} className="size-5" />}
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-ink">{scenario.name}</h2>
            <p className="text-xs text-ink-faint">
              Fault in <span className="text-ink-muted">{target?.name ?? scenario.targetServiceId}</span>
            </p>
          </div>
        </div>
        {selected && (
          <span className="rounded-full border border-series/40 bg-series/10 px-2 py-0.5 text-[11px] font-medium text-[#84b9f3]">
            {running ? 'Running' : 'Selected'}
          </span>
        )}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-ink-muted">{scenario.summary}</p>

      <h3 className="mt-5 mb-2 text-[11px] font-medium tracking-wider text-ink-faint uppercase">Injected fault</h3>
      <p className="text-sm text-ink-muted">
        +{scenario.fault.latencyMs} ms latency and +{scenario.fault.errorRate} pts errors, reaching full strength over{' '}
        {scenario.fault.rampTicks} min.
      </p>

      <h3 className="mt-5 mb-2 text-[11px] font-medium tracking-wider text-ink-faint uppercase">Expected impact</h3>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Gateway p95" value={formatLatency(impact.latencyMs)} />
        <Stat label="Availability" value={`${impact.availability.toFixed(1)}%`} />
        <Stat label="Services affected" value={`${impact.affected.length} of ${serviceGraph.services.length}`} />
        <Stat label="Time to user impact" value={impact.timeToUserImpact === null ? '—' : `${impact.timeToUserImpact} min`} />
      </dl>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Services affected">
        {impact.affected.map((id) => {
          const s = statusStyles[id === scenario.targetServiceId ? 'root-cause' : 'affected']
          return (
            <li key={id} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] ${s.border} ${s.bg} ${s.text}`}>
              <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
              {serviceById.get(id)?.name ?? id}
            </li>
          )
        })}
      </ul>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-6">
        <button
          type="button"
          disabled={running}
          onClick={() => {
            sim.run(scenario.id)
            navigate('overview')
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-root px-3 text-xs font-semibold text-white transition-colors hover:bg-[#e54b4c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-root disabled:cursor-default disabled:bg-root/25 disabled:text-root-ink"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" fill="currentColor" />
          </svg>
          Run scenario
        </button>
        {!selected && !running && (
          <button
            type="button"
            onClick={() => sim.selectScenario(scenario.id)}
            className="inline-flex h-8 items-center rounded-lg border border-line-strong px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-series"
          >
            Select
          </button>
        )}
        {hasReport && (
          <a href={hrefFor('postmortem')} className="ml-auto text-xs font-medium text-[#84b9f3] hover:underline">
            View postmortem →
          </a>
        )}
      </div>
    </article>
  )
}

export function ScenariosPage() {
  return (
    <section aria-labelledby="scenarios-title">
      <div className="mb-5">
        <h1 id="scenarios-title" className="text-lg font-semibold text-ink">
          Scenarios
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">
          Each scenario injects a fault into one service. Running it plays the failure on the overview map; when it
          finishes, a postmortem is generated from the timeline.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 lg:gap-5">
        {scenarios.map((s) => (
          <ScenarioCard key={s.id} scenario={s} />
        ))}
      </div>
    </section>
  )
}
