import { Handle, Position } from '@xyflow/react'
import type { Node, NodeProps } from '@xyflow/react'
import type { Service } from '../../data/serviceGraph'
import type { ServiceState } from '../../engine'
import { formatLatency, statusStyles } from '../../lib/status'
import { ServiceIcon } from './ServiceIcon'

export type ServiceNodeData = { service: Service; state: ServiceState; dimmed: boolean }
export type ServiceFlowNode = Node<ServiceNodeData, 'service'>

const handleClass = '!size-1.5 !min-h-0 !min-w-0 !border-0 !bg-line-strong'

export function ServiceNodeCard({ data, selected }: NodeProps<ServiceFlowNode>) {
  const { service, state, dimmed } = data
  const s = statusStyles[state.status]
  const isRoot = state.status === 'root-cause'

  return (
    <div
      className={[
        'relative w-[208px] rounded-xl border bg-panel-raised px-3.5 py-3 transition-[opacity,box-shadow,border-color] duration-500',
        s.border,
        isRoot ? 'shadow-[0_0_0_4px_rgba(220,60,61,0.14),0_8px_24px_-8px_rgba(220,60,61,0.45)]' : 'shadow-lg shadow-black/30',
        selected ? 'ring-2 ring-series/70 ring-offset-2 ring-offset-canvas' : '',
        dimmed ? 'opacity-35' : 'opacity-100',
      ].join(' ')}
    >
      {/* Re-mounts on each status change so the flash replays. */}
      {state.status !== 'healthy' && (
        <span
          key={state.status}
          className={`status-flash pointer-events-none absolute -inset-px rounded-xl border-2 ${isRoot ? 'border-root' : 'border-affected'}`}
          aria-hidden
        />
      )}

      {isRoot && (
        <span className="fade-in absolute -top-2.5 left-3 rounded-full border border-root/50 bg-canvas px-2 py-px text-[9px] font-semibold tracking-wider text-root-ink uppercase">
          Root cause
        </span>
      )}

      <Handle type="target" position={Position.Left} className={handleClass} isConnectable={false} />

      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas/60 text-ink-muted">
          <ServiceIcon kind={service.kind} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] leading-tight font-semibold text-ink">{service.name}</p>
          <p className={`mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight ${s.text}`}>
            <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
            {s.label}
          </p>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-2.5">
        <div>
          <dt className="text-[10px] tracking-wide text-ink-faint uppercase">p95</dt>
          <dd className="text-xs font-medium text-ink tabular-nums">{formatLatency(state.latencyMs)}</dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-ink-faint uppercase">Errors</dt>
          <dd className="text-xs font-medium text-ink tabular-nums">{state.errorRate.toFixed(1)}%</dd>
        </div>
      </dl>

      <Handle type="source" position={Position.Right} className={handleClass} isConnectable={false} />
    </div>
  )
}
