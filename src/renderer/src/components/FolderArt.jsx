// The little picture on the front of each folder, drawn around (0, 0)
// within roughly 50 units each way. Icon ids live in shared/project-options.js.

/** A four-point cartoon sparkle centred on (x, y). */
export function Sparkle({ x, y, size = 8, className = 'art-sparkle' }) {
  const s = size
  const d = `M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z`
  return <path d={d} className={className} />
}

function starPath(outer, inner, points = 5) {
  const corners = Array.from({ length: points * 2 }, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner
    const angle = (Math.PI * i) / points - Math.PI / 2
    return `${(radius * Math.cos(angle)).toFixed(1)} ${(radius * Math.sin(angle)).toFixed(1)}`
  })
  return `M${corners.join(' L')} Z`
}
const STAR = starPath(30, 14)

function StarArt() {
  return (
    <>
      <path className="art-line art-butter" d={STAR} transform="translate(0 2) rotate(-8)" />
      <circle className="art-cheek" cx="-7" cy="6" r="2.5" />
      <circle className="art-cheek" cx="7" cy="6" r="2.5" />
      <Sparkle x={-40} y={-20} size={7} />
      <Sparkle x={38} y={14} size={6} />
    </>
  )
}

function HeartArt() {
  return (
    <>
      <path className="art-line art-cherry" d="M0 24 C-38 0 -28 -32 0 -14 C28 -32 38 0 0 24 Z" />
      <path className="art-gleam" d="M-17 -12 q-6 4 -5 11" />
      <Sparkle x={-40} y={-24} size={6} />
      <Sparkle x={38} y={-22} size={8} />
    </>
  )
}

function PawArt() {
  const toes = [
    [-19, -8],
    [-7, -20],
    [7, -20],
    [19, -8],
  ]
  return (
    <>
      <ellipse className="art-line art-fur" cx="0" cy="10" rx="16" ry="13" />
      {toes.map(([x, y]) => (
        <ellipse key={x} className="art-line art-fur" cx={x} cy={y} rx="6.5" ry="8" />
      ))}
      <Sparkle x={38} y={-22} size={7} />
    </>
  )
}

function MoonArt() {
  return (
    <>
      {/* Outer half-circle, then a wider (r=36) inner curve: a crescent about 15 units thick.
          The inner radius must be at least 28, or SVG stretches it to 28 and the moon vanishes. */}
      <path className="art-line art-butter" d="M14 -28 A28 28 0 0 0 14 28 A36 36 0 0 1 14 -28 Z" />
      <Sparkle x={26} y={-14} size={8} />
      <Sparkle x={36} y={14} size={5} />
      <Sparkle x={-40} y={-26} size={5} />
    </>
  )
}

function ChefArt() {
  return (
    <>
      {/* chef's hat */}
      <path
        className="art-line art-white"
        d="M-24 4 C-40 2 -40 -24 -20 -22 C-16 -40 16 -40 20 -22 C40 -24 40 2 24 4 Z"
      />
      <rect className="art-line art-white" x="-22" y="2" width="44" height="18" rx="5" />
      <path className="art-heart" d="M0 16 C-9 10 -9 4 -4 4 C-2 4 0 6 0 7 C0 6 2 4 4 4 C9 4 9 10 0 16 Z" />
      {/* cherries */}
      <path className="art-stem" d="M36 2 Q40 -12 48 -16 M46 6 Q46 -8 48 -16" />
      <circle className="art-line art-cherry" cx="35" cy="8" r="6.5" />
      <circle className="art-line art-cherry" cx="47" cy="11" r="6.5" />
      <Sparkle x={-42} y={-22} size={7} />
      <Sparkle x={40} y={-30} size={5} />
    </>
  )
}

function BloomArt() {
  const petals = [0, 72, 144, 216, 288]
  return (
    <>
      {/* leafy stem */}
      <path className="art-stem" d="M0 0 Q2 12 0 20" />
      <path className="art-line art-leaf" d="M1 14 C12 4 22 8 24 10 C18 16 10 18 1 14 Z" />
      {/* flower */}
      {petals.map((angle) => (
        <ellipse
          key={angle}
          className="art-line art-petal"
          cx="0"
          cy="-22"
          rx="8"
          ry="12"
          transform={`rotate(${angle} 0 -10)`}
        />
      ))}
      <circle className="art-line art-sun" cx="0" cy="-10" r="7" />
      {/* a dewdrop and a little tide */}
      <path className="art-line art-dew" d="M-38 -30 Q-29 -17 -38 -12 Q-47 -17 -38 -30 Z" />
      <path className="art-wave" d="M-50 26 q12 -9 25 0 t25 0 t25 0 t25 0" />
      <Sparkle x={38} y={-28} size={6} />
    </>
  )
}

function NewProjectArt() {
  return (
    <>
      <circle className="art-line art-white art-dashed" cx="0" cy="-2" r="26" />
      <path className="art-plus" d="M0 -14 V10 M-12 -2 H12" />
      <Sparkle x={-40} y={-24} size={7} />
      <Sparkle x={38} y={-28} size={5} />
      <Sparkle x={42} y={18} size={6} />
    </>
  )
}

const ART = {
  star: StarArt,
  heart: HeartArt,
  paw: PawArt,
  moon: MoonArt,
  chef: ChefArt,
  bloom: BloomArt,
  new: NewProjectArt,
}

export default function FolderArt({ icon }) {
  const Art = ART[icon] ?? StarArt
  return <Art />
}
