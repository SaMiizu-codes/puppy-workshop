// Purely decorative bits of the workshop room. Everything is aria-hidden.
import { Sparkle } from './FolderArt.jsx'
import PawPrint from './PawPrint.jsx'

const FLAG_COLORS = ['peri', 'peach', 'mint', 'lavender', 'honey', 'powder']
// The garland is strung BETWEEN the two header badges (it sits in the header
// row), so flags can never cover them. Two swags of string: quadratic curves
// (start, dip, end) in a 700x72 drawing that scales with the space available.
const SWAGS = [
  [[0, 4], [175, 40], [350, 6]],
  [[350, 6], [525, 40], [700, 4]],
]
const FLAGS_PER_SWAG = 5

function pointOnCurve([p0, p1, p2], t) {
  const at = (i) => (1 - t) ** 2 * p0[i] + 2 * (1 - t) * t * p1[i] + t ** 2 * p2[i]
  const slope = (i) => 2 * (1 - t) * (p1[i] - p0[i]) + 2 * t * (p2[i] - p1[i])
  return { x: at(0), y: at(1), angle: (Math.atan2(slope(1), slope(0)) * 180) / Math.PI }
}

const FLAGS = SWAGS.flatMap((swag, s) =>
  Array.from({ length: FLAGS_PER_SWAG }, (_, i) => ({
    ...pointOnCurve(swag, (i + 0.5) / FLAGS_PER_SWAG),
    color: FLAG_COLORS[(s * FLAGS_PER_SWAG + i) % FLAG_COLORS.length],
  })),
)

export function Bunting() {
  return (
    <svg className="bunting" viewBox="0 0 700 72" aria-hidden="true">
      {SWAGS.map(([a, b, c]) => (
        <path key={a[0]} className="bunting__string" d={`M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`} />
      ))}
      {FLAGS.map(({ x, y, angle, color }) => (
        <path
          key={`${x}-${y}`}
          className={`bunting__flag bunting__flag--${color}`}
          d="M-15 0 H15 L0 30 Z"
          transform={`translate(${x} ${y}) rotate(${angle})`}
        />
      ))}
    </svg>
  )
}

// Twinkling stars on the wall, in the open space beside the puppy's hello.
const STARS = [
  { left: 8, top: 24, size: 26, delay: 0 },
  { left: 16, top: 33, size: 17, delay: 1.1 },
  { left: 84, top: 21, size: 20, delay: 0.6 },
  { left: 91, top: 31, size: 28, delay: 1.7 },
]

export function WallStars() {
  return STARS.map(({ left, top, size, delay }) => (
    <svg
      key={`${left}-${top}`}
      className="wall-star"
      viewBox="-12 -12 24 24"
      style={{ left: `${left}%`, top: `${top}%`, width: size, animationDelay: `${delay}s` }}
      aria-hidden="true"
    >
      <Sparkle x={0} y={0} size={10} />
    </svg>
  ))
}

// Paw prints walk across the floor only, in the corners clear of the footer note.
const PAWS = [
  { left: 2, bottom: 14, rotate: 70 },
  { left: 6, bottom: 34, rotate: 60 },
  { left: 10, bottom: 12, rotate: 75 },
  { left: 14, bottom: 32, rotate: 65 },
  { left: 85, bottom: 30, rotate: -65 },
  { left: 89, bottom: 12, rotate: -75 },
  { left: 93, bottom: 32, rotate: -60 },
]

export function Floor() {
  return (
    <div className="floor" aria-hidden="true">
      {PAWS.map(({ left, bottom, rotate }) => (
        <PawPrint
          key={`${left}-${bottom}`}
          className="floor__paw"
          style={{ left: `${left}%`, bottom, transform: `rotate(${rotate}deg)` }}
        />
      ))}
    </div>
  )
}
