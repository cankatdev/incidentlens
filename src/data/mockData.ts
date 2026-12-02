import type { ServiceStatus } from './serviceGraph'

// Static mock data for the dashboard prototype.

export interface MetricSeries {
  id: string
  title: string
  scope: string
  unit: string
  decimals: number
  /** Whether a higher value is worse (drives the delta wording). */
  higherIsWorse: boolean
  values: number[]
  threshold?: { value: number; label: string }
}

export type TimelineTone = 'neutral' | Exclude<ServiceStatus, 'healthy'>

export const incident = {
  id: 'INC-2047',
  title: 'Elevated checkout latency',
  severity: 'SEV-2',
  environment: 'prod · eu-west-1',
  startedAt: '14:07 UTC',
  updatedAt: '14:22 UTC',
}

export const kpis = {
  latencyMs: 842,
  latencyBaselineMs: 185,
  latencySloMs: 300,
  availability: 92.4,
  availabilitySlo: 99.9,
}

export const rootCause = {
  serviceId: 'database',
  title: 'Connection pool exhausted',
  confidence: 87,
  summary:
    'Database reached its connection limit at 14:07. Queries from API and writes from Queue wait for connections and time out, and the delay propagates upstream to Gateway.',
  evidence: [
    { label: 'Active connections', value: '200 / 200' },
    { label: 'Query wait p95', value: '4.2 s' },
    { label: 'API query timeouts', value: '+41×' },
    { label: 'Queue backlog', value: '18.6k msgs' },
  ],
  propagation: ['database', 'queue', 'api', 'gateway'],
  actions: [
    'Raise the API connection pool size from 50 to 80',
    'Kill long-running reconciliation queries on Database',
    'Pause Queue consumers that write to Database until the pool recovers',
  ],
}

export const timeline: { time: string; text: string; tone: TimelineTone }[] = [
  { time: '14:22', text: 'Root cause hypothesis ranked (87%)', tone: 'neutral' },
  { time: '14:12', text: 'Gateway p95 above 300 ms SLO', tone: 'affected' },
  { time: '14:09', text: 'Incident detected · alert fired', tone: 'affected' },
  { time: '14:07', text: 'Database connections at limit', tone: 'root-cause' },
  { time: '13:58', text: 'Nightly reconciliation job started', tone: 'neutral' },
]

/** One sample per minute, 13:53 → 14:22 UTC. */
export const timestamps: string[] = Array.from({ length: 30 }, (_, i) => {
  const minutes = 13 * 60 + 53 + i
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
})

/** Index into `timestamps` where the incident starts (14:07). */
export const incidentStartIndex = 14

export const metrics: MetricSeries[] = [
  {
    id: 'latency',
    title: 'p95 latency',
    scope: 'Gateway',
    unit: ' ms',
    decimals: 0,
    higherIsWorse: true,
    threshold: { value: 300, label: 'SLO 300 ms' },
    values: [
      182, 176, 189, 185, 179, 192, 184, 188, 181, 186, 190, 183, 187, 185, 248,
      371, 512, 634, 705, 758, 789, 806, 821, 817, 833, 829, 838, 836, 840, 842,
    ],
  },
  {
    id: 'errors',
    title: 'Error rate',
    scope: 'Gateway · 5xx',
    unit: '%',
    decimals: 1,
    higherIsWorse: true,
    threshold: { value: 1, label: 'Budget 1%' },
    values: [
      0.21, 0.18, 0.24, 0.2, 0.22, 0.19, 0.23, 0.2, 0.21, 0.25, 0.22, 0.2, 0.19,
      0.23, 0.9, 1.8, 3.1, 4.4, 5.2, 5.9, 6.4, 6.8, 7.1, 7.0, 7.3, 7.4, 7.2, 7.5,
      7.6, 7.6,
    ],
  },
  {
    id: 'throughput',
    title: 'Throughput',
    scope: 'Gateway · successful',
    unit: ' req/s',
    decimals: 0,
    higherIsWorse: false,
    values: [
      1238, 1251, 1244, 1262, 1249, 1257, 1240, 1266, 1253, 1248, 1259, 1245,
      1261, 1250, 1192, 1108, 1021, 958, 921, 902, 894, 887, 881, 884, 879, 876,
      882, 878, 880, 877,
    ],
  },
]
