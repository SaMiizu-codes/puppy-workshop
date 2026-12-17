import FolderArt, { Sparkle } from './FolderArt.jsx'

// The folder's flat bottom edge sits at y=195 of the 260x214 drawing; the
// shelf in home.css lines up with that number, so keep them in sync.
const BACK =
  'M26 46 a14 14 0 0 1 14 -14 h52 a14 14 0 0 1 11 5 l12 14 h107 a14 14 0 0 1 14 14 v116 a14 14 0 0 1 -14 14 h-182 a14 14 0 0 1 -14 -14 z'
const FRONT = 'M18 94 a14 14 0 0 1 14 -14 h196 a14 14 0 0 1 14 14 l-9 88 a14 14 0 0 1 -14 13 h-178 a14 14 0 0 1 -14 -13 z'

/** The hand-drawn folder itself. Its colour comes from the surrounding `tint-*` class. */
export function FolderDrawing({ icon }) {
  return (
    <svg className="folder-art" viewBox="0 0 260 214" aria-hidden="true">
      <ellipse className="folder-art__shadow" cx="130" cy="196" rx="104" ry="7" />
      <g className="folder-art__body">
        <path className="folder-art__back" d={BACK} />
        <g className="folder-art__papers">
          <rect className="folder-art__paper" x="50" y="50" width="148" height="104" rx="8" transform="rotate(-5 124 102)" />
          <rect className="folder-art__paper folder-art__paper--front" x="64" y="44" width="148" height="104" rx="8" transform="rotate(4 138 96)" />
          <path className="folder-art__scribble" d="M84 62 h70 M84 76 h96 M84 90 h56" transform="rotate(4 138 96)" />
        </g>
        <g className="folder-art__front">
          <path className="folder-art__flap" d={FRONT} />
          <path className="folder-art__shine" d="M36 92 h60" />
          <g transform="translate(130 140)">
            <FolderArt icon={icon} />
          </g>
        </g>
      </g>
      <g className="folder-art__magic">
        <Sparkle x={34} y={40} size={9} />
        <Sparkle x={226} y={30} size={11} />
        <Sparkle x={130} y={8} size={7} />
      </g>
    </svg>
  )
}

/**
 * One oversized folder resting on the shelf, with its name card hanging
 * below. `dashed` draws it as an outline (the New Project folder);
 * `arrived` plays a little hop for a project that was just added.
 */
export default function ProjectFolder({ name, tagline, color, icon, dashed, arrived, missing = false, hint, onOpen }) {
  const classes = ['folder', `tint-${color}`, dashed && 'folder--dashed', arrived && 'folder--arrived', missing && 'folder--missing']
  return (
    <button
      type="button"
      className={classes.filter(Boolean).join(' ')}
      onClick={onOpen}
      disabled={missing}
      title={hint}
      aria-label={missing ? `${name} (folder not found)` : `Open ${name}`}
      data-testid="project-folder"
    >
      <FolderDrawing icon={icon} />
      <span className="folder__tag">
        <span className="folder__name">{name}</span>
        <span className="folder__tagline">{missing ? 'Folder not found' : tagline}</span>
      </span>
    </button>
  )
}
