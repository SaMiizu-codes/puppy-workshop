import { useProfile } from '../profile.js'

// The Workshop's name badge (from the profile). Segoe UI's bold apostrophe
// looks like an accent mark (´), so an apostrophe alone is set in Georgia,
// whose curly apostrophe is a clear little comma shape.
export default function Brand({ className = '' }) {
  const { workshopName } = useProfile()
  const parts = workshopName.split(/(['\u2019])/)
  return (
    <span className={`brand ${className}`.trim()} data-testid="brand">
      {parts.map((part, index) =>
        part === "'" || part === '\u2019' ? (
          <span key={index} className="brand__apostrophe">
            ’
          </span>
        ) : (
          part
        ),
      )}
    </span>
  )
}
