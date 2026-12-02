import { describe, expect, it } from 'vitest'
import { serviceGraph } from '../data/serviceGraph'
import { explainCandidate, suggestFix } from './explain'
import type { ServiceLookup } from './explain'
import { anomalyScore, rankRootCauses } from './rootCause'
import type { ObservedMetrics } from './rootCause'
import { scenarios } from './scenarios'
import { simulate } from './simulate'
import type { Topology } from './types'

const topology: Topology = {
  services: [
    { id: 'gateway', latencyMs: 185, errorRate: 0.05 },
    { id: 'auth', latencyMs: 38, errorRate: 0.1 },
    { id: 'api', latencyMs: 140, errorRate: 0.05 },
    { id: 'cache', latencyMs: 2, errorRate: 0 },
    { id: 'queue', latencyMs: 45, errorRate: 0.1 },
    { id: 'database', latencyMs: 18, errorRate: 0.05 },
  ],
  dependencies: [
    { source: 'gateway', target: 'auth', type: 'calls' },
    { source: 'gateway', target: 'api', type: 'calls' },
    { source: 'api', target: 'cache', type: 'calls', critical: false },
    { source: 'api', target: 'database', type: 'calls' },
    { source: 'api', target: 'queue', type: 'calls' },
    { source: 'queue', target: 'database', type: 'writes' },
  ],
}

const kinds: Record<string, string> = {
  gateway: 'gateway',
  auth: 'auth',
  api: 'api',
  cache: 'cache',
  queue: 'queue',
  database: 'database',
}
const lookup: ServiceLookup = (id) => ({ name: id[0].toUpperCase() + id.slice(1), kind: kinds[id] })

const baseline = (): Record<string, ObservedMetrics> =>
  Object.fromEntries(topology.services.map((s) => [s.id, { latencyMs: s.latencyMs, errorRate: s.errorRate }]))

/** Observed metrics at a tick, stripped of the simulator's status so ranking can't peek. */
const observedAt = (result: ReturnType<typeof simulate>, tick: number): Record<string, ObservedMetrics> =>
  Object.fromEntries(
    Object.entries(result.frames[tick].services).map(([id, s]) => [id, { latencyMs: s.latencyMs, errorRate: s.errorRate }]),
  )

const rankScenario = (id: string, tick = 15, noise = 0) => {
  const scenario = scenarios.find((s) => s.id === id)!
  const result = simulate(topology, scenario, { ticks: 20, noise, seed: 3 })
  return rankRootCauses(topology, observedAt(result, tick))
}

describe('anomalyScore', () => {
  it('is 0 at baseline and grows towards 1', () => {
    const base = { latencyMs: 100, errorRate: 0.1 }
    expect(anomalyScore(base, base)).toBe(0)
    const mild = anomalyScore({ latencyMs: 200, errorRate: 0.1 }, base)
    const severe = anomalyScore({ latencyMs: 900, errorRate: 10 }, base)
    expect(mild).toBeGreaterThan(0)
    expect(severe).toBeGreaterThan(mild)
    expect(severe).toBeLessThan(1)
  })

  it('ignores improvements below baseline', () => {
    expect(anomalyScore({ latencyMs: 50, errorRate: 0 }, { latencyMs: 100, errorRate: 1 })).toBe(0)
  })
})

describe('rankRootCauses: candidate selection', () => {
  it('returns no candidates when nothing is affected', () => {
    expect(rankRootCauses(topology, baseline())).toEqual({ affected: [], candidates: [] })
  })

  it('starts from affected services and walks backwards to their dependencies only', () => {
    // Only Queue is affected: candidates are Queue and what it depends on (Database).
    const observed = { ...baseline(), queue: { latencyMs: 400, errorRate: 3 } }
    const ranking = rankRootCauses(topology, observed)
    expect(ranking.affected).toEqual(['queue'])
    expect(ranking.candidates.map((c) => c.serviceId).sort()).toEqual(['database', 'queue'])
  })

  it('includes every transitive dependency of an affected entry point', () => {
    const ranking = rankScenario('bad-deployment')
    expect(ranking.affected).toEqual(['gateway', 'api'])
    expect(ranking.candidates.map((c) => c.serviceId).sort()).toEqual(
      ['api', 'auth', 'cache', 'database', 'gateway', 'queue'].sort(),
    )
  })

  it('treats missing observations as baseline', () => {
    const ranking = rankRootCauses(topology, { api: { latencyMs: 600, errorRate: 15 } })
    expect(ranking.affected).toEqual(['api'])
    expect(ranking.candidates[0].serviceId).toBe('api')
  })
})

