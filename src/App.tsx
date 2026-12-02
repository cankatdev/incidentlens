import { useEffect } from 'react'
import { TopBar } from './components/TopBar'
import { useRoute } from './lib/router'
import { OverviewPage } from './pages/OverviewPage'
import { PostmortemPage } from './pages/PostmortemPage'
import { ScenariosPage } from './pages/ScenariosPage'
import { SimulationProvider } from './simulation/SimulationContext'

const TITLES = { overview: 'Overview', scenarios: 'Scenarios', postmortem: 'Postmortem' } as const

function Routes() {
  const route = useRoute()

  useEffect(() => {
    document.title = `${TITLES[route]} · IncidentLens`
    window.scrollTo(0, 0)
  }, [route])

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 lg:gap-5">
      {route === 'overview' && <OverviewPage />}
      {route === 'scenarios' && <ScenariosPage />}
      {route === 'postmortem' && <PostmortemPage />}
    </main>
  )
}

function App() {
  return (
    <SimulationProvider>
      <div className="min-h-screen">
        <TopBar />
        <Routes />
      </div>
    </SimulationProvider>
  )
}

export default App
