import type { RootCauseCandidate } from './rootCause'

export interface ServiceInfo {
  name: string
  /** Service kind, e.g. "database", used to pick a playbook entry. */
  kind?: string
}

export type ServiceLookup = (id: string) => ServiceInfo

const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

function symptoms(c: RootCauseCandidate): string {
  const parts: string[] = []
  if (c.latencyDeltaMs >= 1) parts.push(`p95 +${c.latencyDeltaMs.toLocaleString('en-US')} ms`)
  if (c.errorRateDelta >= 0.1) parts.push(`errors +${c.errorRateDelta.toFixed(1)} pts`)
  return parts.join(', ')
}

/** One or two sentences on why a candidate ranks where it does. */
export function explainCandidate(c: RootCauseCandidate, lookup: ServiceLookup): string {
  const name = lookup(c.serviceId).name
  const dependents = c.affectedDependents.map((id) => lookup(id).name)
  const reach = dependents.length
    ? ` ${dependents.length === 1 ? `${dependents[0]} depends` : `${list(dependents)} ${dependents.length === 2 ? 'both' : 'all'} depend`} on it.`
    : ''

  switch (c.verdict) {
    case 'unexplained': {
      const deps = c.degradedDependencies.map((id) => lookup(id).name)
      const why = deps.length
        ? `only partly explained by ${list(deps)}`
        : 'while everything it depends on is healthy'
      return `${name} is degraded (${symptoms(c)}) ${why}.${reach}`
    }
    case 'explained':
      return `${name} is degraded (${symptoms(c)}), but ${list(c.degradedDependencies.map((id) => lookup(id).name))} accounts for it.`
    case 'healthy':
      return `${name} is a dependency of affected services but its metrics are normal.`
  }
}

/** Playbook keyed by service kind and the dominant symptom. */
const PLAYBOOK: Record<string, { latency: string; errors: string }> = {
  database: {
    latency: 'Check connection pool saturation and long-running queries; kill blockers or temporarily raise the pool limit.',
    errors: 'Check database error logs and replication health; fail over to a replica if the primary is unhealthy.',
  },
  cache: {
    latency: 'Check cache cluster health; fail over to a replica and shorten client timeouts so fallbacks start sooner.',
    errors: 'Check cache cluster health; fail over to a replica and shorten client timeouts so fallbacks start sooner.',
  },
  api: {
    latency: 'Profile the slowest endpoints and check for a recent release; scale out or roll back if it regressed.',
    errors: 'Check recent deployments; roll back the latest release if the errors started with it.',
  },
  queue: {
    latency: 'Check consumer lag and broker health; scale consumers or pause non-critical producers.',
    errors: 'Check broker health and dead-letter queues; restart failing consumers.',
  },
  gateway: {
    latency: 'Check upstream timeouts and recent routing changes; roll back gateway config if it changed.',
    errors: 'Check recent routing or TLS changes; roll back gateway config if it changed.',
  },
  auth: {
    latency: 'Check identity provider latency and token cache hit rate.',
    errors: 'Check token validation errors and signing key rotation.',
  },
}

/** A suggested next step, or null for candidates that look healthy. */
export function suggestFix(c: RootCauseCandidate, lookup: ServiceLookup): string | null {
  const info = lookup(c.serviceId)
  if (c.verdict === 'healthy') return null
  if (c.verdict === 'explained') {
    const first = c.degradedDependencies[0]
    return `Fix ${lookup(first).name} first; ${info.name} should recover once it does.`
  }
  const errorDominant = c.errorRateDelta / 8 > c.latencyDeltaMs / 400
  const entry = info.kind ? PLAYBOOK[info.kind] : undefined
  if (!entry) return `Inspect recent changes and logs for ${info.name}.`
  return errorDominant ? entry.errors : entry.latency
}
