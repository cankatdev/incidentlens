import type {
  DependencyLink,
  Scenario,
  ServiceBaseline,
  ServiceState,
  ServiceStatus,
  SimulationFrame,
  SimulationOptions,
  SimulationResult,
  Topology,
} from './types'

/**
 * How much of a dependency's excess latency (ms over its baseline) and excess
 * error rate (points over its baseline) reaches the caller.
 */
export const PROPAGATION_WEIGHTS = {
  calls: { latency: 1, error: 0.9 },
  writes: { latency: 0.6, error: 0.5 },
  /** Non-critical dependencies have a fallback: latency leaks, errors mostly don't. */
  nonCritical: { latency: 0.4, error: 0.05 },
} as const

/** A service is "affected" when either threshold is crossed relative to its baseline. */
export const IMPACT_THRESHOLDS = {
  /** Latency must grow by at least this factor of baseline… */
  latencyFactor: 1.5,
  /** …and by at least this many milliseconds. */
  minLatencyIncreaseMs: 100,
  /** Error rate increase in percentage points. */
  errorRateIncrease: 1,
} as const

interface Metrics {
  latencyMs: number
  errorRate: number
}

/** Small, fast, seedable PRNG (mulberry32). Returns floats in [0, 1). */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function weightsFor(dep: DependencyLink) {
  return dep.critical === false ? PROPAGATION_WEIGHTS.nonCritical : PROPAGATION_WEIGHTS[dep.type]
}

/** Fault strength in [0, 1] at a tick: linear ramp starting at `start`. */
export function faultProgress(tick: number, start: number, rampTicks: number): number {
  if (tick < start) return 0
  return Math.min(1, (tick - start + 1) / rampTicks)
}

export function isImpacted(current: Metrics, baseline: Metrics): boolean {
  const latencyIncrease = current.latencyMs - baseline.latencyMs
  const latencyImpacted =
    latencyIncrease >= IMPACT_THRESHOLDS.minLatencyIncreaseMs &&
    current.latencyMs >= baseline.latencyMs * IMPACT_THRESHOLDS.latencyFactor
  const errorImpacted = current.errorRate - baseline.errorRate >= IMPACT_THRESHOLDS.errorRateIncrease
  return latencyImpacted || errorImpacted
}

function validate(topology: Topology, scenario: Scenario, options: SimulationOptions, start: number) {
  const ids = new Set<string>()
  for (const s of topology.services) {
    if (ids.has(s.id)) throw new Error(`Duplicate service id "${s.id}"`)
    if (!(s.latencyMs >= 0) || !(s.errorRate >= 0) || s.errorRate > 100) {
      throw new Error(`Service "${s.id}" has invalid baseline metrics`)
    }
    ids.add(s.id)
  }
  for (const d of topology.dependencies) {
    if (!ids.has(d.source) || !ids.has(d.target)) {
      throw new Error(`Dependency ${d.source} -> ${d.target} references an unknown service`)
    }
  }
  if (!ids.has(scenario.targetServiceId)) {
    throw new Error(`Scenario "${scenario.id}" targets unknown service "${scenario.targetServiceId}"`)
  }
  if (!Number.isInteger(options.ticks) || options.ticks < 1) throw new Error('ticks must be an integer >= 1')
  if (!Number.isInteger(start) || start < 0 || start > options.ticks) {
    throw new Error('faultStartTick must be an integer within [0, ticks]')
  }
  if (!Number.isInteger(scenario.fault.rampTicks) || scenario.fault.rampTicks < 1) {
    throw new Error('fault.rampTicks must be an integer >= 1')
  }
}

const round = (value: number, decimals: number) => {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/**
 * Simulates a fault in one service and its upstream propagation.
 *
 * Each tick, a service's metrics are its baseline plus its own fault (if it is
 * the scenario target) plus the weighted excess of its dependencies *as of the
 * previous tick*, so degradation travels one hop upstream per tick. The output
 * is a pure function of the inputs: the same input always yields the same result.
 */
export function simulate(topology: Topology, scenario: Scenario, options: SimulationOptions): SimulationResult {
  const start = options.faultStartTick ?? 1
  validate(topology, scenario, options, start)

  const noise = options.noise ?? 0
  const rng = createRng(options.seed ?? 1)
  const baselines = new Map<string, ServiceBaseline>(topology.services.map((s) => [s.id, s]))
  const outgoing = new Map<string, DependencyLink[]>()
  for (const d of topology.dependencies) outgoing.set(d.source, [...(outgoing.get(d.source) ?? []), d])

  const frames: SimulationFrame[] = []
  const firstImpactTick: Record<string, number | null> = {}
  for (const s of topology.services) firstImpactTick[s.id] = null

  let previous = new Map<string, Metrics>(topology.services.map((s) => [s.id, { latencyMs: s.latencyMs, errorRate: s.errorRate }]))

  for (let tick = 0; tick <= options.ticks; tick++) {
    const current = new Map<string, Metrics>()
    const states: Record<string, ServiceState> = {}

    for (const service of topology.services) {
      let latencyExcess = 0
      // Probability a request survives each source of failure, combined multiplicatively.
      let survival = 1
      let progress = 0

      if (service.id === scenario.targetServiceId) {
        progress = faultProgress(tick, start, scenario.fault.rampTicks)
        latencyExcess += progress * scenario.fault.latencyMs
        survival *= 1 - (progress * scenario.fault.errorRate) / 100
      }

      for (const dep of outgoing.get(service.id) ?? []) {
        const w = weightsFor(dep)
        const depNow = previous.get(dep.target)!
        const depBase = baselines.get(dep.target)!
        latencyExcess += w.latency * Math.max(0, depNow.latencyMs - depBase.latencyMs)
        survival *= 1 - (w.error * Math.max(0, depNow.errorRate - depBase.errorRate)) / 100
      }

      const metrics: Metrics = {
        latencyMs: service.latencyMs + latencyExcess,
        errorRate: Math.min(100, 100 - (100 - service.errorRate) * Math.max(0, survival)),
      }
      current.set(service.id, metrics)

      // Status is decided on noise-free values so it never flaps.
      const status: ServiceStatus =
        progress > 0 ? 'root-cause' : isImpacted(metrics, service) ? 'affected' : 'healthy'
      if (status !== 'healthy' && firstImpactTick[service.id] === null) firstImpactTick[service.id] = tick

      // Measurement noise: always draw twice per service per tick to keep the stream aligned.
      const jitterLatency = 1 + noise * (rng() * 2 - 1)
      const jitterError = 1 + noise * (rng() * 2 - 1)
      states[service.id] = {
        latencyMs: round(Math.max(0, metrics.latencyMs * jitterLatency), 0),
        errorRate: round(Math.min(100, Math.max(0, metrics.errorRate * jitterError)), 2),
        status,
      }
    }

    frames.push({ tick, services: states })
    previous = current
  }

  const order = topology.services.map((s) => s.id)
  const impactOrder = order
    .filter((id) => firstImpactTick[id] !== null)
    .sort((a, b) => firstImpactTick[a]! - firstImpactTick[b]! || order.indexOf(a) - order.indexOf(b))

  return {
    scenarioId: scenario.id,
    rootCauseId: scenario.targetServiceId,
    faultStartTick: start,
    frames,
    firstImpactTick,
    impactOrder,
  }
}
