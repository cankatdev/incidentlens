import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Panel } from '../components/Panel'
import { serviceGraph } from '../data/serviceGraph'
import { hrefFor } from '../lib/router'
import { generatePostmortem } from '../postmortem/generate'
import type { ActionItem, Postmortem, TimelineKind } from '../postmortem/generate'
import { postmortemToMarkdown } from '../postmortem/markdown'
import { useSimulation } from '../simulation/SimulationContext'
import type { CompletedRun } from '../simulation/SimulationContext'
import { ENTRY_SERVICE_ID, OFFERED_RPS, SIM_TICKS, clock, incidentMeta, slo } from '../simulation/config'

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function buildReport(run: CompletedRun): Postmortem {
  return generatePostmortem({
    incident: incidentMeta,
    date: dateFormat.format(run.completedAt),
    scenario: run.scenario,
    result: run.result,
    services: serviceGraph.services,
    dependencies: serviceGraph.dependencies,
    entryServiceId: ENTRY_SERVICE_ID,
    slo,
    offeredRps: OFFERED_RPS,
    clock,
  })
}

const timelineDot: Record<TimelineKind, string> = {
  trigger: 'bg-ink-faint',
  fault: 'bg-root',
  degraded: 'bg-affected',
  'user-impact': 'bg-affected',
  'slo-breach': 'bg-affected',
  detection: 'bg-series',
  identified: 'bg-series',
  peak: 'bg-root',
  'window-end': 'bg-ink-faint',
}

const priorityStyle: Record<ActionItem['priority'], string> = {
  P1: 'border-root/50 bg-root/10 text-root-ink',
  P2: 'border-affected/40 bg-affected/10 text-affected-ink',
  P3: 'border-line-strong bg-white/5 text-ink-muted',
}

const typeLabel: Record<ActionItem['type'], string> = { mitigate: 'Mitigate', detect: 'Detect', prevent: 'Prevent' }

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-panel-raised px-3.5 py-3">
      <dt className="text-[11px] text-ink-faint">{label}</dt>
      <dd className="mt-1 text-base font-semibold text-ink tabular-nums">{value}</dd>
      {hint && <dd className="text-[11px] text-ink-faint">{hint}</dd>}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <div className="p-5">{children}</div>
    </Panel>
  )
}

function ExportButtons({ report, fileName }: { report: Postmortem; fileName: string }) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle')
  const markdown = useMemo(() => postmortemToMarkdown(report), [report])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown)
      setCopied('copied')
    } catch {
      setCopied('failed')
    }
    window.setTimeout(() => setCopied('idle'), 2000)
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
  }

  const button =
    'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-series'
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={copy} className={button} aria-live="polite">
        {copied === 'copied' ? 'Copied' : copied === 'failed' ? 'Copy failed' : 'Copy as Markdown'}
      </button>
      <button type="button" onClick={download} className={button}>
        Download .md
      </button>
    </div>
  )
}

function EmptyState({ title, body, action }: { title: string; body: ReactNode; action: ReactNode }) {
  return (
    <div className="mx-auto mt-10 flex max-w-md flex-col items-center rounded-xl border border-line bg-panel px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full border border-line-strong bg-white/5 text-ink-muted">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 3h7l4 4v14H7z" />
          <path d="M14 3v4h4M10 12h5M10 16h5" />
        </svg>
      </span>
      <h1 className="mt-4 text-sm font-semibold text-ink">{title}</h1>
      <div className="mt-1 text-sm text-ink-muted">{body}</div>
      <div className="mt-5">{action}</div>
    </div>
  )
}

const linkButton =
  'inline-flex h-8 items-center rounded-lg bg-root px-3 text-xs font-semibold text-white transition-colors hover:bg-[#e54b4c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-root'

