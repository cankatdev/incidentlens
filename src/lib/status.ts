import type { ServiceStatus } from '../data/serviceGraph'

interface StatusStyle {
  label: string
  /** Raw color for SVG strokes/fills. */
  color: string
  dot: string
  text: string
  border: string
  bg: string
}

export const statusStyles: Record<ServiceStatus, StatusStyle> = {
  healthy: {
    label: 'Healthy',
    color: '#7d8595',
    dot: 'bg-healthy',
    text: 'text-ink-muted',
    border: 'border-line-strong',
    bg: 'bg-white/5',
  },
  affected: {
    label: 'Affected',
    color: '#fbb315',
    dot: 'bg-affected',
    text: 'text-affected-ink',
    border: 'border-affected/40',
    bg: 'bg-affected/10',
  },
  'root-cause': {
    label: 'Root cause',
    color: '#dc3c3d',
    dot: 'bg-root',
    text: 'text-root-ink',
    border: 'border-root/50',
    bg: 'bg-root/10',
  },
}

export const statusOrder: ServiceStatus[] = ['healthy', 'affected', 'root-cause']

/** Edge/connector color for a status; healthy connections stay recessive. */
export const connectorColor = (status: ServiceStatus) =>
  status === 'healthy' ? '#3a4152' : statusStyles[status].color

export function formatLatency(ms: number) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}
