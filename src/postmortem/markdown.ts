import type { Postmortem } from './generate'

const escapeCell = (s: string) => s.replace(/\|/g, '\\|')

/** Renders a postmortem as Markdown for copying into a doc or ticket. */
export function postmortemToMarkdown(pm: Postmortem): string {
  const i = pm.impact
  const rc = pm.rootCause
  const lines = [
    `# Postmortem: ${pm.title}`,
    '',
    `**Incident:** ${pm.incidentId} · **Severity:** ${pm.severity} · **Date:** ${pm.date} · **Environment:** ${pm.environment} · **Status:** ${pm.status}`,
    '',
    '## Summary',
    '',
    pm.summary,
    '',
    '## Impact',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| User impact started | ${i.userImpactStart ? `${i.userImpactStart} UTC` : 'None'} |`,
    `| Duration of user impact | ${i.userImpactMinutes} min${i.ongoingAtWindowEnd ? ' (ongoing at end of window)' : ''} |`,
    `| Peak ${i.entryServiceName} p95 latency | ${i.peakLatencyMs.toLocaleString('en-US')} ms (baseline ${i.baselineLatencyMs} ms) |`,
    `| Lowest availability | ${i.minAvailability.toFixed(2)}% |`,
    `| Peak error rate | ${i.peakErrorRate.toFixed(2)}% |`,
    `| Estimated failed requests | ${i.failedRequests.toLocaleString('en-US')} |`,
    `| Minutes over latency SLO | ${i.sloBreachMinutes.latency} |`,
    `| Minutes below availability target | ${i.sloBreachMinutes.availability} |`,
    `| Services affected | ${i.affectedServices.length} of ${i.totalServices} (${i.affectedServices.join(', ')}) |`,
    `| Time to user impact / detection / root cause | ${[i.timeToUserImpactMin, i.timeToDetectMin, i.timeToIdentifyMin].map((v) => (v === null ? '—' : `${v} min`)).join(' / ')} |`,
    '',
    '## Timeline (UTC)',
    '',
    '| Time | Event |',
    '| --- | --- |',
    ...pm.timeline.map((e) => `| ${e.time} | ${escapeCell(e.text)} |`),
    '',
    '## Root cause',
    '',
    `**${rc.serviceName}**: ${rc.scenarioName} (${rc.confidence}% confidence${rc.matchesInjectedFault ? ', matches the injected fault' : ''})`,
    '',
    rc.whatHappened,
    '',
    rc.analysis,
    '',
    `**Propagation path:** ${rc.propagationPath.join(' → ')}`,
    '',
    '### Contributing factors',
    '',
    ...rc.contributingFactors.map((f) => `- ${f}`),
    '',
    '## Action items',
    '',
    '| ID | Priority | Type | Action | Owner |',
    '| --- | --- | --- | --- | --- |',
    ...pm.actionItems.map((a) => `| ${a.id} | ${a.priority} | ${a.type} | ${escapeCell(a.title)} | ${a.owner} |`),
    '',
  ]
  return lines.join('\n')
}