export function PostmortemPage() {
  const { completedRun, phase, tick, result } = useSimulation()
  const report = useMemo(() => (completedRun ? buildReport(completedRun) : null), [completedRun])

  if (!report || !completedRun) {
    if (phase === 'running') {
      const elapsed = Math.max(0, tick - result.faultStartTick + 1)
      return (
        <EmptyState
          title="Incident in progress"
          body={`The postmortem is generated when the simulation completes (T+${elapsed} of ${SIM_TICKS} min).`}
          action={
            <a href={hrefFor('overview')} className={linkButton}>
              Watch on overview
            </a>
          }
        />
      )
    }
    return (
      <EmptyState
        title="No postmortem yet"
        body={
          <>
            <p>A report is generated from the timeline of the last completed run.</p>
            <ol className="mt-4 flex flex-col gap-2 text-left text-xs">
              {['Pick a scenario', 'Run it on the overview until it completes (about 12 seconds)', 'Come back here for the report'].map((step, i) => (
                <li key={step} className="flex items-center gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-line-strong text-[11px] font-medium text-ink tabular-nums">
                    {i + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </>
        }
        action={
          <a href={hrefFor('scenarios')} className={linkButton}>
            Choose a scenario
          </a>
        }
      />
    )
  }

  const i = report.impact
  const rc = report.rootCause
  const fileName = `postmortem-${report.incidentId}-${completedRun.scenario.id}.md`

  return (
    <article className="mx-auto flex w-full max-w-5xl flex-col gap-4 lg:gap-5" aria-labelledby="pm-title">
      {phase === 'running' && (
        <p className="rounded-lg border border-series/40 bg-series/10 px-4 py-2.5 text-sm text-[#84b9f3]">
          A new run is in progress. This report covers the previous run and will be replaced when the new one completes.
        </p>
      )}

      <header className="rounded-xl border border-line bg-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-wider text-ink-faint uppercase">Postmortem · {report.status}</p>
            <h1 id="pm-title" className="mt-1 text-xl font-semibold tracking-tight text-ink">
              {report.title}
            </h1>
          </div>
          <ExportButtons report={report} fileName={fileName} />
        </div>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs">
          {[
            ['Incident', report.incidentId],
            ['Severity', report.severity],
            ['Date', report.date],
            ['Environment', report.environment],
          ].map(([label, value]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-ink-faint">{label}</dt>
              <dd className="font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-sm leading-relaxed text-ink-muted">{report.summary}</p>
      </header>

      <Section title="Impact">
        <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat
            label="User impact"
            value={`${i.userImpactMinutes} min`}
            hint={i.userImpactStart ? `from ${i.userImpactStart} UTC${i.ongoingAtWindowEnd ? ', ongoing' : ''}` : 'none'}
          />
          <Stat label={`Peak ${i.entryServiceName} p95`} value={`${i.peakLatencyMs.toLocaleString('en-US')} ms`} hint={`baseline ${i.baselineLatencyMs} ms`} />
          <Stat label="Lowest availability" value={`${i.minAvailability.toFixed(2)}%`} hint={`target ${slo.availability}%`} />
          <Stat label="Failed requests" value={`~${i.failedRequests.toLocaleString('en-US')}`} hint={`peak error rate ${i.peakErrorRate.toFixed(1)}%`} />
          <Stat label="Over latency SLO" value={`${i.sloBreachMinutes.latency} min`} />
          <Stat label="Below availability target" value={`${i.sloBreachMinutes.availability} min`} />
          <Stat label="Services affected" value={`${i.affectedServices.length} of ${i.totalServices}`} hint={i.affectedServices.join(', ')} />
          <Stat
            label="Impact / detect / identify"
            value={[i.timeToUserImpactMin, i.timeToDetectMin, i.timeToIdentifyMin].map((v) => (v === null ? '—' : v)).join(' / ')}
            hint="minutes after fault"
          />
        </dl>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <Section title="Timeline · UTC">
          <ol className="flex flex-col">
            {report.timeline.map((e, idx) => (
              <li key={`${e.kind}-${e.tick}-${idx}`} className="flex gap-3">
                <span className="w-11 shrink-0 pt-px font-mono text-xs text-ink-faint">{e.time}</span>
                <div className="flex flex-col items-center">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${timelineDot[e.kind]}`} aria-hidden />
                  {idx < report.timeline.length - 1 && <span className="my-1 w-px flex-1 bg-line-strong" aria-hidden />}
                </div>
                <p className={`text-sm text-ink-muted ${idx < report.timeline.length - 1 ? 'pb-3' : ''}`}>{e.text}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Root cause">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[15px] font-semibold text-ink">
              {rc.serviceName}
              <span className="ml-2 text-sm font-normal text-ink-muted">{rc.scenarioName}</span>
            </p>
            <p className="text-xs text-ink-muted tabular-nums">
              {rc.confidence}% confidence{rc.matchesInjectedFault ? ' · matches injected fault' : ''}
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{rc.whatHappened}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{rc.analysis}</p>

          <h3 className="mt-5 mb-2 text-[11px] font-medium tracking-wider text-ink-faint uppercase">Propagation path</h3>
          <ol className="flex flex-wrap items-center gap-1.5 text-xs">
            {rc.propagationPath.map((name, idx) => (
              <li key={name} className="flex items-center gap-1.5">
                <span
                  className={`rounded-md border px-2 py-0.5 ${idx === 0 ? 'border-root/50 bg-root/10 text-root-ink' : 'border-affected/40 bg-affected/10 text-affected-ink'}`}
                >
                  {name}
                </span>
                {idx < rc.propagationPath.length - 1 && <span className="text-ink-faint" aria-label="then">→</span>}
              </li>
            ))}
          </ol>

          <h3 className="mt-5 mb-2 text-[11px] font-medium tracking-wider text-ink-faint uppercase">Contributing factors</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-4 text-sm text-ink-muted marker:text-ink-faint">
            {rc.contributingFactors.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Section>
      </div>

      <Section title="Action items">
        <div className="-mx-5 -my-5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-[11px] tracking-wider text-ink-faint uppercase">
                <th scope="col" className="px-5 py-3 font-medium">ID</th>
                <th scope="col" className="py-3 pr-4 font-medium">Priority</th>
                <th scope="col" className="py-3 pr-4 font-medium">Type</th>
                <th scope="col" className="py-3 pr-4 font-medium">Action</th>
                <th scope="col" className="py-3 pr-5 font-medium">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {report.actionItems.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="px-5 py-3 font-mono text-xs whitespace-nowrap text-ink-faint">{a.id}</td>
                  <td className="py-3 pr-4">
                    <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${priorityStyle[a.priority]}`}>{a.priority}</span>
                  </td>
                  <td className="py-3 pr-4 text-xs text-ink-muted">{typeLabel[a.type]}</td>
                  <td className="py-3 pr-4 text-ink">{a.title}</td>
                  <td className="py-3 pr-5 text-xs whitespace-nowrap text-ink-muted">{a.owner}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <p className="text-center text-xs text-ink-faint">
        Generated from the simulation timeline with report templates. Review and edit before sharing.
      </p>
    </article>
  )
}
