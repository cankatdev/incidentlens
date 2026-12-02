import { KpiCards } from './components/KpiCards'
import { MetricCharts } from './components/MetricCharts'
import { RootCausePanel } from './components/RootCausePanel'
import { ServiceMap } from './components/ServiceMap'
import { TopBar } from './components/TopBar'
import { SimulationProvider } from './simulation/SimulationContext'

function App() {
  return (
    <SimulationProvider>
      <div className="min-h-screen">
        <TopBar />

        <main className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 lg:gap-5">
          <div className="grid gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
            <KpiCards />
            <ServiceMap />
            <RootCausePanel />
          </div>

          <MetricCharts />
        </main>
      </div>
    </SimulationProvider>
  )
}

export default App
