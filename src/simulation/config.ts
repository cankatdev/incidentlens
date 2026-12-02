import type { SimulationFrame } from '../engine'

/** Ticks of healthy history shown before the incident can start (1 tick = 1 minute). */
export const PRE_TICKS = 10
/** Ticks simulated after the trigger. */
export const SIM_TICKS = 20
export const TOTAL_TICKS = PRE_TICKS + SIM_TICKS
/** The fault appears on the first tick after the trigger. */
export const FAULT_START_TICK = PRE_TICKS + 1
/** Real time per simulated minute during playback. */
export const TICK_MS = 600

export const NOISE = 0.03
export const SEED = 7

/** Wall clock of tick 0. */
const START_MINUTES = 13 * 60 + 57

export function clock(tick: number): string {
  const minutes = START_MINUTES + tick
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export const timestamps = Array.from({ length: TOTAL_TICKS + 1 }, (_, i) => clock(i))

export const incidentMeta = {
  id: 'INC-2047',
  severity: 'SEV-2',
  environment: 'prod · eu-west-1',
}

export const slo = {
  latencyMs: 300,
  availability: 99.9,
}

/** Requests per second offered at the gateway; successful throughput drops with errors. */
const OFFERED_RPS = 1250
/** The user-facing entry point whose metrics drive KPIs and charts. */
export const ENTRY_SERVICE_ID = 'gateway'

export interface ChartMetric {
  id: string
  title: string
  scope: string
  unit: string
  decimals: number
  higherIsWorse: boolean
  threshold?: { value: number; label: string }
  select: (frame: SimulationFrame) => number
}

const entry = (frame: SimulationFrame) => frame.services[ENTRY_SERVICE_ID]

export const chartMetrics: ChartMetric[] = [
  {
    id: 'latency',
    title: 'p95 latency',
    scope: 'Gateway',
    unit: ' ms',
    decimals: 0,
    higherIsWorse: true,
    threshold: { value: slo.latencyMs, label: `SLO ${slo.latencyMs} ms` },
    select: (f) => entry(f).latencyMs,
  },
  {
    id: 'errors',
    title: 'Error rate',
    scope: 'Gateway · 5xx',
    unit: '%',
    decimals: 1,
    higherIsWorse: true,
    threshold: { value: 1, label: 'Budget 1%' },
    select: (f) => entry(f).errorRate,
  },
  {
    id: 'throughput',
    title: 'Throughput',
    scope: 'Gateway · successful',
    unit: ' req/s',
    decimals: 0,
    higherIsWorse: false,
    select: (f) => Math.round(OFFERED_RPS * (1 - entry(f).errorRate / 100)),
  },
]
