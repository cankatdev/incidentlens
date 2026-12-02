import { useSyncExternalStore } from 'react'

/** Minimal hash router: #/overview, #/scenarios, #/postmortem. */
export const ROUTES = ['overview', 'scenarios', 'postmortem'] as const
export type Route = (typeof ROUTES)[number]

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split(/[/?]/)[0]
  return (ROUTES as readonly string[]).includes(path) ? (path as Route) : 'overview'
}

export const hrefFor = (route: Route) => `#/${route}`

export function navigate(route: Route) {
  window.location.hash = `/${route}`
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  return useSyncExternalStore(
    subscribe,
    () => parseRoute(window.location.hash),
    () => 'overview',
  )
}
