import { isImpacted } from './simulate'
import type { DependencyLink, Topology } from './types'

/** Observed metrics only. Ranking never looks at a simulated `status`. */
export interface ObservedMetrics {
  latencyMs: number
  errorRate: number
}

export type CandidateVerdict = 'unexplained' | 'explained' | 'healthy'

export interface RootCauseCandidate {
  serviceId: string
  /** Raw score; only meaningful relative to other candidates. */
  score: number
  /** Share of the total score in [0, 1]. Sums to 1 across candidates when any score > 0. */
  confidence: number
  /** How anomalous the service looks on its own, in [0, 1). */
  anomaly: number
  /** Part of the anomaly not explained by degraded dependencies, in [0, anomaly]. */
  unexplained: number
  /** Share of affected services that depend on this one (directly or transitively, incl. itself). */
  coverage: number
  verdict: CandidateVerdict
  isAffected: boolean
  latencyDeltaMs: number
  errorRateDelta: number
  /** Direct dependencies that are anomalous, strongest first. */
  degradedDependencies: string[]
  /** Other affected services that depend on this one. */
  affectedDependents: string[]
}

export interface RootCauseRanking {
  affected: string[]
  candidates: RootCauseCandidate[]
}

/** Scales that turn raw deltas into an anomaly in [0, 1). */
export const ANOMALY_SCALES = {
  latencyMs: 400,
  errorRatePoints: 8,
} as const

/** How much of a dependency's anomaly can explain the caller's. Mirrors propagation strength. */
const EXPLAIN_WEIGHTS = { calls: 1, writes: 0.6, nonCritical: 0.4 } as const

const explainWeight = (d: DependencyLink) =>
  d.critical === false ? EXPLAIN_WEIGHTS.nonCritical : EXPLAIN_WEIGHTS[d.type]

/** Below this, an anomaly is treated as noise. */
const NOISE_FLOOR = 0.05

export function anomalyScore(current: ObservedMetrics, baseline: ObservedMetrics): number {
  const latency = Math.max(0, current.latencyMs - baseline.latencyMs) / ANOMALY_SCALES.latencyMs
  const errors = Math.max(0, current.errorRate - baseline.errorRate) / ANOMALY_SCALES.errorRatePoints
  return 1 - Math.exp(-(latency + errors))
}

/**
 * Ranks likely root causes from observed metrics.
 *
 * 1. Affected services are those whose metrics cross the impact thresholds.
 * 2. From each one, walk the dependency graph backwards (towards what it depends
 *    on) to collect candidates: the affected services and all their dependencies.
 * 3. Score each candidate by the part of its anomaly that its own dependencies
 *    cannot explain, boosted by how many affected services depend on it.
 */
export function rankRootCauses(topology: Topology, observed: Record<string, ObservedMetrics>): RootCauseRanking {
  const order = topology.services.map((s) => s.id)
  const baselines = new Map(topology.services.map((s) => [s.id, s]))
  const dependenciesOf = new Map<string, DependencyLink[]>()
  for (const d of topology.dependencies) dependenciesOf.set(d.source, [...(dependenciesOf.get(d.source) ?? []), d])

  const metricsOf = (id: string): ObservedMetrics => observed[id] ?? baselines.get(id)!

  const affected = order.filter((id) => isImpacted(metricsOf(id), baselines.get(id)!))
  if (affected.length === 0) return { affected, candidates: [] }

  // Walk backwards from every affected service; remember which affected services reach each node.
  const reachedFrom = new Map<string, Set<string>>()
  for (const start of affected) {
    const stack = [start]
    const seen = new Set<string>()
    while (stack.length) {
      const id = stack.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      if (!reachedFrom.has(id)) reachedFrom.set(id, new Set())
      reachedFrom.get(id)!.add(start)
      for (const d of dependenciesOf.get(id) ?? []) stack.push(d.target)
    }
  }

  const anomalies = new Map(order.map((id) => [id, anomalyScore(metricsOf(id), baselines.get(id)!)]))
  const affectedSet = new Set(affected)

  const scored = order
    .filter((id) => reachedFrom.has(id))
    .map((id) => {
      const anomaly = anomalies.get(id)!
      const deps = dependenciesOf.get(id) ?? []
      const explained = Math.min(1, deps.reduce((sum, d) => sum + explainWeight(d) * anomalies.get(d.target)!, 0))
      const unexplained = Math.max(0, anomaly - explained)
      const reached = reachedFrom.get(id)!
      const coverage = reached.size / affected.length
      const score = unexplained < NOISE_FLOOR ? 0 : unexplained * (0.5 + 0.5 * coverage)
      const metrics = metricsOf(id)
      const base = baselines.get(id)!
      const verdict: CandidateVerdict =
        anomaly < NOISE_FLOOR ? 'healthy' : unexplained < NOISE_FLOOR ? 'explained' : 'unexplained'

      return {
        serviceId: id,
        score,
        confidence: 0,
        anomaly,
        unexplained,
        coverage,
        verdict,
        isAffected: affectedSet.has(id),
        latencyDeltaMs: Math.round(metrics.latencyMs - base.latencyMs),
        errorRateDelta: Math.round((metrics.errorRate - base.errorRate) * 100) / 100,
        degradedDependencies: deps
          .filter((d) => anomalies.get(d.target)! >= NOISE_FLOOR)
          .sort((a, b) => anomalies.get(b.target)! - anomalies.get(a.target)!)
          .map((d) => d.target),
        affectedDependents: [...reached].filter((a) => a !== id).sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      } satisfies RootCauseCandidate
    })

  const total = scored.reduce((sum, c) => sum + c.score, 0)
  for (const c of scored) c.confidence = total > 0 ? c.score / total : 0

  const candidates = scored.sort(
    (a, b) => b.score - a.score || b.anomaly - a.anomaly || order.indexOf(a.serviceId) - order.indexOf(b.serviceId),
  )
  return { affected, candidates }
}
