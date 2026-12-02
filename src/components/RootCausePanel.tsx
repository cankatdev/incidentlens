import { rootCause, timeline } from '../data/mockData'
import { serviceById } from '../data/serviceGraph'
import { statusStyles } from '../lib/status'
import { Panel } from './Panel'

function SectionLabel({ children }: { children: string }) {
  return (
    <h3 className="mb-3 text-[11px] font-medium tracking-wider text-ink-faint uppercase">
      {children}
    </h3>
  )
}

export function RootCausePanel() {
  const root = statusStyles['root-cause']

  return (
    <div className="relative xl:col-start-2 xl:row-span-2 xl:row-start-1">
    <Panel
      title="Root Cause Analysis"
      subtitle="Ranked from metrics, logs and topology"
      className="xl:absolute xl:inset-0"
      actions={
        <div className="text-right">
          <p className="text-lg font-semibold text-ink tabular-nums">{rootCause.confidence}%</p>
          <p className="text-[11px] text-ink-faint">confidence</p>
        </div>
      }
    >
      <div className="flex flex-col divide-y divide-line xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
        {/* Primary suspect */}
        <div className="p-5">
          <div className={`rounded-lg border ${root.border} ${root.bg} p-4`}>
            <div className="flex items-center justify-between gap-3">
              <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase ${root.text}`}>
                <span className={`size-2 rounded-full ${root.dot}`} aria-hidden />
                Root cause
              </span>
              <span className="text-xs text-ink-muted">{serviceById.get(rootCause.serviceId)?.name}</span>
            </div>
            <p className="mt-2 text-[15px] font-semibold text-ink">{rootCause.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{rootCause.summary}</p>
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/5" aria-hidden>
              <div className="h-full rounded-full bg-root" style={{ width: `${rootCause.confidence}%` }} />
            </div>
          </div>
        </div>

        {/* Evidence */}
        <div className="p-5">
          <SectionLabel>Evidence</SectionLabel>
          <dl className="grid grid-cols-2 gap-2">
            {rootCause.evidence.map((item) => (
              <div key={item.label} className="rounded-lg border border-line bg-panel-raised px-3 py-2.5">
                <dt className="text-[11px] text-ink-faint">{item.label}</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Propagation */}
        <div className="p-5">
          <SectionLabel>Impact propagation</SectionLabel>
          <ol className="flex flex-col">
            {rootCause.propagation.map((id, i) => {
              const s = statusStyles[serviceById.get(id)?.status ?? 'healthy']
              const last = i === rootCause.propagation.length - 1
              return (
                <li key={id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${s.dot}`} aria-hidden />
                    {!last && <span className="my-1 w-px flex-1 bg-line-strong" aria-hidden />}
                  </div>
                  <div className={`flex flex-1 items-center justify-between gap-2 ${last ? '' : 'pb-3'}`}>
                    <span className="text-[13px] font-medium text-ink">{serviceById.get(id)?.name ?? id}</span>
                    <span className={`text-[11px] ${s.text}`}>{s.label}</span>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>

        {/* Actions */}
        <div className="p-5">
          <SectionLabel>Recommended actions</SectionLabel>
          <ol className="flex flex-col gap-2.5">
            {rootCause.actions.map((action, i) => (
              <li key={action} className="flex gap-3 text-sm text-ink-muted">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md border border-line-strong text-[11px] font-medium text-ink tabular-nums">
                  {i + 1}
                </span>
                <span className="leading-5">{action}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* Timeline */}
        <div className="p-5">
          <SectionLabel>Timeline · UTC</SectionLabel>
          <ol className="flex flex-col gap-2.5">
            {timeline.map((event) => {
              const dot = event.tone === 'neutral' ? 'bg-ink-faint' : statusStyles[event.tone].dot
              return (
                <li key={event.time + event.text} className="flex items-baseline gap-3 text-sm">
                  <span className="w-10 shrink-0 font-mono text-xs text-ink-faint">{event.time}</span>
                  <span className={`size-1.5 shrink-0 translate-y-[-1px] rounded-full ${dot}`} aria-hidden />
                  <span className="text-ink-muted">{event.text}</span>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </Panel>
    </div>
  )
}
