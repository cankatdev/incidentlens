import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { serviceById, serviceGraph } from '../data/serviceGraph'
import { explainCandidate, rankRootCauses, suggestFix } from '../engine'
import type { CandidateVerdict, RootCauseCandidate, ServiceLookup, ServiceStatus } from '../engine'
import { statusStyles } from '../lib/status'
import { useSimulation } from '../simulation/SimulationContext'
import { ENTRY_SERVICE_ID, clock } from '../simulation/config'
import { Panel } from './Panel'

const lookup: ServiceLookup = (id) => {
  const s = serviceById.get(id)
  return { name: s?.name ?? id, kind: s?.kind }
}
const nameOf = (id: string) => lookup(id).name

const verdictLabel: Record<CandidateVerdict, string> = {
  unexplained: 'Unexplained anomaly',
  explained: 'Symptom',
  healthy: 'Normal',
}

function SectionLabel({ children, aside }: { children: string; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-[11px] font-medium tracking-wider text-ink-faint uppercase">{children}</h3>
      {aside}
    </div>
  )
}

function Shell({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative xl:col-start-2 xl:row-span-2 xl:row-start-1">
      <Panel
        title="Root Cause Analysis"
        subtitle="Ranked from observed metrics and topology"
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
          Once triggered, the analysis only sees metrics; it is not told which service was broken.
        </p>
      </div>
    </Shell>
  )
}

function ConfidenceBar({ value, tone }: { value: number; tone: 'top' | 'other' }) {
  return (
    <div className="h-1 overflow-hidden rounded-full bg-white/5" aria-hidden>
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${tone === 'top' ? 'bg-root' : 'bg-ink-faint'}`}
        style={{ width: `${Math.max(value * 100, value > 0 ? 2 : 0)}%` }}
      />
    </div>
  )
}

function TopCandidate({ candidate, matches }: { candidate: RootCauseCandidate; matches: boolean }) {
  const root = statusStyles['root-cause']
  const fix = suggestFix(candidate, lookup)
  return (
    <div className="p-5">
      <div className={`rounded-lg border ${root.border} ${root.bg} p-4`}>
        <div className="flex items-center justify-between gap-3">
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase ${root.text}`}>
            <span className={`size-2 rounded-full ${root.dot}`} aria-hidden />
            Most likely root cause
          </span>
          <span className="text-sm font-semibold text-ink tabular-nums">{Math.round(candidate.confidence * 100)}%</span>
        </div>
        <p className="mt-2 text-[15px] font-semibold text-ink">{nameOf(candidate.serviceId)}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{explainCandidate(candidate, lookup)}</p>
        {fix && (
          <div className="mt-3 flex gap-2 rounded-md border border-line bg-canvas/50 px-3 py-2.5 text-sm text-ink-muted">
            <svg viewBox="0 0 16 16" className="mt-0.5 size-3.5 shrink-0 text-ink-faint" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M10.5 2.5a3 3 0 0 0-3.9 3.9L2.5 10.5a1.4 1.4 0 0 0 2 2l4.1-4.1a3 3 0 0 0 3.9-3.9l-1.8 1.8-1.6-.4-.4-1.6z" />
            </svg>
            <span>
              <span className="font-medium text-ink">Suggested fix: </span>
              {fix}
            </span>
          </div>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-faint">
          {matches ? (
            <>
              <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                <path d="m2.5 6.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Matches the injected fault
            </>
          ) : (
            'Does not match the injected fault yet'
          )}
        </p>
      </div>
    </div>
  )
}

function CandidateRow({ candidate, rank, state }: { candidate: RootCauseCandidate; rank: number; state: ServiceStatus }) {
  const s = statusStyles[state]
  const fix = rank > 1 ? suggestFix(candidate, lookup) : null
  return (
    <li className="fade-in py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-line-strong text-[11px] font-medium text-ink tabular-nums">
          {rank}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 truncate text-[13px] font-medium text-ink">
              <span className={`size-1.5 shrink-0 rounded-full ${s.dot}`} aria-label={s.label} />
              {nameOf(candidate.serviceId)}
              <span className="text-[11px] font-normal text-ink-faint">· {verdictLabel[candidate.verdict]}</span>
            </span>
            <span className="text-xs text-ink-muted tabular-nums">{Math.round(candidate.confidence * 100)}%</span>
          </span>
          <span className="mt-1.5 block">
            <ConfidenceBar value={candidate.confidence} tone={rank === 1 ? 'top' : 'other'} />
          </span>
        </span>
      </div>
      {rank > 1 && (
        <div className="mt-1.5 pl-8 text-xs leading-relaxed text-ink-faint">
          <p>{explainCandidate(candidate, lookup)}</p>
          {fix && <p className="mt-0.5 text-ink-muted">{fix}</p>}
        </div>
      )}
    </li>
  )
}

export function RootCausePanel() {
  const { phase, scenario, result, tick, frame } = useSimulation()
  const ranking = useMemo(() => rankRootCauses(serviceGraph, frame.services), [frame])
  if (phase === 'idle') return <IdleState />

  const start = result.faultStartTick
  const elapsed = Math.max(0, tick - start + 1)
  const top = ranking.candidates[0]
  const reached = result.impactOrder.filter((id) => (result.firstImpactTick[id] ?? Infinity) <= tick)

  const events: { tick: number; text: string; tone: ServiceStatus }[] = reached.map((id) => ({
    tick: result.firstImpactTick[id]!,
    text:
      id === result.rootCauseId
        ? `Fault injected into ${nameOf(id)}`
        : id === ENTRY_SERVICE_ID
          ? `${nameOf(id)} degraded · users impacted`
          : `${nameOf(id)} degraded`,
    tone: id === result.rootCauseId ? 'root-cause' : 'affected',
  }))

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
      {!top ? (
        <div className="p-5 text-sm text-ink-muted">Collecting signals… no service is degraded yet.</div>
      ) : (
        <>
          <TopCandidate candidate={top} matches={top.serviceId === result.rootCauseId} />

          <div className="p-5">
            <SectionLabel aside={<span className="text-[11px] text-ink-faint">from {ranking.affected.length} affected</span>}>
              Ranked candidates
            </SectionLabel>
            <ol className="flex flex-col divide-y divide-line/60">
              {ranking.candidates.map((c, i) => (
                <CandidateRow key={c.serviceId} candidate={c} rank={i + 1} state={frame.services[c.serviceId].status} />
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
                <span className="text-ink-muted">Scenario triggered: {scenario.name}</span>
              </li>
            </ol>
          </div>
        </>
      )}
    </Shell>
  )
}
