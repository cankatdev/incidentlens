import { describe, expect, it } from 'vitest'
import { serviceGraph } from '../data/serviceGraph'
import { getScenario, scenarios } from './scenarios'
import { createRng, faultProgress, isImpacted, simulate } from './simulate'
import type { Scenario, Topology } from './types'

/** Same shape as the app's topology, with fixed baselines so numbers are stable. */
const topology: Topology = {
  services: [
    { id: 'gateway', latencyMs: 180, errorRate: 0.2 },
    { id: 'auth', latencyMs: 40, errorRate: 0.1 },
    { id: 'api', latencyMs: 140, errorRate: 0.2 },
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

const db = getScenario('db-pool-exhausted')
const cache = getScenario('cache-outage')
const deploy = getScenario('bad-deployment')

const statusAt = (result: ReturnType<typeof simulate>, tick: number) =>
  Object.fromEntries(Object.entries(result.frames[tick].services).map(([id, s]) => [id, s.status]))

const last = <T,>(items: T[]) => items[items.length - 1]

describe('simulate: shape and baseline', () => {
  it('produces one frame per tick including tick 0', () => {
    const result = simulate(topology, db, { ticks: 12 })
    expect(result.frames).toHaveLength(13)
    expect(result.frames.map((f) => f.tick)).toEqual([...Array(13).keys()])
  })

  it('keeps every service at its baseline before the fault starts', () => {
    const result = simulate(topology, db, { ticks: 10, faultStartTick: 5 })
    for (const frame of result.frames.slice(0, 5)) {
      for (const base of topology.services) {
        expect(frame.services[base.id]).toEqual({
          latencyMs: Math.round(base.latencyMs),
          errorRate: base.errorRate,
          status: 'healthy',
        })
      }
    }
  })

  it('reports the scenario target as the root cause', () => {
    const result = simulate(topology, db, { ticks: 6 })
    expect(result.rootCauseId).toBe('database')
    expect(result.scenarioId).toBe('db-pool-exhausted')
    expect(result.faultStartTick).toBe(1)
  })
})

describe('simulate: fault injection', () => {
  it('marks the failing service as root cause from the start tick onwards', () => {
    const result = simulate(topology, db, { ticks: 8, faultStartTick: 3 })
    expect(result.frames[2].services.database.status).toBe('healthy')
    for (const frame of result.frames.slice(3)) expect(frame.services.database.status).toBe('root-cause')
  })

  it('ramps the fault linearly to full strength over rampTicks', () => {
    const result = simulate(topology, db, { ticks: 10, faultStartTick: 1 })
    const latencies = result.frames.map((f) => f.services.database.latencyMs)
    // rampTicks = 4: 25%, 50%, 75%, 100% at ticks 1..4, then flat.
    expect(latencies.slice(0, 6)).toEqual([18, 18 + 105, 18 + 210, 18 + 315, 18 + 420, 18 + 420])
    expect(last(result.frames).services.database.errorRate).toBeCloseTo(0.05 + 0.9995 * 8, 1)
  })
})

describe('simulate: upstream propagation', () => {
  it('degrades every transitive caller of the failing service and nothing else', () => {
    const result = simulate(topology, db, { ticks: 15 })
    expect(statusAt(result, 15)).toEqual({
      gateway: 'affected',
      auth: 'healthy',
      api: 'affected',
      cache: 'healthy',
      queue: 'affected',
      database: 'root-cause',
    })
  })

  it('never propagates downstream: a failing API leaves its dependencies healthy', () => {
    const result = simulate(topology, deploy, { ticks: 15 })
    const final = statusAt(result, 15)
    expect(final.api).toBe('root-cause')
    expect(final.gateway).toBe('affected')
    expect([final.database, final.cache, final.queue, final.auth]).toEqual(['healthy', 'healthy', 'healthy', 'healthy'])
  })

  it('spreads one hop per tick', () => {
    const result = simulate(topology, deploy, { ticks: 10, faultStartTick: 2 })
    expect(result.firstImpactTick).toEqual({
      gateway: 3,
      auth: null,
      api: 2,
      cache: null,
      queue: null,
      database: null,
    })
  })

  it('orders impacted services by first impact', () => {
    const result = simulate(topology, db, { ticks: 15 })
    expect(result.impactOrder[0]).toBe('database')
    const t = result.firstImpactTick
    expect(t.api!).toBeGreaterThan(t.database!)
    expect(t.queue!).toBeGreaterThan(t.database!)
    expect(t.gateway!).toBeGreaterThan(t.api!)
    expect(new Set(result.impactOrder)).toEqual(new Set(['database', 'api', 'queue', 'gateway']))
    const ticks = result.impactOrder.map((id) => result.firstImpactTick[id]!)
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b))
  })

  it('adds dependency latency to callers once it has propagated', () => {
    const result = simulate(topology, deploy, { ticks: 10 })
    const final = last(result.frames).services
    // Gateway sees the full API latency excess through a critical "calls" edge.
    expect(final.gateway.latencyMs - 180).toBe(final.api.latencyMs - 140)
  })

  it('lets a non-critical dependency leak latency but absorb most errors', () => {
    const result = simulate(topology, cache, { ticks: 10 })
    const final = last(result.frames).services
    expect(final.cache.status).toBe('root-cause')
    expect(final.cache.errorRate).toBe(100)
    expect(final.api.status).toBe('affected')
    expect(final.api.errorRate).toBeLessThan(10)
    expect(final.api.latencyMs).toBeGreaterThan(140 + 100)
  })

  it('writes edges propagate more weakly than calls edges', () => {
    const result = simulate(topology, db, { ticks: 15 })
    const final = last(result.frames).services
    const dbExcess = final.database.latencyMs - 18
    expect(final.queue.latencyMs - 45).toBeLessThan(dbExcess)
    expect(final.queue.latencyMs - 45).toBeGreaterThan(0)
  })

  it('keeps error rates within 0–100 and latency at or above baseline', () => {
    for (const scenario of scenarios) {
      const result = simulate(topology, scenario, { ticks: 20 })
      for (const frame of result.frames) {
        for (const base of topology.services) {
          const s = frame.services[base.id]
          expect(s.errorRate).toBeGreaterThanOrEqual(0)
          expect(s.errorRate).toBeLessThanOrEqual(100)
          expect(s.latencyMs).toBeGreaterThanOrEqual(Math.round(base.latencyMs))
        }
      }
    }
  })
})

