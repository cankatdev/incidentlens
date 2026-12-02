// Text templates for postmortem reports, keyed by the root-cause service kind.
// `{name}` is replaced with the service name.

export interface KindTemplate {
  owner: string
  /** Contributing factor typical for this kind of failure. */
  factor: string | null
  detect: string
  prevent: [string, string]
}

const TEMPLATES: Record<string, KindTemplate> = {
  database: {
    owner: 'Data Platform',
    factor:
      'There was no alert on {name} connection pool saturation, so the problem was only visible through timeouts in the services that call it.',
    detect: 'Alert when {name} connection pool usage stays above 80% for 2 minutes',
    prevent: [
      'Set statement timeouts on {name} so long-running queries cannot hold connections indefinitely',
      'Move batch and reconciliation jobs off the {name} primary onto a replica',
    ],
  },
  cache: {
    owner: 'Platform',
    factor:
      'Cache client timeouts were longer than the request latency budget, so every request waited for a timeout before falling back.',
    detect: 'Alert on {name} availability and on the cache client timeout rate',
    prevent: [
      'Lower cache client timeouts below the request latency budget',
      'Add a circuit breaker so clients skip {name} entirely while it is down',
    ],
  },
  api: {
    owner: 'API team',
    factor: 'The release went to all traffic at once; no canary stage compared error rates before full rollout.',
    detect: 'Alert on {name} error rate per release version',
    prevent: [
      'Add a canary stage that compares {name} error rates before full rollout',
      'Roll {name} back automatically when the error budget burn rate spikes after a deploy',
    ],
  },
  queue: {
    owner: 'Platform',
    factor: 'Consumer lag on {name} was not monitored, so the backlog grew unnoticed.',
    detect: 'Alert on {name} consumer lag and dead-letter queue growth',
    prevent: [
      'Autoscale {name} consumers on lag',
      'Separate critical and best-effort messages on {name}',
    ],
  },
  gateway: {
    owner: 'Edge team',
    factor: null,
    detect: 'Alert on {name} 5xx rate per route',
    prevent: [
      'Validate {name} configuration changes in staging before rollout',
      'Set per-route timeout budgets on {name}',
    ],
  },
  auth: {
    owner: 'Identity team',
    factor: null,
    detect: 'Alert on {name} token validation latency and error rate',
    prevent: [
      'Cache token validation results in {name} callers',
      'Add a fallback identity provider path for {name}',
    ],
  },
}

const DEFAULT_TEMPLATE: KindTemplate = {
  owner: 'Service owners',
  factor: null,
  detect: 'Alert on {name} latency and error rate',
  prevent: ['Review recent changes to {name} and add regression tests', 'Document a runbook for {name} failures'],
}

export function templateFor(kind: string | undefined): KindTemplate {
  return (kind && TEMPLATES[kind]) || DEFAULT_TEMPLATE
}

export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
}
