import type { Scenario, ScenarioId } from './types'

export const scenarios: readonly Scenario[] = [
  {
    id: 'db-pool-exhausted',
    name: 'Database connection pool exhausted',
    summary:
      'Long-running queries hold every connection in the pool. New queries wait for a free connection and time out.',
    targetServiceId: 'database',
    fault: { latencyMs: 420, errorRate: 8, rampTicks: 4 },
    recommendedActions: [
      'Kill long-running queries that hold connections',
      'Temporarily raise the connection pool limit',
      'Pause non-critical Queue writes until the pool recovers',
    ],
  },
  {
    id: 'cache-outage',
    name: 'Cache outage',
    summary:
      'The cache cluster is unreachable. Every read times out against the cache before falling back to a slower path.',
    targetServiceId: 'cache',
    fault: { latencyMs: 900, errorRate: 100, rampTicks: 1 },
    recommendedActions: [
      'Fail over to the cache replica',
      'Lower cache client timeouts so fallbacks start sooner',
      'Watch Database load while cache misses are elevated',
    ],
  },
  {
    id: 'bad-deployment',
    name: 'Bad deployment',
    summary:
      'An API release introduced a regression that fails a share of requests and slows the rest.',
    targetServiceId: 'api',
    fault: { latencyMs: 260, errorRate: 22, rampTicks: 2 },
    recommendedActions: [
      'Roll API back to the previous release',
      'Pause the deployment pipeline',
      'Diff error logs between the new and previous release',
    ],
  },
]

export function getScenario(id: ScenarioId): Scenario {
  const scenario = scenarios.find((s) => s.id === id)
  if (!scenario) throw new Error(`Unknown scenario "${id}"`)
  return scenario
}
