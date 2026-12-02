// Static mock data for the dashboard prototype.

export type ServiceStatus = 'healthy' | 'affected' | 'root-cause'

export interface ServiceNode {
  id: string
  name: string
  kind: 'Gateway' | 'Service' | 'Database'
  status: ServiceStatus
  /** Top-left position in the service map's coordinate space. */
  x: number
  y: number
  p95Ms: number
  errorRate: number
}

export interface ServiceEdge {
  from: string
  to: string
}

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

export type TimelineTone = 'neutral' | 'affected' | 'root-cause'

export const incident = {
  id: 'INC-2047',
  title: 'Elevated checkout latency',
  severity: 'SEV-2',
  environment: 'prod · eu-west-1',
  startedAt: '14:07 UTC',
  updatedAt: '14:22 UTC',
}

export const services: ServiceNode[] = [
  { id: 'api-gateway', name: 'api-gateway', kind: 'Gateway', status: 'affected', x: 16, y: 150, p95Ms: 842, errorRate: 7.6 },
  { id: 'auth-service', name: 'auth-service', kind: 'Service', status: 'healthy', x: 290, y: 40, p95Ms: 41, errorRate: 0.1 },
  { id: 'order-service', name: 'order-service', kind: 'Service', status: 'affected', x: 290, y: 260, p95Ms: 811, errorRate: 7.9 },
  { id: 'inventory-service', name: 'inventory-service', kind: 'Service', status: 'healthy', x: 560, y: 150, p95Ms: 63, errorRate: 0.2 },
  { id: 'payment-service', name: 'payment-service', kind: 'Service', status: 'affected', x: 560, y: 300, p95Ms: 4310, errorRate: 18.4 },
  { id: 'payments-db', name: 'payments-db', kind: 'Database', status: 'root-cause', x: 826, y: 300, p95Ms: 4180, errorRate: 21.2 },
]

export const edges: ServiceEdge[] = [
  { from: 'api-gateway', to: 'auth-service' },
  { from: 'api-gateway', to: 'order-service' },
  { from: 'order-service', to: 'inventory-service' },
  { from: 'order-service', to: 'payment-service' },
  { from: 'payment-service', to: 'payments-db' },
]

export const kpis = {
  services: 6,
  latencyMs: 842,
  latencyBaselineMs: 185,
  latencySloMs: 300,
  availability: 92.4,
  availabilitySlo: 99.9,
}

export const rootCause = {
  serviceId: 'payments-db',
  title: 'Connection pool exhausted',
  confidence: 87,
  summary:
    'payments-db reached its connection limit at 14:07. Queries from payment-service queue and time out, and the delay propagates upstream to checkout requests.',
  evidence: [
    { label: 'Active connections', value: '200 / 200' },
    { label: 'Query wait p95', value: '4.2 s' },
    { label: 'payment-service timeouts', value: '+41×' },
    { label: 'Slow query log', value: '1,284 entries' },
  ],
  propagation: ['payments-db', 'payment-service', 'order-service', 'api-gateway'],
  actions: [
    'Raise max pool size on payment-service from 50 to 80',
    'Kill long-running reconciliation queries on payments-db',
    'Enable circuit breaker between order-service and payment-service',
  ],
}

export const timeline: { time: string; text: string; tone: TimelineTone }[] = [
  { time: '14:22', text: 'Root cause hypothesis ranked (87%)', tone: 'neutral' },
  { time: '14:12', text: 'api-gateway p95 above 300 ms SLO', tone: 'affected' },
  { time: '14:09', text: 'Incident detected · alert fired', tone: 'affected' },
  { time: '14:07', text: 'payments-db connections at limit', tone: 'root-cause' },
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
    scope: 'api-gateway',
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
    scope: 'api-gateway · 5xx',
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
    scope: 'api-gateway · successful',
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
