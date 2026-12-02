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
    <main id="content" tabIndex={-1} className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 outline-none sm:px-6 sm:py-6">
      {/* Keyed by route so each page fades in on navigation. */}
      <div key={route} className="page-enter flex flex-col gap-4 lg:gap-5">
        {route === 'overview' && <OverviewPage />}
        {route === 'scenarios' && <ScenariosPage />}
        {route === 'postmortem' && <PostmortemPage />}
      </div>
    </main>
  )
}

function App() {
  return (
    <SimulationProvider>
      <div className="flex min-h-screen flex-col">
        <a
          href="#content"
          onClick={(e) => {
            // Hash links drive the router, so move focus instead of changing the URL.
            e.preventDefault()
            document.getElementById('content')?.focus()
          }}
          className="sr-only z-30 rounded-md bg-panel-raised px-3 py-2 text-sm text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <TopBar />
        <Routes />
        <footer className="border-t border-line px-4 py-4 text-center text-xs text-ink-faint sm:px-6">
          IncidentLens · All services, metrics and incidents are simulated in your browser. No real systems are monitored.
        </footer>
      </div>
    </SimulationProvider>
  )
}

export default App
