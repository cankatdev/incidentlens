import { useState } from 'react'
import type { PointerEvent } from 'react'
import type { ChartMetric } from '../simulation/config'
import { useElementWidth } from '../lib/useElementWidth'

const HEIGHT = 176
const M = { top: 22, right: 12, bottom: 26, left: 40 }
const SERIES = '#338ced'
const ROOT = '#dc3c3d'

interface MetricChartProps {
  metric: ChartMetric
  /** Values revealed so far (index = tick). */
  values: number[]
  /** Values used for the y-domain, so the axis stays put while values are revealed. */
  domainValues: number[]
  /** Labels for every tick on the x-axis. */
  timestamps: string[]
  /** Number of leading values that form the healthy baseline. */
  baselineCount: number
  /** Tick where the incident starts, or null when there is none. */
  incidentStartIndex: number | null
}

function niceScale(max: number, tickCount = 4) {
  const rough = Math.max(max, 1e-9) / tickCount
  const mag = 10 ** Math.floor(Math.log10(rough))
  const norm = rough / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Number(t.toFixed(6)))
  return { top, ticks }
}

function formatTick(v: number) {
  if (v >= 1000) return `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k`
  return v.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

export function MetricChart({ metric, values, domainValues, timestamps, baselineCount, incidentStartIndex }: MetricChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const { threshold } = metric
  const total = timestamps.length
  const n = values.length
  const fmt = (v: number) =>
    v.toLocaleString('en-US', { minimumFractionDigits: metric.decimals, maximumFractionDigits: metric.decimals }) + metric.unit

  const current = values[n - 1]
  const baseline = values.slice(0, baselineCount).reduce((a, b) => a + b, 0) / Math.min(baselineCount, n)
  const deltaPct = ((current - baseline) / baseline) * 100
  const significant = Math.abs(deltaPct) >= 5
  const worse = significant && (metric.higherIsWorse ? deltaPct > 0 : deltaPct < 0)
  const ratio = current / baseline
  const deltaText = ratio >= 3 ? `${ratio.toFixed(ratio >= 10 ? 0 : 1)}×` : `${Math.abs(deltaPct).toFixed(0)}%`

  const plotW = Math.max(width - M.left - M.right, 0)
  const plotH = HEIGHT - M.top - M.bottom
  const { top, ticks } = niceScale(Math.max(...domainValues, threshold?.value ?? 0) * 1.05)
  const x = (i: number) => M.left + (i / (total - 1)) * plotW
  const y = (v: number) => M.top + plotH - (v / top) * plotH

  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')
  const area = `${line}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`
  const xLabels = [0, Math.round((total - 1) / 3), Math.round(((total - 1) * 2) / 3), total - 1]

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const rel = (e.clientX - rect.left - M.left) / plotW
    setHover(Math.min(n - 1, Math.max(0, Math.round(rel * (total - 1)))))
  }

  const tooltipLeft = hover === null ? 0 : Math.min(Math.max(x(hover), 64), width - 64)

  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-panel p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">{metric.title}</h3>
          <p className="mt-0.5 truncate text-xs text-ink-faint">{metric.scope}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold text-ink tabular-nums">{fmt(current)}</p>
          <p className={`text-xs tabular-nums ${worse ? 'text-root-ink' : 'text-ink-muted'}`}>
            {significant ? (
              <>
                {deltaPct >= 0 ? '▲' : '▼'} {deltaText} <span className="text-ink-faint">vs baseline</span>
              </>
            ) : (
              <span className="text-ink-faint">At baseline</span>
            )}
          </p>
        </div>
      </div>

      <div ref={ref} className="relative mt-4">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${metric.title}, ${timestamps[0]} to ${timestamps[n - 1]}. Now ${fmt(current)}, baseline ${fmt(baseline)}.`}
          >
            <defs>
              <linearGradient id={`fill-${metric.id}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={SERIES} stopOpacity={0.22} />
                <stop offset="100%" stopColor={SERIES} stopOpacity={0} />
              </linearGradient>
            </defs>

            {incidentStartIndex !== null && incidentStartIndex < n && (
              <g>
                <rect
                  x={x(incidentStartIndex)}
                  y={M.top}
                  width={x(n - 1) - x(incidentStartIndex)}
                  height={plotH}
                  fill={ROOT}
                  opacity={0.06}
                />
                <line
                  x1={x(incidentStartIndex)}
                  x2={x(incidentStartIndex)}
                  y1={M.top - 6}
                  y2={M.top + plotH}
                  stroke={ROOT}
                  strokeOpacity={0.6}
                  strokeDasharray="3 3"
                />
                <text x={x(incidentStartIndex) + 6} y={M.top - 8} className="fill-ink-muted text-[10px]">
                  Incident · {timestamps[incidentStartIndex]}
                </text>
              </g>
            )}

            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} stroke="#1c212b" />
                <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-faint text-[10px] tabular-nums">
                  {formatTick(t)}
                </text>
              </g>
            ))}

            {xLabels.map((i) => (
              <text
                key={i}
                x={x(i)}
                y={HEIGHT - 6}
                textAnchor={i === 0 ? 'start' : i === total - 1 ? 'end' : 'middle'}
                className="fill-ink-faint text-[10px] tabular-nums"
              >
                {timestamps[i]}
              </text>
            ))}

            {threshold && (
              <g>
                <line
                  x1={M.left}
                  x2={M.left + plotW}
                  y1={y(threshold.value)}
                  y2={y(threshold.value)}
                  stroke="#9aa1ae"
                  strokeOpacity={0.55}
                  strokeDasharray="4 4"
                />
                <text x={M.left + 4} y={y(threshold.value) - 5} className="fill-ink-muted text-[10px]">
                  {threshold.label}
                </text>
              </g>
            )}

            <path d={area} fill={`url(#fill-${metric.id})`} />
            <path d={line} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {/* "Now" marker at the latest value */}
            <circle cx={x(n - 1)} cy={y(current)} r={3.5} fill={SERIES} stroke="#11141a" strokeWidth={2} />

            {hover !== null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + plotH} stroke="#6a7180" strokeOpacity={0.7} />
                <circle cx={x(hover)} cy={y(values[hover])} r={4.5} fill={SERIES} stroke="#11141a" strokeWidth={2} />
              </g>
            )}
            <rect
              x={0}
              y={0}
              width={width}
              height={HEIGHT}
              fill="transparent"
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}

        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border border-line-strong bg-panel-raised px-2.5 py-1.5 text-xs shadow-lg shadow-black/40"
            style={{ left: tooltipLeft }}
          >
            <p className="font-mono text-[10px] text-ink-faint">{timestamps[hover]} UTC</p>
            <p className="font-medium text-ink tabular-nums">{fmt(values[hover])}</p>
          </div>
        )}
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
          {values.map((v, i) => (
            <tr key={timestamps[i]}>
              <td>{timestamps[i]}</td>
              <td>{fmt(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
