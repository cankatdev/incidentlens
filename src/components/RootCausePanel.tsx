import type { ReactNode } from 'react'
import { serviceById, serviceGraph } from '../data/serviceGraph'
import type { ServiceStatus } from '../engine'
import { formatLatency, statusStyles } from '../lib/status'
import { useSimulation } from '../simulation/SimulationContext'
import { ENTRY_SERVICE_ID, clock } from '../simulation/config'
import { Panel } from './Panel'

function SectionLabel({ children }: { children: string }) {
  return <h3 className="mb-3 text-[11px] font-medium tracking-wider text-ink-faint uppercase">{children}</h3>
}

const nameOf = (id: string) => serviceById.get(id)?.name ?? id

function Shell({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative xl:col-start-2 xl:row-span-2 xl:row-start-1">
      <Panel
        title="Root Cause Analysis"
        subtitle="From simulated metrics and topology"
        className="xl:absolute xl:inset-0"
        actions={actions}
      >
        <div className="flex flex-col divide-y divide-line xl:min-h-0 xl:flex-1 xl:overflow-y-auto">{children}</div>
      </Panel>
    </div>
  )
}

function IdleState() {
  const { scenario } = useSimulation()
  return (
    <Shell>
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <span className="flex size-11 items-center justify-center rounded-full border border-line-strong bg-white/5 text-ink-muted">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </span>
        <p className="mt-4 text-sm font-semibold text-ink">No active incident</p>
        <p className="mt-1 max-w-64 text-sm text-ink-muted">
          Pick a scenario above the service map and press <span className="text-ink">Trigger incident</span> to watch the failure spread.
        </p>
      </div>
      <div className="p-5">
        <SectionLabel>Selected scenario</SectionLabel>
        <p className="text-sm font-medium text-ink">{scenario.name}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">{scenario.summary}</p>
        <p className="mt-3 text-xs text-ink-faint">
          Fault injected into <span className="text-ink-muted">{nameOf(scenario.targetServiceId)}</span>
        </p>
      </div>
    </Shell>
  )
}

