// Pure data types for the failure propagation engine. No UI dependencies.

export type ServiceStatus = 'healthy' | 'affected' | 'root-cause'
export type DependencyType = 'calls' | 'writes'

/** A service's healthy, steady-state metrics. */
export interface ServiceBaseline {
  id: string
  /** p95 latency in milliseconds. */
  latencyMs: number
  /** Error rate in percent (0–100). */
  errorRate: number
}

/** `source` depends on `target`; degradation travels from target to source. */
export interface DependencyLink {
  source: string
  target: string
  type: DependencyType
  /**
   * Whether the source fails when the target fails. A non-critical dependency
   * (e.g. a cache with a fallback) passes on latency but mostly absorbs errors.
   * Defaults to true.
   */
  critical?: boolean
}

export interface Topology {
  services: readonly ServiceBaseline[]
  dependencies: readonly DependencyLink[]
}

export type ScenarioId = 'db-pool-exhausted' | 'cache-outage' | 'bad-deployment'

/** Degradation injected into the failing service, reached after `rampTicks`. */
export interface FaultProfile {
  /** Extra latency in ms at full strength. */
  latencyMs: number
  /** Extra error rate in percentage points at full strength. */
  errorRate: number
  /** Ticks from first symptom to full strength (>= 1). */
  rampTicks: number
}

export interface Scenario {
  id: ScenarioId
  name: string
  summary: string
  targetServiceId: string
  fault: FaultProfile
  recommendedActions: readonly string[]
}

export interface SimulationOptions {
  /** Number of ticks to simulate after tick 0. Frames are produced for 0..ticks. */
  ticks: number
  /** Tick at which the fault first appears. Defaults to 1. */
  faultStartTick?: number
  /** Relative measurement noise, e.g. 0.03 for ±3%. Defaults to 0 (none). */
  noise?: number
  /** Seed for the noise generator. Defaults to 1. */
  seed?: number
}

export interface ServiceState {
  latencyMs: number
  errorRate: number
  status: ServiceStatus
}

export interface SimulationFrame {
  tick: number
  services: Record<string, ServiceState>
}

export interface SimulationResult {
  scenarioId: ScenarioId
  rootCauseId: string
  faultStartTick: number
  frames: SimulationFrame[]
  /** First tick at which each service was not healthy, or null if never. */
  firstImpactTick: Record<string, number | null>
  /** Impacted services ordered by first impact (ties keep topology order). */
  impactOrder: string[]
}
