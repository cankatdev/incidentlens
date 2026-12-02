import { explainCandidate, rankRootCauses, suggestFix } from '../engine'
import type { DependencyLink, Scenario, ServiceLookup, SimulationResult } from '../engine'
import { fill, templateFor } from './templates'

export interface PostmortemService {
  id: string
  name: string
  kind?: string
  latencyMs: number
  errorRate: number
}

export interface PostmortemInput {
  incident: { id: string; severity: string; environment: string }
  /** Human-readable date of the incident, e.g. "2 Dec 2026". */
  date: string
  scenario: Scenario
  result: SimulationResult
  services: readonly PostmortemService[]
  dependencies: readonly DependencyLink[]
  /** User-facing entry point whose metrics define customer impact. */
  entryServiceId: string
  slo: { latencyMs: number; availability: number }
  /** Requests per second offered at the entry point, for the failed-request estimate. */
  offeredRps: number
  /** Minutes per tick. */
  minutesPerTick?: number
  clock: (tick: number) => string
}

export type TimelineKind =
  | 'trigger'
  | 'fault'
  | 'degraded'
  | 'user-impact'
  | 'slo-breach'
  | 'detection'
  | 'identified'
  | 'peak'
  | 'window-end'

export interface TimelineEntry {
  tick: number
  time: string
  kind: TimelineKind
  text: string
}

export type ActionType = 'mitigate' | 'detect' | 'prevent'
export type Priority = 'P1' | 'P2' | 'P3'

export interface ActionItem {
  id: string
  title: string
  type: ActionType
  priority: Priority
  owner: string
}

export interface Postmortem {
  title: string
  incidentId: string
  severity: string
  environment: string
  date: string
  status: 'Draft'
  summary: string
  impact: {
    entryServiceName: string
    userImpactStart: string | null
    /** Minutes of user impact inside the simulated window. */
    userImpactMinutes: number
    ongoingAtWindowEnd: boolean
    baselineLatencyMs: number
    peakLatencyMs: number
    peakErrorRate: number
    minAvailability: number
    failedRequests: number
    sloBreachMinutes: { latency: number; availability: number }
    affectedServices: string[]
    totalServices: number
    timeToUserImpactMin: number | null
    timeToDetectMin: number | null
    timeToIdentifyMin: number | null
  }
  timeline: TimelineEntry[]
  rootCause: {
    serviceId: string
    serviceName: string
    scenarioName: string
    whatHappened: string
    analysis: string
    confidence: number
    matchesInjectedFault: boolean
    propagationPath: string[]
    contributingFactors: string[]
  }
  actionItems: ActionItem[]
}

const TIMELINE_ORDER: TimelineKind[] = [
  'trigger',
  'fault',
  'degraded',
  'user-impact',
  'slo-breach',
  'detection',
  'identified',
  'peak',
  'window-end',
]

const round = (v: number, d = 0) => Math.round(v * 10 ** d) / 10 ** d
const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US')
const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** Shortest caller chain from the root cause up to the entry point, through affected services. */
function propagationPath(
  rootId: string,
  entryId: string,
  dependencies: readonly DependencyLink[],
  affected: Set<string>,
): string[] | null {
  const callers = new Map<string, string[]>()
  for (const d of dependencies) callers.set(d.target, [...(callers.get(d.target) ?? []), d.source])
  const parent = new Map<string, string | null>([[rootId, null]])
  const queue = [rootId]
  while (queue.length) {
    const id = queue.shift()!
    if (id === entryId) {
      const path: string[] = []
      for (let cur: string | null = id; cur !== null; cur = parent.get(cur) ?? null) path.unshift(cur)
      return path
    }
    for (const caller of callers.get(id) ?? []) {
      if (!parent.has(caller) && affected.has(caller)) {
        parent.set(caller, id)
        queue.push(caller)
      }
    }
  }
  return null
}