export function RootCausePanel() {
  const { phase, scenario, result, tick, frame } = useSimulation()
  if (phase === 'idle') return <IdleState />

  const start = result.faultStartTick
  const elapsed = Math.max(0, tick - start + 1)
  const root = statusStyles['root-cause']
  const rootState = frame.services[result.rootCauseId]
  const rootBaseline = serviceById.get(result.rootCauseId)
  const reached = result.impactOrder.filter((id) => (result.firstImpactTick[id] ?? Infinity) <= tick)
  const entryImpact = result.firstImpactTick[ENTRY_SERVICE_ID]
  const userImpactAfter = entryImpact !== null && entryImpact <= tick ? `${entryImpact - start} min` : '—'

  const events: { tick: number; text: string; tone: ServiceStatus }[] = reached.map((id) =>
    id === result.rootCauseId
      ? { tick: result.firstImpactTick[id]!, text: `Fault in ${nameOf(id)}: ${scenario.name.toLowerCase()}`, tone: 'root-cause' }
      : {
          tick: result.firstImpactTick[id]!,
          text: id === ENTRY_SERVICE_ID ? `${nameOf(id)} degraded · users impacted` : `${nameOf(id)} degraded`,
          tone: 'affected',
        },
  )

  return (
    <Shell
      actions={
        <div className="text-right">
          <p className="font-mono text-lg font-semibold text-ink tabular-nums">T+{String(elapsed).padStart(2, '0')}</p>
          <p className="flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
            {phase === 'running' && <span className="size-1.5 rounded-full bg-root motion-safe:animate-pulse" aria-hidden />}
            {phase === 'running' ? 'live' : 'complete'}
          </p>
        </div>
      }
    >
      {elapsed === 0 ? (
        <div className="p-5 text-sm text-ink-muted">Injecting fault…</div>
      ) : (
        <>
          <div className="p-5">
            <div className={`rounded-lg border ${root.border} ${root.bg} p-4`}>
              <div className="flex items-center justify-between gap-3">
                <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase ${root.text}`}>
                  <span className={`size-2 rounded-full ${root.dot}`} aria-hidden />
                  Root cause
                </span>
                <span className="text-xs text-ink-muted">{nameOf(result.rootCauseId)}</span>
              </div>
              <p className="mt-2 text-[15px] font-semibold text-ink">{scenario.name}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{scenario.summary}</p>
            </div>
          </div>

          <div className="p-5">
            <SectionLabel>Evidence</SectionLabel>
            <dl className="grid grid-cols-2 gap-2">
              {[
                {
                  label: `${nameOf(result.rootCauseId)} p95`,
                  value: formatLatency(rootState.latencyMs),
                  hint: rootBaseline ? `baseline ${formatLatency(rootBaseline.latencyMs)}` : undefined,
                },
                { label: `${nameOf(result.rootCauseId)} errors`, value: `${rootState.errorRate.toFixed(1)}%` },
                { label: 'Services impacted', value: `${reached.length} of ${serviceGraph.services.length}` },
                { label: 'Time to user impact', value: userImpactAfter },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-line bg-panel-raised px-3 py-2.5">
                  <dt className="text-[11px] text-ink-faint">{item.label}</dt>
                  <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{item.value}</dd>
                  {item.hint && <dd className="text-[10px] text-ink-faint">{item.hint}</dd>}
                </div>
              ))}
            </dl>
          </div>

          <div className="p-5">
            <SectionLabel>Impact propagation</SectionLabel>
            <ol className="flex flex-col">
              {reached.map((id, i) => {
                const s = statusStyles[frame.services[id].status]
                const isLast = i === reached.length - 1
                return (
                  <li key={id} className="fade-in flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${s.dot}`} aria-hidden />
                      {!isLast && <span className="my-1 w-px flex-1 bg-line-strong" aria-hidden />}
                    </div>
                    <div className={`flex flex-1 items-center justify-between gap-2 ${isLast ? '' : 'pb-3'}`}>
                      <span className="text-[13px] font-medium text-ink">{nameOf(id)}</span>
                      <span className="flex items-center gap-2 text-[11px]">
                        <span className="font-mono text-ink-faint">T+{result.firstImpactTick[id]! - start}</span>
                        <span className={s.text}>{s.label}</span>
                      </span>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="p-5">
            <SectionLabel>Recommended actions</SectionLabel>
            <ol className="flex flex-col gap-2.5">
              {scenario.recommendedActions.map((action, i) => (
                <li key={action} className="flex gap-3 text-sm text-ink-muted">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-line-strong text-[11px] font-medium text-ink tabular-nums">
                    {i + 1}
                  </span>
                  <span className="leading-5">{action}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="p-5">
            <SectionLabel>Timeline · UTC</SectionLabel>
            <ol className="flex flex-col gap-2.5">
              {[...events].reverse().map((event) => (
                <li key={event.text} className="fade-in flex items-baseline gap-3 text-sm">
                  <span className="w-10 shrink-0 font-mono text-xs text-ink-faint">{clock(event.tick)}</span>
                  <span className={`size-1.5 shrink-0 translate-y-[-1px] rounded-full ${statusStyles[event.tone].dot}`} aria-hidden />
                  <span className="text-ink-muted">{event.text}</span>
                </li>
              ))}
              <li className="flex items-baseline gap-3 text-sm">
                <span className="w-10 shrink-0 font-mono text-xs text-ink-faint">{clock(start - 1)}</span>
                <span className="size-1.5 shrink-0 translate-y-[-1px] rounded-full bg-ink-faint" aria-hidden />
                <span className="text-ink-muted">Scenario triggered</span>
              </li>
            </ol>
          </div>
        </>
      )}
    </Shell>
  )
}
