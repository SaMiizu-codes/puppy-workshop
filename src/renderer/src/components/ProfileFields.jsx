import ThemeToggle from './ThemeToggle.jsx'

export const ACCENTS = [
  ['periwinkle', 'Periwinkle'],
  ['mint', 'Mint'],
  ['rose', 'Rose'],
  ['peach', 'Peach'],
]

/** The three names: the puppy's, what it calls you, and this Workshop's (used by the welcome and by settings). */
export function NameFields({ names, setNames }) {
  const field = (key, label, hint) => (
    <label className="first-launch__field">
      <span>{label}</span>
      <input value={names[key]} maxLength={40} onChange={(event) => setNames((now) => ({ ...now, [key]: event.target.value }))} data-testid={`welcome-${key}`} />
      {hint && <small>{hint}</small>}
    </label>
  )
  return (
    <>
      {field('puppyName', 'Your puppy’s name', 'Code Puppy will answer to it too.')}
      {field('ownerName', 'What should the puppy call you?')}
      {field('workshopName', 'Name of this Workshop')}
    </>
  )
}

/** The accent colour (applied to the page as it is picked) and light or dark. */
export function LookFields({ accent, setAccent }) {
  return (
    <>
      <div className="first-launch__accents" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map(([value, label]) => (
          <label key={value} className={`first-launch__accent first-launch__accent--${value}`}>
            <input
              type="radio"
              name="accent"
              checked={accent === value}
              onChange={() => {
                setAccent(value)
                document.documentElement.dataset.accent = value
              }}
              data-testid={`welcome-accent-${value}`}
            />
            {label}
          </label>
        ))}
      </div>
      <p className="first-launch__hint">Light or dark:</p>
      <ThemeToggle />
    </>
  )
}
