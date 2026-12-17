// Tiny hand-drawn the puppy. `mood` changes the eyes: happy | thinking | sleepy | worried.
const EYES = {
  happy: (
    <>
      <path d="M33 47 q5 -6 10 0" />
      <path d="M57 47 q5 -6 10 0" />
    </>
  ),
  thinking: (
    <>
      <circle cx="38" cy="46" r="4" className="puppy-face__pupil" />
      <circle cx="62" cy="43" r="4" className="puppy-face__pupil" />
    </>
  ),
  sleepy: (
    <>
      <path d="M33 47 h10" />
      <path d="M57 47 h10" />
    </>
  ),
  worried: (
    <>
      <circle cx="38" cy="48" r="4" className="puppy-face__pupil" />
      <circle cx="62" cy="48" r="4" className="puppy-face__pupil" />
      <path d="M32 38 l10 4" />
      <path d="M68 38 l-10 4" />
    </>
  ),
}

export default function PuppyFace({ mood = 'happy', size = 64 }) {
  return (
    <svg className={`puppy-face puppy-face--${mood}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <ellipse cx="18" cy="42" rx="12" ry="22" className="puppy-face__ear" transform="rotate(18 18 42)" />
      <ellipse cx="82" cy="42" rx="12" ry="22" className="puppy-face__ear" transform="rotate(-18 82 42)" />
      <circle cx="50" cy="52" r="34" className="puppy-face__head" />
      <ellipse cx="50" cy="66" rx="17" ry="13" className="puppy-face__muzzle" />
      <path d="M24 79 Q50 92 76 79 Q68 97 50 100 Q32 97 24 79 Z" className="puppy-face__bandana" />
      <g className="puppy-face__dots">
        <circle cx="40" cy="91" r="2.2" />
        <circle cx="51" cy="94" r="2.2" />
        <circle cx="61" cy="90" r="2.2" />
      </g>
      <g className="puppy-face__lines">{EYES[mood] ?? EYES.happy}</g>
      <ellipse cx="50" cy="60" rx="6" ry="4.5" className="puppy-face__nose" />
      <path d="M44 70 q6 5 12 0" className="puppy-face__lines" />
    </svg>
  )
}
