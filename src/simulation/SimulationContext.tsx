import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { getScenario, simulate } from '../engine'
import type { Scenario, ScenarioId, SimulationFrame, SimulationResult } from '../engine'
import { serviceGraph } from '../data/serviceGraph'
import { FAULT_START_TICK, NOISE, PRE_TICKS, SEED, TICK_MS, TOTAL_TICKS } from './config'

export type Phase = 'idle' | 'running' | 'finished'

/** A run that played to the end; kept for the postmortem until the next run completes. */
export interface CompletedRun {
  scenario: Scenario
  result: SimulationResult
  completedAt: Date
}

export interface SimulationState {
  scenario: Scenario
  result: SimulationResult
  phase: Phase
  /** Current tick: PRE_TICKS while idle, advancing to TOTAL_TICKS during playback. */
  tick: number
  frame: SimulationFrame
  /** True once any service is degraded at the current tick. */
  incidentActive: boolean
  completedRun: CompletedRun | null
  selectScenario: (id: ScenarioId) => void
  /** Selects a scenario and starts it immediately. */
  run: (id: ScenarioId) => void
  trigger: () => void
  reset: () => void
}

const SimulationContext = createContext<SimulationState | null>(null)

export function SimulationProvider({ children }: { children: ReactNode }) {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('db-pool-exhausted')
  const [phase, setPhase] = useState<Phase>('idle')
  const [tick, setTick] = useState(PRE_TICKS)
  const [completedRun, setCompletedRun] = useState<CompletedRun | null>(null)

  const scenario = useMemo(() => getScenario(scenarioId), [scenarioId])
  const result = useMemo(
    () =>
      simulate(serviceGraph, scenario, {
        ticks: TOTAL_TICKS,
        faultStartTick: FAULT_START_TICK,
        noise: NOISE,
        seed: SEED,
      }),
    [scenario],
  )

  // Advance one tick at a time while running.
  useEffect(() => {
    if (phase !== 'running') return
    const id = window.setTimeout(() => {
      const next = tick + 1
      setTick(next)
      if (next >= TOTAL_TICKS) {
        setPhase('finished')
        setCompletedRun({ scenario, result, completedAt: new Date() })
      }
    }, TICK_MS)
    return () => window.clearTimeout(id)
  }, [phase, tick, scenario, result])

  const reset = useCallback(() => {
    setPhase('idle')
    setTick(PRE_TICKS)
  }, [])

  const trigger = useCallback(() => {
    setTick(PRE_TICKS)
    setPhase('running')
  }, [])

  const selectScenario = useCallback(
    (id: ScenarioId) => {
      setScenarioId(id)
      reset()
    },
    [reset],
  )

  const run = useCallback((id: ScenarioId) => {
    setScenarioId(id)
    setTick(PRE_TICKS)
    setPhase('running')
  }, [])

  const frame = result.frames[tick]
  const incidentActive = Object.values(frame.services).some((s) => s.status !== 'healthy')

  const value = useMemo<SimulationState>(
    () => ({ scenario, result, phase, tick, frame, incidentActive, completedRun, selectScenario, run, trigger, reset }),
    [scenario, result, phase, tick, frame, incidentActive, completedRun, selectScenario, run, trigger, reset],
  )

  return <SimulationContext.Provider value={value}>{children}</SimulationContext.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useSimulation(): SimulationState {
  const ctx = useContext(SimulationContext)
  if (!ctx) throw new Error('useSimulation must be used inside <SimulationProvider>')
  return ctx
}
