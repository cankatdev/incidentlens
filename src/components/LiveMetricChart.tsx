import { Area, AreaChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ChartMetric } from '../simulation/config'

const HEIGHT = 184
const SERIES = '#338ced'
const ROOT = '#dc3c3d'
const AXIS_TEXT = { fill: '#6a7180', fontSize: 10 }

interface Datum {
  tick: number
  time: string
  value: number
}

interface LiveMetricChartProps {
  metric: ChartMetric
  data: Datum[]
  /** Full x range (first and last tick), so the chart fills in left to right. */
  tickRange: [number, number]
  xTicks: number[]
  formatTick: (tick: number) => string
  yDomain: [number, number]
  /** Number of leading points that form the healthy baseline. */
  baselineCount: number
  /** Tick where the incident starts, or null when there is none. */
  incidentStart: number | null
  /** Shown over the not-yet-simulated part of the chart. */
  pendingHint?: string
}

function formatAxis(v: number) {
  if (Math.abs(v) >= 1000) return `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k`
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function makeFormatter(metric: ChartMetric) {
  return (v: number) =>
    v.toLocaleString('en-US', { minimumFractionDigits: metric.decimals, maximumFractionDigits: metric.decimals }) + metric.unit
}

function Delta({ metric, current, baseline }: { metric: ChartMetric; current: number; baseline: number }) {
  let text: string
  let magnitude: number
  if (metric.deltaMode === 'points') {
    magnitude = current - baseline
    text = `${Math.abs(magnitude).toFixed(Math.abs(magnitude) >= 10 ? 0 : 1)} pts`
    if (Math.abs(magnitude) < 0.1) magnitude = 0
  } else {
    const pct = ((current - baseline) / baseline) * 100
    const ratio = current / baseline
    text = ratio >= 3 ? `${ratio.toFixed(ratio >= 10 ? 0 : 1)}×` : `${Math.abs(pct).toFixed(0)}%`
    magnitude = Math.abs(pct) >= 5 ? pct : 0
  }

  if (magnitude === 0) return <p className="text-xs text-ink-faint">At baseline</p>
  const worse = metric.higherIsWorse ? magnitude > 0 : magnitude < 0
  return (
    <p className={`text-xs tabular-nums ${worse ? 'text-root-ink' : 'text-ink-muted'}`}>
      {magnitude > 0 ? '▲' : '▼'} {text} <span className="text-ink-faint">vs baseline</span>
    </p>
  )
}

export function LiveMetricChart({
  metric,
  data,
  tickRange,
  xTicks,
  formatTick,
  yDomain,
  baselineCount,
  incidentStart,
  pendingHint,
}: LiveMetricChartProps) {
  const fmt = makeFormatter(metric)
  const values = data.map((d) => d.value)
  const current = values[values.length - 1]
  const baselineValues = values.slice(0, baselineCount)
  const baseline = baselineValues.reduce((a, b) => a + b, 0) / baselineValues.length
  const lastTick = data[data.length - 1].tick
  const gradientId = `live-fill-${metric.id}`

  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-panel p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{metric.title}</h3>
          <p className="mt-0.5 truncate text-xs text-ink-faint">{metric.scope}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold text-ink tabular-nums">{fmt(current)}</p>
          <Delta metric={metric} current={current} baseline={baseline} />
        </div>
      </div>

      <div
        className="mt-4 -ml-2"
        role="img"
        aria-label={`${metric.title}, now ${fmt(current)}, baseline ${fmt(baseline)}.`}
      >
        <ResponsiveContainer width="100%" height={HEIGHT}>
          <AreaChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity={0.24} />
                <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#1c212b" />
            <XAxis
              dataKey="tick"
              type="number"
              domain={tickRange}
              ticks={xTicks}
              tickFormatter={formatTick}
              tick={AXIS_TEXT}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              allowDataOverflow
            />
            <YAxis
              domain={yDomain}
              tickCount={5}
              tickFormatter={formatAxis}
              tick={AXIS_TEXT}
              axisLine={false}
              tickLine={false}
              width={44}
              allowDataOverflow
            />

            {pendingHint && lastTick < tickRange[1] && (
              <ReferenceArea
                x1={lastTick}
                x2={tickRange[1]}
                fill="transparent"
                ifOverflow="hidden"
                label={{ value: pendingHint, position: 'center', fill: '#6a7180', fontSize: 11 }}
              />
            )}
            {incidentStart !== null && incidentStart <= lastTick && (
              <ReferenceArea x1={incidentStart} x2={lastTick} fill={ROOT} fillOpacity={0.07} ifOverflow="hidden" />
            )}
            {incidentStart !== null && incidentStart <= lastTick && (
              <ReferenceLine
                x={incidentStart}
                stroke={ROOT}
                strokeOpacity={0.6}
                strokeDasharray="3 3"
                label={{ value: `Incident · ${formatTick(incidentStart)}`, position: 'top', fill: '#9aa1ae', fontSize: 10, offset: 6 }}
              />
            )}
            {metric.threshold && (
              <ReferenceLine
                y={metric.threshold.value}
                stroke="#9aa1ae"
                strokeOpacity={0.55}
                strokeDasharray="4 4"
                ifOverflow="extendDomain"
                label={{
                  value: metric.threshold.label,
                  // Near the top of the plot the label goes under the line, clear of the incident marker.
                  position:
                    (metric.threshold.value - yDomain[0]) / (yDomain[1] - yDomain[0]) > 0.8 ? 'insideTopLeft' : 'insideBottomLeft',
                  fill: '#9aa1ae',
                  fontSize: 10,
                }}
              />
            )}

            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: '#6a7180', strokeOpacity: 0.7 }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as Datum | undefined
                if (!active || !point) return null
                return (
                  <div className="rounded-md border border-line-strong bg-panel-raised px-2.5 py-1.5 text-xs shadow-lg shadow-black/40">
                    <p className="font-mono text-[10px] text-ink-faint">{point.time} UTC</p>
                    <p className="font-medium text-ink tabular-nums">{fmt(point.value)}</p>
                  </div>
                )
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={SERIES}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              baseValue={yDomain[0]}
              isAnimationActive={false}
              activeDot={{ r: 4.5, fill: SERIES, stroke: '#11141a', strokeWidth: 2 }}
              dot={(props: { cx?: number; cy?: number; index?: number }) =>
                props.index === data.length - 1 && props.cx !== undefined && props.cy !== undefined ? (
                  <circle key="now" cx={props.cx} cy={props.cy} r={3.5} fill={SERIES} stroke="#11141a" strokeWidth={2} />
                ) : (
                  <g key={props.index} />
                )
              }
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <table className="sr-only">
        <caption>{metric.title} per minute</caption>
        <thead>
          <tr>
            <th>Time (UTC)</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.tick}>
              <td>{d.time}</td>
              <td>{fmt(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
