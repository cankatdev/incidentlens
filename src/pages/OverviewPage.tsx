import { KpiCards } from '../components/KpiCards'
import { MetricCharts } from '../components/MetricCharts'
import { RootCausePanel } from '../components/RootCausePanel'
import { ServiceMap } from '../components/ServiceMap'

export function OverviewPage() {
  return (
    <>
      <div className="grid gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
        <KpiCards />
        <ServiceMap />
        <RootCausePanel />
      </div>
      <MetricCharts />
    </>
  )
}