/** Builds a structured postmortem from a completed simulation run. Pure and deterministic. */
export function generatePostmortem(input: PostmortemInput): Postmortem {
  const { result, scenario, services, dependencies, entryServiceId: entryId, slo, clock } = input
  const minutesPerTick = input.minutesPerTick ?? 1
  const start = result.faultStartTick
  const end = result.frames.length - 1
  const window = result.frames.slice(start)
  const minutes = (ticks: number) => ticks * minutesPerTick

  const byId = new Map(services.map((s) => [s.id, s]))
  const nameOf = (id: string) => byId.get(id)?.name ?? id
  const lookup: ServiceLookup = (id) => ({ name: nameOf(id), kind: byId.get(id)?.kind })
  const topology = { services, dependencies }
  const entryBase = byId.get(entryId)
  if (!entryBase) throw new Error(`Unknown entry service "${entryId}"`)

  // --- Impact ------------------------------------------------------------------
  const entryAt = (tick: number) => result.frames[tick].services[entryId]
  const latencies = window.map((f) => f.services[entryId].latencyMs)
  const errors = window.map((f) => f.services[entryId].errorRate)
  const peakLatencyMs = Math.max(...latencies)
  const peakErrorRate = Math.max(...errors)
  const minAvailability = round(100 - peakErrorRate, 2)
  const peakTick = start + latencies.indexOf(peakLatencyMs)

  const failedRequests =
    Math.round(
      window.reduce(
        (sum, f) => sum + input.offeredRps * 60 * minutesPerTick * Math.max(0, f.services[entryId].errorRate - entryBase.errorRate) / 100,
        0,
      ) / 100,
    ) * 100

  const latencyBreachTicks = window.filter((f) => f.services[entryId].latencyMs > slo.latencyMs).map((f) => f.tick)
  const availabilityBreachTicks = window
    .filter((f) => 100 - f.services[entryId].errorRate < slo.availability)
    .map((f) => f.tick)
  const detectionTick = Math.min(latencyBreachTicks[0] ?? Infinity, availabilityBreachTicks[0] ?? Infinity)

  const userImpactTick = result.firstImpactTick[entryId]
  const affected = result.impactOrder
  const affectedNames = affected.map(nameOf)

  // --- Root cause --------------------------------------------------------------
  const rankingAt = (tick: number) => rankRootCauses(topology, result.frames[tick].services)
  const finalRanking = rankingAt(end)
  const top = finalRanking.candidates[0]
  const rootId = top?.serviceId ?? result.rootCauseId
  // First tick from which the final top candidate stayed on top until the end.
  let identifiedTick: number | null = null
  for (let t = end; t >= start; t--) {
    if (rankingAt(t).candidates[0]?.serviceId === rootId) identifiedTick = t
    else break
  }

  const pathIds = propagationPath(rootId, entryId, dependencies, new Set(affected)) ?? affected
  const rootTemplate = templateFor(byId.get(rootId)?.kind)
  const rootName = nameOf(rootId)

  const contributingFactors: string[] = []
  if (pathIds.length >= 3 && userImpactTick !== null) {
    contributingFactors.push(
      `Nothing stopped the degradation along the call path: it travelled ${pathIds.length - 1} hops from ${rootName} to ${nameOf(entryId)} in ${minutes(userImpactTick - start)} minutes.`,
    )
  }
  for (const id of affected) {
    if (id === rootId || pathIds.includes(id)) continue
    const dep = dependencies.find((d) => d.source === id && affected.includes(d.target))
    if (dep) contributingFactors.push(`${nameOf(id)} was also degraded because it ${dep.type === 'writes' ? 'writes to' : 'calls'} ${nameOf(dep.target)}.`)
  }
  for (const d of dependencies) {
    if (d.target !== rootId || d.critical !== false || !affected.includes(d.source)) continue
    const caller = result.frames[end].services[d.source]
    const base = byId.get(d.source)!
    contributingFactors.push(
      `${nameOf(d.source)} falls back when ${rootName} fails, which kept its errors at ${caller.errorRate.toFixed(1)}%, but it still added ${fmtInt(caller.latencyMs - base.latencyMs)} ms while requests waited for timeouts.`,
    )
  }
  const detectionLag =
    userImpactTick !== null && Number.isFinite(detectionTick) ? detectionTick - userImpactTick : 0
  if (detectionLag > 0) {
    contributingFactors.push(
      `Users were affected ${minutes(detectionLag)} minute${detectionLag === 1 ? '' : 's'} before the SLO alert fired.`,
    )
  }
  if (rootTemplate.factor) contributingFactors.push(fill(rootTemplate.factor, { name: rootName }))

  // --- Timeline ----------------------------------------------------------------
  const events: Omit<TimelineEntry, 'time'>[] = [
    { tick: start - 1, kind: 'trigger', text: `Scenario "${scenario.name}" started` },
  ]
  for (const id of affected) {
    const t = result.firstImpactTick[id]!
    if (id === result.rootCauseId) events.push({ tick: t, kind: 'fault', text: `${nameOf(id)} started failing: ${scenario.name.toLowerCase()}` })
    else if (id === entryId) events.push({ tick: t, kind: 'user-impact', text: `${nameOf(id)} degraded; users affected` })
    else events.push({ tick: t, kind: 'degraded', text: `${nameOf(id)} degraded` })
  }
  if (latencyBreachTicks.length) {
    events.push({ tick: latencyBreachTicks[0], kind: 'slo-breach', text: `${nameOf(entryId)} p95 latency above the ${slo.latencyMs} ms SLO` })
  }
  if (availabilityBreachTicks.length) {
    events.push({ tick: availabilityBreachTicks[0], kind: 'slo-breach', text: `${nameOf(entryId)} availability below the ${slo.availability}% target` })
  }
  if (Number.isFinite(detectionTick)) {
    events.push({ tick: detectionTick, kind: 'detection', text: 'SLO alert fired; incident declared' })
  }
  if (identifiedTick !== null) {
    events.push({ tick: identifiedTick, kind: 'identified', text: `Root cause analysis identified ${rootName}` })
  }
  events.push({ tick: peakTick, kind: 'peak', text: `Peak impact: ${nameOf(entryId)} p95 ${fmtInt(peakLatencyMs)} ms` })
  events.push({ tick: end, kind: 'window-end', text: 'Simulation window closed; impact still ongoing' })
  const timeline: TimelineEntry[] = events
    .sort((a, b) => a.tick - b.tick || TIMELINE_ORDER.indexOf(a.kind) - TIMELINE_ORDER.indexOf(b.kind))
    .map((e) => ({ ...e, time: clock(e.tick) }))

  // --- Action items ------------------------------------------------------------
  const actions: Omit<ActionItem, 'id'>[] = []
  const fix = top ? suggestFix(top, lookup) : null
  if (fix) actions.push({ title: fix, type: 'mitigate', priority: 'P1', owner: rootTemplate.owner })
  actions.push({ title: fill(rootTemplate.prevent[0], { name: rootName }), type: 'prevent', priority: 'P1', owner: rootTemplate.owner })
  actions.push({ title: fill(rootTemplate.detect, { name: rootName }), type: 'detect', priority: 'P2', owner: rootTemplate.owner })
  actions.push({ title: fill(rootTemplate.prevent[1], { name: rootName }), type: 'prevent', priority: 'P2', owner: rootTemplate.owner })
  if (pathIds.length >= 3) {
    const caller = nameOf(pathIds[1])
    actions.push({
      title: `Add a circuit breaker and timeout budget on ${caller} calls to ${rootName}`,
      type: 'prevent',
      priority: 'P2',
      owner: templateFor(byId.get(pathIds[1])?.kind).owner,
    })
  }
  if (detectionLag > 0) {
    actions.push({
      title: `Alert on ${nameOf(entryId)} error budget burn rate, not only on SLO breach`,
      type: 'detect',
      priority: 'P2',
      owner: templateFor(byId.get(entryId)?.kind).owner,
    })
  }
  actions.push({ title: `Schedule a recurring failure drill for "${scenario.name}"`, type: 'prevent', priority: 'P3', owner: 'SRE' })
  const actionItems = actions.map((a, i) => ({ id: `AI-${i + 1}`, ...a }))

  // --- Summary -----------------------------------------------------------------
  const timeToUserImpactMin = userImpactTick !== null ? minutes(userImpactTick - start) : null
  const timeToDetectMin = Number.isFinite(detectionTick) ? minutes(detectionTick - start) : null
  const timeToIdentifyMin = identifiedTick !== null ? minutes(identifiedTick - start) : null
  const confidence = Math.round((top?.confidence ?? 0) * 100)

  const sentences = [
    `At ${clock(start)} UTC, ${nameOf(result.rootCauseId)} started failing (${scenario.name.toLowerCase()}).`,
    userImpactTick !== null
      ? `Within ${timeToUserImpactMin} minute${timeToUserImpactMin === 1 ? '' : 's'} the failure reached ${nameOf(entryId)}, and ${affected.length} of ${services.length} services were degraded (${list(affectedNames)}).`
      : `The failure stayed internal: ${nameOf(entryId)} was not affected.`,
    `At peak, ${nameOf(entryId)} p95 latency was ${fmtInt(peakLatencyMs)} ms (baseline ${fmtInt(entryBase.latencyMs)} ms) and availability fell to ${minAvailability.toFixed(2)}% against a ${slo.availability}% target; an estimated ${fmtInt(failedRequests)} requests failed.`,
    top
      ? `Root cause analysis identified ${rootName} with ${confidence}% confidence${
          timeToIdentifyMin === null
            ? ''
            : timeToIdentifyMin === 0
              ? ' within the first minute'
              : ` ${timeToIdentifyMin} minute${timeToIdentifyMin === 1 ? '' : 's'} after the fault started`
        }.`
      : 'Root cause analysis did not find a candidate.',
  ]

  return {
    title: scenario.name.toLowerCase().includes(rootName.toLowerCase()) ? scenario.name : `${scenario.name} in ${rootName}`,
    incidentId: input.incident.id,
    severity: input.incident.severity,
    environment: input.incident.environment,
    date: input.date,
    status: 'Draft',
    summary: sentences.join(' '),
    impact: {
      entryServiceName: nameOf(entryId),
      userImpactStart: userImpactTick !== null ? clock(userImpactTick) : null,
      userImpactMinutes: userImpactTick !== null ? minutes(end - userImpactTick + 1) : 0,
      ongoingAtWindowEnd: entryAt(end).status !== 'healthy',
      baselineLatencyMs: entryBase.latencyMs,
      peakLatencyMs,
      peakErrorRate,
      minAvailability,
      failedRequests,
      sloBreachMinutes: { latency: minutes(latencyBreachTicks.length), availability: minutes(availabilityBreachTicks.length) },
      affectedServices: affectedNames,
      totalServices: services.length,
      timeToUserImpactMin,
      timeToDetectMin,
      timeToIdentifyMin,
    },
    timeline,
    rootCause: {
      serviceId: rootId,
      serviceName: rootName,
      scenarioName: scenario.name,
      whatHappened: scenario.summary,
      analysis: top ? explainCandidate(top, lookup) : 'No candidate found.',
      confidence,
      matchesInjectedFault: rootId === result.rootCauseId,
      propagationPath: pathIds.map(nameOf),
      contributingFactors,
    },
    actionItems,
  }
}
