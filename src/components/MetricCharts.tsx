import { useSimulation } from '../simulation/SimulationContext'
import { PRE_TICKS, TOTAL_TICKS, chartMetrics, clock } from '../simulation/config'
import { LiveMetricChart } from './LiveMetricChart'

const X_TICKS = [0, 10, 20, 30].filter((t) => t <= TOTAL_TICKS)

export function MetricCharts() {
  const { result, tick, phase } = useSimulation()
  const visible = result.frames.slice(0, tick + 1)
  // While idle the axis fits the healthy baseline; once triggered it fits the whole run,
  // so it stays still while the line is drawn.
  const domainFrames = phase === 'idle' ? visible : result.frames

  return (
    <section aria-label="Live metrics" className="grid gap-4 md:grid-cols-3 lg:gap-5">
      {chartMetrics.map((metric) => (
        <LiveMetricChart
          key={metric.id}
          metric={metric}
          data={visible.map((frame) => ({ tick: frame.tick, time: clock(frame.tick), value: metric.select(frame) }))}
          tickRange={[0, TOTAL_TICKS]}
          xTicks={X_TICKS}
          formatTick={clock}
          yDomain={metric.domain(domainFrames.map(metric.select))}
          baselineCount={PRE_TICKS}
          incidentStart={phase === 'idle' ? null : result.faultStartTick}
          pendingHint={phase === 'idle' ? 'Waiting for an incident' : undefined}
        />
      ))}
    </section>
  )
}
