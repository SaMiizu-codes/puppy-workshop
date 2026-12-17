import { PROJECT_COLORS, PROJECT_ICONS } from '../../../shared/project-options.js'
import FolderArt from './FolderArt.jsx'
import { FolderDrawing } from './ProjectFolder.jsx'

function Choices({ legend, name, options, value, onPick, renderOption, className = '' }) {
  return (
    <fieldset className="field">
      <legend className="field__label">{legend}</legend>
      <div className={`choices ${className}`.trim()}>
        {options.map((option) => (
          <label key={option.id} className="choice" title={option.label}>
            <input
              type="radio"
              className="visually-hidden"
              name={name}
              value={option.id}
              checked={value === option.id}
              onChange={() => onPick(option.id)}
            />
            {renderOption(option)}
            <span className="visually-hidden">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Pick a pastel colour and an icon, with a live preview of the folder. */
export default function ProjectLookPicker({ name, color, icon, onChange }) {
  return (
    <div className="look">
      <div className={`look__preview tint-${color}`} aria-hidden="true" data-testid="folder-preview">
        <FolderDrawing icon={icon} />
        <span className="look__name">{name.trim() || 'Your project'}</span>
      </div>
      <div className="look__choices">
        <Choices
          legend="Folder color"
          name="project-color"
          options={PROJECT_COLORS}
          value={color}
          onPick={(id) => onChange({ color: id })}
          renderOption={(option) => <span className={`swatch tint-${option.id}`} />}
        />
        <Choices
          legend="Icon"
          name="project-icon"
          className={`tint-${color}`}
          options={PROJECT_ICONS}
          value={icon}
          onPick={(id) => onChange({ icon: id })}
          renderOption={(option) => (
            <svg className="icon-chip" viewBox="-52 -46 104 92" aria-hidden="true">
              <FolderArt icon={option.id} />
            </svg>
          )}
        />
      </div>
    </div>
  )
}
