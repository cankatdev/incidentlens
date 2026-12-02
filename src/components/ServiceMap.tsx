import { useMemo, useState } from 'react'
import { Background, BackgroundVariant, Controls, MarkerType, Panel as FlowPanel, ReactFlow, useNodesState } from '@xyflow/react'
import type { Edge, NodeTypes } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { computeLayers, serviceById, serviceGraph } from '../data/serviceGraph'
import type { Dependency, ServiceGraph } from '../data/serviceGraph'
import type { ServiceState, ServiceStatus } from '../engine'
import { connectorColor, formatLatency, statusStyles } from '../lib/status'
import { useSimulation } from '../simulation/SimulationContext'
import { Panel } from './Panel'
import { StatusLegend } from './StatusLegend'
import { ServiceNodeCard } from './serviceMap/ServiceNodeCard'
import { SimulationControls } from './serviceMap/SimulationControls'
import type { ServiceFlowNode } from './serviceMap/ServiceNodeCard'

const COLUMN_GAP = 264
const ROW_GAP = 170

const nodeTypes: NodeTypes = { service: ServiceNodeCard }

/** Columns come from dependency depth; rows from each service's lane, else centred in its column. */
function buildNodes(graph: ServiceGraph): ServiceFlowNode[] {
  const layers = computeLayers(graph)
  const columns = new Map<number, string[]>()
  for (const s of graph.services) {
    const col = layers.get(s.id) ?? 0
    columns.set(col, [...(columns.get(col) ?? []), s.id])
  }
  return graph.services.map((service) => {
    const col = layers.get(service.id) ?? 0
    const ids = columns.get(col) ?? []
    const row = ids.indexOf(service.id)
    return {
      id: service.id,
      type: 'service',
      position: { x: col * COLUMN_GAP, y: (service.lane ?? row - (ids.length - 1) / 2) * ROW_GAP },
      data: { service, state: { latencyMs: service.latencyMs, errorRate: service.errorRate, status: 'healthy' }, dimmed: false },
    }
  })
}

/** An edge is impacted only when both ends are; it takes the more severe status. */
function dependencyStatus(dep: Dependency, states: Record<string, ServiceState>): ServiceStatus {
  const a = states[dep.source]?.status ?? 'healthy'
  const b = states[dep.target]?.status ?? 'healthy'
  if (a === 'healthy' || b === 'healthy') return 'healthy'
  return a === 'root-cause' || b === 'root-cause' ? 'root-cause' : 'affected'
}

function describeLinks(deps: Dependency[], end: 'source' | 'target') {
  return deps.length ? deps.map((d) => `${serviceById.get(d[end])?.name} (${d.type})`).join(', ') : '—'
}

function ServiceDetails({ id, state, onClose }: { id: string; state: ServiceState; onClose: () => void }) {
  const service = serviceById.get(id)
  if (!service) return null
  const s = statusStyles[state.status]
  const upstream = serviceGraph.dependencies.filter((d) => d.target === id)
  const downstream = serviceGraph.dependencies.filter((d) => d.source === id)

  return (
    <div className="w-64 rounded-xl border border-line-strong bg-panel/95 p-4 text-xs shadow-xl shadow-black/40 backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">{service.name}</p>
          <p className="mt-0.5 text-ink-faint">{service.description}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-m-1 rounded-md p-1 text-ink-faint hover:bg-white/5 hover:text-ink"
          aria-label="Close details"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <p className={`mt-3 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium ${s.border} ${s.bg} ${s.text}`}>
        <span className={`size-1.5 rounded-full ${s.dot}`} aria-hidden />
        {s.label}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-line bg-panel-raised px-2.5 py-2">
          <dt className="text-ink-faint">p95 latency</dt>
          <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{formatLatency(state.latencyMs)}</dd>
        </div>
        <div className="rounded-lg border border-line bg-panel-raised px-2.5 py-2">
          <dt className="text-ink-faint">Error rate</dt>
          <dd className="mt-0.5 text-sm font-medium text-ink tabular-nums">{state.errorRate.toFixed(1)}%</dd>
        </div>
      </dl>
      <dl className="mt-3 space-y-1.5 text-ink-muted">
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-ink-faint">Called by</dt>
          <dd className="text-right">{describeLinks(upstream, 'source')}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-ink-faint">Depends on</dt>
          <dd className="text-right">{describeLinks(downstream, 'target')}</dd>
        </div>
      </dl>
    </div>
  )
}

export function ServiceMap() {
  const { frame } = useSimulation()
  const initialNodes = useMemo(() => buildNodes(serviceGraph), [])
  const [nodes, , onNodesChange] = useNodesState(initialNodes)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)

  // Hovering (or else the selection) focuses a service and its direct dependencies.
  const focusId = hoveredId ?? selectedId
  const focusSet = useMemo(() => {
    if (!focusId) return null
    const set = new Set([focusId])
    for (const d of serviceGraph.dependencies) {
      if (d.source === focusId) set.add(d.target)
      if (d.target === focusId) set.add(d.source)
    }
    return set
  }, [focusId])

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: { ...n.data, state: frame.services[n.id] ?? n.data.state, dimmed: focusSet !== null && !focusSet.has(n.id) },
      })),
    [nodes, focusSet, frame],
  )

  const edges = useMemo<Edge[]>(
    () =>
      serviceGraph.dependencies.map((dep) => {
        const status = dependencyStatus(dep, frame.services)
        const color = connectorColor(status)
        const impacted = status !== 'healthy'
        const dimmed = focusId !== null && dep.source !== focusId && dep.target !== focusId
        return {
          id: dep.id,
          source: dep.source,
          target: dep.target,
          animated: impacted,
          selectable: false,
          label: dep.type,
          labelStyle: { fill: '#9aa1ae', fontSize: 10, fontWeight: 500 },
          labelBgStyle: { fill: '#11141a', stroke: '#222733' },
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 4,
          style: {
            stroke: color,
            strokeWidth: impacted ? 2 : 1.5,
            opacity: dimmed ? 0.2 : 1,
            transition: 'opacity 200ms, stroke 500ms',
          },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        }
      }),
    [focusId, frame],
  )

  return (
    <Panel
      title="Service map"
      subtitle="Drag to rearrange · scroll to zoom · click a service for details"
      actions={<SimulationControls />}
      className="flex-1"
    >
      <div className="relative h-[440px] flex-auto overflow-hidden rounded-b-xl sm:h-[480px] xl:h-auto xl:min-h-[500px]">
        <div className="absolute inset-0">
          <ReactFlow
            nodes={displayNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            onNodeMouseEnter={(_, node) => setHoveredId(node.id)}
            onNodeMouseLeave={() => setHoveredId(null)}
            onPaneClick={() => setSelectedId(null)}
            nodesConnectable={false}
            edgesFocusable={false}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.25}
            maxZoom={1.75}
            forceColorMode="dark"
            className="incidentlens-flow"
            aria-label="Interactive service dependency map"
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
            <Controls showInteractive={false} position="bottom-right" />
            <FlowPanel position="bottom-left" className="rounded-lg border border-line bg-panel/90 px-3 py-2 backdrop-blur">
              <StatusLegend />
            </FlowPanel>
            {selectedId && (
              <FlowPanel position="top-left">
                <ServiceDetails id={selectedId} state={frame.services[selectedId]} onClose={() => setSelectedId(null)} />
              </FlowPanel>
            )}
          </ReactFlow>
        </div>
      </div>
    </Panel>
  )
}
