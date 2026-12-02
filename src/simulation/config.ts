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

/** Requests per second offered at the entry point (used for impact estimates). */
export const OFFERED_RPS = 1250

/** The user-facing entry point whose metrics drive KPIs and charts. */
export const ENTRY_SERVICE_ID = 'gateway'

export interface ChartMetric {
  id: string
  title: string
  scope: string
  unit: string
  decimals: number
  higherIsWorse: boolean
  /** Compare to baseline as a ratio, or in percentage points (for percentages near 100). */
  deltaMode: 'relative' | 'points'
  threshold?: { value: number; label: string }
  select: (frame: SimulationFrame) => number
  /** y-axis range for the given values. */
  domain: (values: number[]) => [number, number]
}

const entry = (frame: SimulationFrame) => frame.services[ENTRY_SERVICE_ID]

/** Rounds `max` up to a "nice" axis bound (1, 2, 2.5 or 5 × 10^n per quarter). */
export function niceCeil(max: number, steps = 4): number {
  const rough = Math.max(max, 1e-9) / steps
  const mag = 10 ** Math.floor(Math.log10(rough))
  const norm = rough / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  return Math.ceil(max / step) * step
}

export const chartMetrics: ChartMetric[] = [
  {
    id: 'latency',
    title: 'p95 latency',
    scope: 'Gateway',
    unit: ' ms',
    decimals: 0,
    higherIsWorse: true,
    deltaMode: 'relative',
    threshold: { value: slo.latencyMs, label: `SLO ${slo.latencyMs} ms` },
    select: (f) => entry(f).latencyMs,
    domain: (values) => [0, niceCeil(Math.max(...values, slo.latencyMs) * 1.1)],
  },
  {
    id: 'errors',
    title: 'Error rate',
    scope: 'Gateway · 5xx',
    unit: '%',
    decimals: 2,
    higherIsWorse: true,
    deltaMode: 'relative',
    threshold: { value: 1, label: 'Budget 1%' },
    select: (f) => entry(f).errorRate,
    domain: (values) => [0, niceCeil(Math.max(...values, 1) * 1.1)],
  },
  {
    id: 'availability',
    title: 'Availability',
    scope: 'Gateway · successful',
    unit: '%',
    decimals: 2,
    higherIsWorse: false,
    deltaMode: 'points',
    threshold: { value: slo.availability, label: `Target ${slo.availability}%` },
    select: (f) => Math.round((100 - entry(f).errorRate) * 100) / 100,
    // Zoom in on the top of the scale so small drops stay visible.
    domain: (values) => [Math.max(0, 100 - niceCeil((100 - Math.min(...values, 99.5)) * 1.1)), 100],
  },
]