describe('rankRootCauses: scoring', () => {
  it.each([
    ['db-pool-exhausted', 'database'],
    ['cache-outage', 'cache'],
    ['bad-deployment', 'api'],
  ])('ranks the injected fault first for %s', (scenarioId, expected) => {
    const ranking = rankScenario(scenarioId)
    expect(ranking.candidates[0].serviceId).toBe(expected)
    expect(ranking.candidates[0].verdict).toBe('unexplained')
    expect(ranking.candidates[0].confidence).toBeGreaterThan(0.6)
  })

  it('finds the injected fault at every tick of every scenario, with noise', () => {
    for (const scenario of scenarios) {
      const result = simulate(serviceGraph, scenario, { ticks: 20, faultStartTick: 2, noise: 0.03, seed: 11 })
      for (let tick = 2; tick <= 20; tick++) {
        const ranking = rankRootCauses(serviceGraph, observedAt(result, tick))
        expect(ranking.candidates[0]?.serviceId, `${scenario.id} @ tick ${tick}`).toBe(scenario.targetServiceId)
      }
    }
  })

  it('marks services degraded only because of a dependency as explained', () => {
    const ranking = rankScenario('db-pool-exhausted')
    const byId = Object.fromEntries(ranking.candidates.map((c) => [c.serviceId, c]))
    expect(byId.gateway.verdict).toBe('explained')
    expect(byId.api.verdict).toBe('explained')
    expect(byId.api.degradedDependencies[0]).toBe('database')
    expect(byId.auth.verdict).toBe('healthy')
    expect(byId.auth.score).toBe(0)
  })

  it('gives healthy dependencies of a failing service no score', () => {
    const ranking = rankScenario('bad-deployment')
    for (const id of ['database', 'cache', 'queue', 'auth']) {
      const c = ranking.candidates.find((x) => x.serviceId === id)!
      expect(c.score, id).toBe(0)
      expect(c.verdict, id).toBe('healthy')
    }
  })

  it('prefers the candidate that explains more of the affected services', () => {
    // Two leaves with the same anomaly; Database sits under API and Queue, Auth only under Gateway.
    const observed = {
      ...baseline(),
      database: { latencyMs: 418, errorRate: 4 },
      auth: { latencyMs: 438, errorRate: 4.05 },
      api: { latencyMs: 540, errorRate: 4 },
      queue: { latencyMs: 300, errorRate: 2 },
      gateway: { latencyMs: 985, errorRate: 8 },
    }
    const ranking = rankRootCauses(topology, observed)
    const db = ranking.candidates.find((c) => c.serviceId === 'database')!
    const auth = ranking.candidates.find((c) => c.serviceId === 'auth')!
    expect(db.anomaly).toBeCloseTo(auth.anomaly, 5)
    expect(db.coverage).toBeGreaterThan(auth.coverage)
    expect(ranking.candidates[0].serviceId).toBe('database')
  })

  it('a non-critical dependency only partly explains its caller', () => {
    const ranking = rankScenario('cache-outage')
    const api = ranking.candidates.find((c) => c.serviceId === 'api')!
    const cache = ranking.candidates.find((c) => c.serviceId === 'cache')!
    expect(api.unexplained).toBeGreaterThan(0)
    expect(cache.score).toBeGreaterThan(api.score)
  })

  it('returns confidences that sum to 1, sorted by score', () => {
    for (const scenario of scenarios) {
      const { candidates } = rankScenario(scenario.id, 15, 0.03)
      const sum = candidates.reduce((s, c) => s + c.confidence, 0)
      expect(sum).toBeCloseTo(1, 10)
      const scores = candidates.map((c) => c.score)
      expect(scores).toEqual([...scores].sort((a, b) => b - a))
    }
  })

  it('reports coverage and affected dependents', () => {
    const db = rankScenario('db-pool-exhausted').candidates[0]
    expect(db.coverage).toBe(1)
    expect(db.affectedDependents).toEqual(['gateway', 'api', 'queue'])
    expect(db.latencyDeltaMs).toBe(420)
    expect(db.errorRateDelta).toBeCloseTo(8, 0)
  })

  it('is deterministic', () => {
    expect(rankScenario('cache-outage', 9, 0.03)).toEqual(rankScenario('cache-outage', 9, 0.03))
  })
})

describe('explanations and fixes', () => {
  const db = rankScenario('db-pool-exhausted')
  const byId = Object.fromEntries(db.candidates.map((c) => [c.serviceId, c]))

  it('explains the top candidate with its symptoms and reach', () => {
    const text = explainCandidate(byId.database, lookup)
    expect(text).toContain('Database is degraded (p95 +420 ms, errors +')
    expect(text).toContain('everything it depends on is healthy')
    expect(text).toContain('Gateway, Api and Queue all depend on it.')
  })

  it('says "both" for exactly two dependents', () => {
    const cache = rankScenario('cache-outage').candidates[0]
    expect(explainCandidate(cache, lookup)).toContain('Gateway and Api both depend on it.')
  })

  it('explains secondary candidates by the dependency that accounts for them', () => {
    expect(explainCandidate(byId.api, lookup)).toMatch(/^Api is degraded .*, but Database.* accounts for it\.$/)
    expect(explainCandidate(byId.auth, lookup)).toBe('Auth is a dependency of affected services but its metrics are normal.')
  })

  it('suggests a kind-specific fix for the dominant symptom', () => {
    expect(suggestFix(byId.database, lookup)).toMatch(/connection pool/)
    const deploy = rankScenario('bad-deployment').candidates[0]
    expect(suggestFix(deploy, lookup)).toMatch(/roll back the latest release/)
    const cache = rankScenario('cache-outage').candidates[0]
    expect(suggestFix(cache, lookup)).toMatch(/fail over to a replica/)
  })

  it('points explained candidates at their dependency and skips healthy ones', () => {
    expect(suggestFix(byId.gateway, lookup)).toBe('Fix Api first; Gateway should recover once it does.')
    expect(suggestFix(byId.auth, lookup)).toBeNull()
  })

  it('falls back to a generic step for unknown kinds', () => {
    expect(suggestFix(byId.database, (id) => ({ name: id }))).toBe('Inspect recent changes and logs for database.')
  })
})
