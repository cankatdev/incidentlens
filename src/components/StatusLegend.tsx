import { statusOrder, statusStyles } from '../lib/status'

export function StatusLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
      {statusOrder.map((status) => (
        <li key={status} className="flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${statusStyles[status].dot}`} aria-hidden />
          {statusStyles[status].label}
        </li>
      ))}
    </ul>
  )
}
