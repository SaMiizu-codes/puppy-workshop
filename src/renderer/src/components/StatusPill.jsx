import { statusInfo } from '../status.js'

export default function StatusPill({ status }) {
  return (
    <span className={`status-pill status-pill--${status}`} data-testid="status">
      {statusInfo(status).label}
    </span>
  )
}
