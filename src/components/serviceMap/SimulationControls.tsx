import { scenarios } from '../../engine'
import type { ScenarioId } from '../../engine'
import { useSimulation } from '../../simulation/SimulationContext'
import { SIM_TICKS } from '../../simulation/config'

export function SimulationControls() {
  const { scenario, phase, tick, result, selectScenario, trigger, reset } = useSimulation()
  const running = phase === 'running'
  const elapsed = Math.max(0, tick - result.faultStartTick + 1)
  const progress = phase === 'idle' ? 0 : Math.min(1, elapsed / SIM_TICKS)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative">
        <span className="sr-only">Scenario</span>
        <select
          value={scenario.id}
          onChange={(e) => selectScenario(e.target.value as ScenarioId)}
          className="h-8 cursor-pointer appearance-none rounded-lg border border-line-strong bg-panel-raised pr-8 pl-3 text-xs text-ink transition-colors hover:border-ink-faint focus-visible:outline-2 focus-visible:outline-series"
        >
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 12 12" className="pointer-events-none absolute top-1/2 right-2.5 size-3 -translate-y-1/2 text-ink-faint" aria-hidden>
          <path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </label>

      <button
        type="button"
        onClick={trigger}
        disabled={running}
        className="relative inline-flex h-8 items-center gap-1.5 overflow-hidden rounded-lg bg-root px-3 text-xs font-semibold text-white transition-colors hover:bg-[#e54b4c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-root disabled:cursor-default disabled:bg-root/25 disabled:text-root-ink"
      >
        {running && (
          <span
            className="absolute inset-y-0 left-0 bg-root/35 transition-[width] duration-500 ease-linear"
            style={{ width: `${progress * 100}%` }}
            aria-hidden
          />
        )}
        <svg viewBox="0 0 16 16" className="relative size-3.5" aria-hidden>
          <path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" fill="currentColor" />
        </svg>
        <span className="relative">
          {running ? `Simulating · T+${elapsed}` : phase === 'finished' ? 'Trigger again' : 'Trigger incident'}
        </span>
      </button>

      {phase !== 'idle' && (
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-8 items-center rounded-lg border border-line-strong px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-series"
        >
          Reset
        </button>
      )}
    </div>
  )
}
