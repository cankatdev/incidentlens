import { describe, expect, it } from 'vitest'
import { serviceGraph } from '../data/serviceGraph'
import { getScenario, scenarios, simulate } from '../engine'
import type { ScenarioId } from '../engine'
import { generatePostmortem } from './generate'
import type { PostmortemInput } from './generate'
import { postmortemToMarkdown } from './markdown'
import { fill, templateFor } from './templates'

const clock = (tick: number) => `T${String(tick).padStart(2, '0')}`

function inputFor(id: ScenarioId, noise = 0.03): PostmortemInput {
  const scenario = getScenario(id)
  return {
    incident: { id: 'INC-1', severity: 'SEV-2', environment: 'test' },
    date: '2 Dec 2026',
    scenario,
    result: simulate(serviceGraph, scenario, { ticks: 30, faultStartTick: 11, noise, seed: 7 }),
    services: serviceGraph.services,
    dependencies: serviceGraph.dependencies,
    entryServiceId: 'gateway',
    slo: { latencyMs: 300, availability: 99.9 },
    offeredRps: 1250,
    clock,
  }
}

describe('generatePostmortem', () => {
  it.each(scenarios.map((s) => [s.id] as const))('%s: names the injected service as root cause', (id) => {
    const pm = generatePostmortem(inputFor(id))
    const target = serviceGraph.services.find((s) => s.id === getScenario(id).targetServiceId)!
    expect(pm.rootCause.serviceName).toBe(target.name)
    expect(pm.rootCause.matchesInjectedFault).toBe(true)
    expect(pm.rootCause.confidence).toBeGreaterThan(50)
    expect(pm.title).toContain(getScenario(id).name)
    expect(pm.title.toLowerCase()).toContain(target.name.toLowerCase())
    expect(pm.status).toBe('Draft')
  })

  it('builds the propagation path from root cause to the entry point', () => {
    expect(generatePostmortem(inputFor('db-pool-exhausted')).rootCause.propagationPath).toEqual(['Database', 'API', 'Gateway'])
    expect(generatePostmortem(inputFor('bad-deployment')).rootCause.propagationPath).toEqual(['API', 'Gateway'])
    expect(generatePostmortem(inputFor('cache-outage')).rootCause.propagationPath).toEqual(['Cache', 'API', 'Gateway'])
  })

  it('orders the timeline chronologically and brackets it with trigger and window end', () => {
    for (const s of scenarios) {
      const { timeline } = generatePostmortem(inputFor(s.id))
      expect(timeline[0].kind).toBe('trigger')
      expect(timeline.at(-1)!.kind).toBe('window-end')
      const ticks = timeline.map((e) => e.tick)
      expect(ticks).toEqual([...ticks].sort((a, b) => a - b))
      expect(timeline.every((e) => e.time === clock(e.tick))).toBe(true)
      for (const kind of ['fault', 'user-impact', 'detection', 'identified', 'peak'] as const) {
        expect(timeline.some((e) => e.kind === kind), `${s.id} has ${kind}`).toBe(true)
      }
    }
  })

  it('places the fault before user impact before detection', () => {
    const { timeline } = generatePostmortem(inputFor('db-pool-exhausted'))
    const at = (kind: string) => timeline.find((e) => e.kind === kind)!.tick
    expect(at('fault')).toBe(11)
    expect(at('user-impact')).toBeGreaterThan(at('fault'))
    expect(at('detection')).toBeGreaterThanOrEqual(at('user-impact'))
  })

  it('computes impact figures from the run', () => {
    const input = inputFor('bad-deployment', 0)
    const pm = generatePostmortem(input)
    const gw = input.result.frames.slice(11).map((f) => f.services.gateway)
    expect(pm.impact.peakLatencyMs).toBe(Math.max(...gw.map((s) => s.latencyMs)))
    expect(pm.impact.peakErrorRate).toBe(Math.max(...gw.map((s) => s.errorRate)))
    expect(pm.impact.minAvailability).toBeCloseTo(100 - pm.impact.peakErrorRate, 2)
    expect(pm.impact.affectedServices).toEqual(['API', 'Gateway'])
    expect(pm.impact.totalServices).toBe(6)
    expect(pm.impact.timeToUserImpactMin).toBe(1)
    expect(pm.impact.ongoingAtWindowEnd).toBe(true)
    expect(pm.impact.failedRequests % 100).toBe(0)
    expect(pm.impact.failedRequests).toBeGreaterThan(0)
    expect(pm.impact.sloBreachMinutes.availability).toBeGreaterThan(0)
  })

  it('writes a summary from the template with the key numbers', () => {
    const pm = generatePostmortem(inputFor('db-pool-exhausted'))
    expect(pm.summary).toMatch(/^At T11 UTC, Database started failing \(database connection pool exhausted\)\./)
    expect(pm.summary).toContain('4 of 6 services were degraded')
    expect(pm.summary).toContain(`p95 latency was ${pm.impact.peakLatencyMs.toLocaleString('en-US')} ms (baseline 185 ms)`)
    expect(pm.summary).toContain(`identified Database with ${pm.rootCause.confidence}% confidence within the first minute.`)
    expect(pm.title).toBe('Database connection pool exhausted')
    expect(generatePostmortem(inputFor('bad-deployment')).title).toBe('Bad deployment in API')
  })

  it('derives contributing factors from the topology and run', () => {
    const db = generatePostmortem(inputFor('db-pool-exhausted')).rootCause.contributingFactors
    expect(db.some((f) => f.startsWith('Queue was also degraded because it writes to Database'))).toBe(true)
    expect(db.some((f) => f.includes('travelled 2 hops from Database to Gateway'))).toBe(true)
    expect(db.some((f) => f.includes('connection pool saturation'))).toBe(true)

    const cache = generatePostmortem(inputFor('cache-outage')).rootCause.contributingFactors
    expect(cache.some((f) => f.startsWith('API falls back when Cache fails'))).toBe(true)
  })

  it('produces prioritised, uniquely numbered action items starting with mitigation', () => {
    for (const s of scenarios) {
      const { actionItems } = generatePostmortem(inputFor(s.id))
      expect(actionItems[0]).toMatchObject({ id: 'AI-1', type: 'mitigate', priority: 'P1' })
      expect(new Set(actionItems.map((a) => a.id)).size).toBe(actionItems.length)
      expect(actionItems.map((a) => a.id)).toEqual(actionItems.map((_, i) => `AI-${i + 1}`))
      expect(actionItems.every((a) => a.title.length > 0 && a.owner.length > 0)).toBe(true)
      expect(actionItems.some((a) => a.type === 'detect')).toBe(true)
      expect(actionItems.some((a) => a.type === 'prevent')).toBe(true)
    }
  })

  it('uses the root-cause kind template for owners and actions', () => {
    const { actionItems } = generatePostmortem(inputFor('bad-deployment'))
    expect(actionItems[0].owner).toBe('API team')
    expect(actionItems.map((a) => a.title)).toContain('Add a canary stage that compares API error rates before full rollout')
    const db = generatePostmortem(inputFor('db-pool-exhausted')).actionItems
    expect(db.map((a) => a.title)).toContain('Add a circuit breaker and timeout budget on API calls to Database')
  })

  it('is deterministic', () => {
    expect(generatePostmortem(inputFor('cache-outage'))).toEqual(generatePostmortem(inputFor('cache-outage')))
  })

  it('rejects an unknown entry service', () => {
    expect(() => generatePostmortem({ ...inputFor('cache-outage'), entryServiceId: 'nope' })).toThrow(/nope/)
  })
})

