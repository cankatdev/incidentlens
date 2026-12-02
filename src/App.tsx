import { KpiCards } from './components/KpiCards'
import { MetricChart } from './components/MetricChart'
import { RootCausePanel } from './components/RootCausePanel'
import { ServiceMap } from './components/ServiceMap'
import { TopBar } from './components/TopBar'
import { incidentStartIndex, metrics, timestamps } from './data/mockData'

function App() {
  return (
    <div className="min-h-screen">
      <TopBar />

      <main className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 lg:gap-5">
        <div className="grid gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
          <KpiCards />
          <ServiceMap />
          <RootCausePanel />
        </div>

        <section aria-label="Metrics" className="grid gap-4 md:grid-cols-3 lg:gap-5">
          {metrics.map((metric) => (
            <MetricChart
              key={metric.id}
              metric={metric}
              timestamps={timestamps}
              incidentStartIndex={incidentStartIndex}
            />
          ))}
        </section>
      </main>
    </div>
  )
}

export default App
