export default function PawPrint({ className, style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 40 40" aria-hidden="true" data-testid="paw-print">
      <ellipse cx="20" cy="27" rx="9" ry="7.5" />
      <ellipse cx="8.5" cy="17" rx="4" ry="5" />
      <ellipse cx="16" cy="10" rx="4" ry="5" />
      <ellipse cx="24" cy="10" rx="4" ry="5" />
      <ellipse cx="31.5" cy="17" rx="4" ry="5" />
    </svg>
  )
}
