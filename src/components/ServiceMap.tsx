import { edges, services } from '../data/mockData'
import type { ServiceNode, ServiceStatus } from '../data/mockData'
import { statusStyles } from '../lib/status'
import { Panel } from './Panel'
import { StatusLegend } from './StatusLegend'

const VIEW_W = 1040
const VIEW_H = 400
const NODE_W = 214
const NODE_H = 72

const byId = new Map(services.map((s) => [s.id, s]))

function formatLatency(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}

/** An edge takes the status of the most severe impacted endpoint, if both are impacted. */
function edgeStatus(a: ServiceNode, b: ServiceNode): ServiceStatus {
  if (a.status === 'healthy' || b.status === 'healthy') return 'healthy'
  if (a.status === 'root-cause' || b.status === 'root-cause') return 'root-cause'
  return 'affected'
}

function edgePath(a: ServiceNode, b: ServiceNode) {
  const x1 = a.x + NODE_W
  const y1 = a.y + NODE_H / 2
  const x2 = b.x - 6
  const y2 = b.y + NODE_H / 2
  const mid = (x1 + x2) / 2
  return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`
}

function ServiceNodeShape({ node }: { node: ServiceNode }) {
  const s = statusStyles[node.status]
  const isRoot = node.status === 'root-cause'
  const isHealthy = node.status === 'healthy'

  return (
    <g transform={`translate(${node.x},${node.y})`}>
      {isRoot && (
        <>
          <rect
            className="root-halo"
            x={-6}
            y={-6}
            width={NODE_W + 12}
            height={NODE_H + 12}
            rx={14}
            fill="none"
            stroke={s.color}
            strokeWidth={6}
            opacity={0.25}
          />
          <text x={0} y={-14} className="fill-root-ink text-[10px] font-semibold tracking-wider">
            ROOT CAUSE
          </text>
        </>
      )}
      <rect
        width={NODE_W}
        height={NODE_H}
        rx={10}
        className="fill-panel-raised"
        stroke={isHealthy ? '#2e3442' : s.color}
        strokeOpacity={isHealthy ? 1 : isRoot ? 0.9 : 0.6}
        strokeWidth={isRoot ? 1.75 : 1.25}
      />
      <circle cx={16} cy={22} r={4} fill={s.color} />
      <text x={28} y={26} className="fill-ink text-[13px] font-semibold">
        {node.name}
      </text>
      <text
        x={NODE_W - 12}
        y={26}
        textAnchor="end"
        className="fill-ink-faint text-[9px] font-medium tracking-wider uppercase"
      >
        {node.kind}
      </text>
      <line x1={12} x2={NODE_W - 12} y1={38} y2={38} stroke="#222733" />
      <text x={12} y={56} className="fill-ink-muted text-[11px] tabular-nums">
        p95 <tspan className="fill-ink">{formatLatency(node.p95Ms)}</tspan>
      </text>
      <text x={NODE_W - 12} y={56} textAnchor="end" className="fill-ink-muted text-[11px] tabular-nums">
        err <tspan className="fill-ink">{node.errorRate.toFixed(1)}%</tspan>
      </text>
      <title>{`${node.name} · ${s.label}`}</title>
    </g>
  )
}

export function ServiceMap() {
  return (
    <Panel
      title="Service map"
      subtitle="Request flow · left to right · last 30 min"
      actions={<StatusLegend />}
      className="flex-1"
    >
      <div
        className="relative flex flex-1 items-center overflow-x-auto rounded-b-xl p-4 sm:p-6 xl:min-h-[520px]"
        style={{
          backgroundImage: 'radial-gradient(circle, #1f2430 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-auto w-full min-w-[680px]"
          role="img"
          aria-label="Service dependency map. payments-db is the root cause; payment-service, order-service and api-gateway are affected; auth-service and inventory-service are healthy."
        >
          <defs>
            {(['healthy', 'affected', 'root-cause'] as const).map((status) => (
              <marker
                key={status}
                id={`arrow-${status}`}
                viewBox="0 0 10 10"
                refX={8}
                refY={5}
                markerWidth={7}
                markerHeight={7}
                orient="auto-start-reverse"
              >
                <path
                  d="M0,1 L9,5 L0,9 Z"
                  fill={status === 'healthy' ? '#3a4152' : statusStyles[status].color}
                />
              </marker>
            ))}
          </defs>

          {edges.map((edge) => {
            const a = byId.get(edge.from)
            const b = byId.get(edge.to)
            if (!a || !b) return null
            const status = edgeStatus(a, b)
            const d = edgePath(a, b)
            const color = status === 'healthy' ? '#3a4152' : statusStyles[status].color
            return (
              <g key={`${edge.from}-${edge.to}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={status === 'healthy' ? 1.5 : 2}
                  strokeOpacity={status === 'healthy' ? 1 : 0.35}
                  markerEnd={`url(#arrow-${status})`}
                />
                {status !== 'healthy' && (
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeDasharray="4 8"
                    strokeLinecap="round"
                    className="edge-flow"
                  />
                )}
              </g>
            )
          })}

          {services.map((node) => (
            <ServiceNodeShape key={node.id} node={node} />
          ))}
        </svg>
      </div>
    </Panel>
  )
}