describe('templates', () => {
  it('fills placeholders and leaves unknown ones', () => {
    expect(fill('Fix {name} and {other}', { name: 'API' })).toBe('Fix API and {other}')
  })

  it('falls back to a default template for unknown kinds', () => {
    expect(templateFor('mainframe').owner).toBe('Service owners')
    expect(templateFor(undefined).owner).toBe('Service owners')
  })
})

describe('postmortemToMarkdown', () => {
  it('renders every section with tables', () => {
    const pm = generatePostmortem(inputFor('db-pool-exhausted'))
    const md = postmortemToMarkdown(pm)
    for (const heading of ['# Postmortem: ', '## Summary', '## Impact', '## Timeline (UTC)', '## Root cause', '### Contributing factors', '## Action items']) {
      expect(md).toContain(heading)
    }
    expect(md).toContain('**Propagation path:** Database → API → Gateway')
    expect(md).toContain(`| AI-1 | P1 | mitigate |`)
    expect(md.split('\n').filter((l) => /^\| T\d\d \|/.test(l))).toHaveLength(pm.timeline.length)
  })

  it('escapes pipes inside table cells', () => {
    const pm = generatePostmortem(inputFor('cache-outage'))
    pm.actionItems[0].title = 'a | b'
    expect(postmortemToMarkdown(pm)).toContain('a \\| b')
  })
})
