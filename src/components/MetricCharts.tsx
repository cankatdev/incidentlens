import { useSimulation } from '../simulation/SimulationContext'
import { PRE_TICKS, chartMetrics, timestamps } from '../simulation/config'
import { MetricChart } from './MetricChart'

export function MetricCharts() {
  const { result, tick, phase } = useSimulation()
  const visible = result.frames.slice(0, tick + 1)
  // While idle the axis fits the healthy baseline; once triggered it fits the whole run.
  const domainFrames = phase === 'idle' ? visible : result.frames

  return (
    <section aria-label="Metrics" className="grid gap-4 md:grid-cols-3 lg:gap-5">
      {chartMetrics.map((metric) => (
        <MetricChart
          key={metric.id}
          metric={metric}
          values={visible.map(metric.select)}
          domainValues={domainFrames.map(metric.select)}
          timestamps={timestamps}
          baselineCount={PRE_TICKS}
          incidentStartIndex={phase === 'idle' ? null : result.faultStartTick}
        />
      ))}
    </section>
  )
}
