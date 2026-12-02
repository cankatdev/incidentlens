import rawGraph from './services.json'

export const SERVICE_STATUSES = ['healthy', 'affected', 'root-cause'] as const
export const SERVICE_KINDS = ['gateway', 'auth', 'api', 'queue', 'cache', 'database'] as const
export const DEPENDENCY_TYPES = ['calls', 'writes'] as const

export type ServiceStatus = (typeof SERVICE_STATUSES)[number]
export type ServiceKind = (typeof SERVICE_KINDS)[number]
export type DependencyType = (typeof DEPENDENCY_TYPES)[number]

export interface Service {
  id: string
  name: string
  kind: ServiceKind
  description: string
  status: ServiceStatus
  /** p95 latency in milliseconds. */
  latencyMs: number
  /** Error rate in percent (0–100). */
  errorRate: number
  /**
   * Optional vertical lane on the map (0 = centre, negative = above).
   * Columns are always derived from dependencies; lanes only order rows.
   */
  lane?: number
}

/** A directed edge: `source` depends on (calls or writes to) `target`. */
export interface Dependency {
  id: string
  source: string
  target: string
  type: DependencyType
  /** False when the source has a fallback (e.g. a cache). Defaults to true. */
  critical?: boolean
}

export interface ServiceGraph {
  services: Service[]
  dependencies: Dependency[]
}

// ---------------------------------------------------------------------------
// Validation: JSON imports are typed loosely, so check the shape at load time.
// ---------------------------------------------------------------------------

type UnknownRecord = Record<string, unknown>

const isRecord = (v: unknown): v is UnknownRecord => typeof v === 'object' && v !== null && !Array.isArray(v)

function oneOf<T extends string>(allowed: readonly T[], value: unknown, path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new Error(`${path} must be one of ${allowed.join(', ')}; got ${JSON.stringify(value)}`)
  }
  return value as T
}

function str(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${path} must be a non-empty string`)
  return value
}

function nonNegative(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a non-negative number`)
  }
  return value
}

function bool(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${path} must be a boolean`)
  return value
}

function integer(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error(`${path} must be an integer`)
  return value
}

export function parseServiceGraph(input: unknown): ServiceGraph {
  if (!isRecord(input) || !Array.isArray(input.services) || !Array.isArray(input.dependencies)) {
    throw new Error('Service graph must have "services" and "dependencies" arrays')
  }

  const services = input.services.map((raw, i): Service => {
    const p = `services[${i}]`
    if (!isRecord(raw)) throw new Error(`${p} must be an object`)
    const errorRate = nonNegative(raw.errorRate, `${p}.errorRate`)
    if (errorRate > 100) throw new Error(`${p}.errorRate must be <= 100`)
    return {
      id: str(raw.id, `${p}.id`),
      name: str(raw.name, `${p}.name`),
      kind: oneOf(SERVICE_KINDS, raw.kind, `${p}.kind`),
      description: str(raw.description, `${p}.description`),
      status: oneOf(SERVICE_STATUSES, raw.status, `${p}.status`),
      latencyMs: nonNegative(raw.latencyMs, `${p}.latencyMs`),
      errorRate,
      ...(raw.lane !== undefined && { lane: integer(raw.lane, `${p}.lane`) }),
    }
  })

  const ids = new Set<string>()
  for (const s of services) {
    if (ids.has(s.id)) throw new Error(`Duplicate service id "${s.id}"`)
    ids.add(s.id)
  }

  const dependencies = input.dependencies.map((raw, i): Dependency => {
    const p = `dependencies[${i}]`
    if (!isRecord(raw)) throw new Error(`${p} must be an object`)
    const source = str(raw.source, `${p}.source`)
    const target = str(raw.target, `${p}.target`)
    if (!ids.has(source)) throw new Error(`${p}.source references unknown service "${source}"`)
    if (!ids.has(target)) throw new Error(`${p}.target references unknown service "${target}"`)
    if (source === target) throw new Error(`${p} must not point to itself`)
    return {
      id: str(raw.id, `${p}.id`),
      source,
      target,
      type: oneOf(DEPENDENCY_TYPES, raw.type, `${p}.type`),
      ...(raw.critical !== undefined && { critical: bool(raw.critical, `${p}.critical`) }),
    }
  })

  return { services, dependencies }
}

/**
 * Column index per service for a left-to-right layout: each service sits one
 * column to the right of its deepest caller (longest path from an entry point).
 * Assumes the dependency graph is acyclic.
 */
export function computeLayers(graph: ServiceGraph): Map<string, number> {
  const layers = new Map<string, number>()
  const visit = (id: string, stack: Set<string>): number => {
    const cached = layers.get(id)
    if (cached !== undefined) return cached
    if (stack.has(id)) throw new Error(`Dependency cycle detected at "${id}"`)
    stack.add(id)
    const callers = graph.dependencies.filter((d) => d.target === id)
    const layer = callers.length === 0 ? 0 : Math.max(...callers.map((d) => visit(d.source, stack) + 1))
    stack.delete(id)
    layers.set(id, layer)
    return layer
  }
  graph.services.forEach((s) => visit(s.id, new Set()))
  return layers
}

export const serviceGraph: ServiceGraph = parseServiceGraph(rawGraph)

export const serviceById = new Map(serviceGraph.services.map((s) => [s.id, s]))