describe('simulate: determinism', () => {
  it('returns identical results for identical input, including noise', () => {
    const a = simulate(topology, db, { ticks: 20, noise: 0.05, seed: 42 })
    const b = simulate(topology, db, { ticks: 20, noise: 0.05, seed: 42 })
    expect(a).toEqual(b)
  })

  it('changes measurements, but not statuses, with a different seed', () => {
    const a = simulate(topology, db, { ticks: 20, noise: 0.05, seed: 1 })
    const b = simulate(topology, db, { ticks: 20, noise: 0.05, seed: 2 })
    expect(a.frames).not.toEqual(b.frames)
    expect(a.frames.map((_, i) => statusAt(a, i))).toEqual(b.frames.map((_, i) => statusAt(b, i)))
    expect(a.firstImpactTick).toEqual(b.firstImpactTick)
  })

  it('does not mutate its inputs', () => {
    const frozen: Topology = structuredClone(topology)
    deepFreeze(frozen)
    const scenario = deepFreeze(structuredClone(db)) as Scenario
    expect(() => simulate(frozen, scenario, { ticks: 5 })).not.toThrow()
    expect(frozen).toEqual(topology)
  })
})

describe('simulate: validation', () => {
  it('rejects a scenario that targets an unknown service', () => {
    const bad: Scenario = { ...db, targetServiceId: 'nope' }
    expect(() => simulate(topology, bad, { ticks: 5 })).toThrow(/unknown service "nope"/)
  })

  it('rejects dependencies to unknown services', () => {
    const broken: Topology = {
      ...topology,
      dependencies: [...topology.dependencies, { source: 'api', target: 'ghost', type: 'calls' }],
    }
    expect(() => simulate(broken, db, { ticks: 5 })).toThrow(/unknown service/)
  })

  it('rejects invalid tick settings', () => {
    expect(() => simulate(topology, db, { ticks: 0 })).toThrow(/ticks/)
    expect(() => simulate(topology, db, { ticks: 2.5 })).toThrow(/ticks/)
    expect(() => simulate(topology, db, { ticks: 5, faultStartTick: 6 })).toThrow(/faultStartTick/)
  })
})

describe('helpers', () => {
  it('faultProgress ramps from 0 to 1', () => {
    expect([0, 1, 2, 3, 4, 5].map((t) => faultProgress(t, 2, 2))).toEqual([0, 0, 0.5, 1, 1, 1])
    expect(faultProgress(3, 3, 1)).toBe(1)
  })

  it('isImpacted needs both a relative and an absolute latency increase', () => {
    const base = { latencyMs: 2, errorRate: 0 }
    expect(isImpacted({ latencyMs: 50, errorRate: 0 }, base)).toBe(false) // 25x but only +48 ms
    expect(isImpacted({ latencyMs: 102, errorRate: 0 }, base)).toBe(true)
    const slow = { latencyMs: 400, errorRate: 0 }
    expect(isImpacted({ latencyMs: 550, errorRate: 0 }, slow)).toBe(false) // +150 ms but only 1.375x
    expect(isImpacted({ latencyMs: 400, errorRate: 1 }, slow)).toBe(true)
  })

  it('createRng is reproducible and in [0, 1)', () => {
    const a = createRng(7)
    const b = createRng(7)
    const values = Array.from({ length: 100 }, () => a())
    expect(values).toEqual(Array.from({ length: 100 }, () => b()))
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
  })
})

describe('with the app topology', () => {
  it.each(scenarios.map((s) => [s.id, s] as const))('%s runs and impacts the gateway', (_, scenario) => {
    const result = simulate(serviceGraph, scenario, { ticks: 20 })
    expect(last(result.frames).services[scenario.targetServiceId].status).toBe('root-cause')
    expect(last(result.frames).services.gateway.status).toBe('affected')
    expect(last(result.frames).services.auth.status).toBe('healthy')
  })
})

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}
