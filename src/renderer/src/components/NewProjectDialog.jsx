import { Fragment, useEffect, useRef, useState } from 'react'
import { MAX_PROJECT_NAME_CHARS } from '../../../shared/project-options.js'
import ProjectLookPicker from './ProjectLookPicker.jsx'
import { FolderDrawing } from './ProjectFolder.jsx'
import PuppyFace from './PuppyFace.jsx'
import { useProfile } from '../profile.js'

// Words for each kind of project, so the form itself stays one piece of code.
const MODES = Object.freeze({
  create: {
    title: 'Start a brand-new project',
    subtitle: 'The Workshop will make a fresh, empty folder for it.',
    nameLabel: 'What’s it called?',
    folderLabel: 'Where should it live?',
    noFolder: 'No spot chosen yet',
    submit: 'Next',
  },
  existing: {
    title: 'Add a project you already have',
    subtitle: 'It goes on your shelf just as it is. Nothing inside it changes.',
    nameLabel: 'What should we call it?',
    folderLabel: 'Which folder is it?',
    noFolder: 'No folder chosen yet',
    submit: 'Add to my shelf',
  },
})
const CHOOSE = { title: 'Let’s add a project!', subtitle: 'Start something fresh, or bring in one you already have.' }
const CONFIRM = { title: 'Ready to make your folder?', subtitle: 'Just checking before creating anything.' }
const START_LOOK = { color: 'blue', icon: 'star' }

/** A folder path that may wrap only after a backslash, never mid-word. */
function PathText({ path }) {
  const parts = path.split('\\')
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && (
        <>
          \<wbr />
        </>
      )}
    </Fragment>
  ))
}

function ChooseStep({ onPick }) {
  return (
    <div className="choice-cards">
      <button type="button" className="choice-card tint-blue" onClick={() => onPick('create')}>
        <FolderDrawing icon="new" />
        <span className="choice-card__title">Start a brand-new project</span>
        <span className="choice-card__text">The Workshop makes a fresh, empty folder for it.</span>
      </button>
      <button type="button" className="choice-card tint-butter" onClick={() => onPick('existing')}>
        <FolderDrawing icon="paw" />
        <span className="choice-card__title">Add a project I already have</span>
        <span className="choice-card__text">Put one of your folders on the shelf. Nothing inside it changes.</span>
      </button>
    </div>
  )
}

/**
 * The New Project window. Creating a project takes two clicks on purpose:
 * "Next" only checks everything, and the folder is made only after "Yes, create it".
 */
export default function NewProjectDialog({ onClose, onAdded }) {
  const [mode, setMode] = useState(null) // null while choosing, then 'create' | 'existing'
  const [plannedFolder, setPlannedFolder] = useState(null) // set = waiting for a yes
  const [form, setForm] = useState({ name: '', folder: '', ...START_LOOK })
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const dialog = useRef(null)
  const { projectsFolder } = useProfile()

  const step = mode === null ? 'choose' : plannedFolder ? 'confirm' : 'form'
  const words = step === 'choose' ? CHOOSE : step === 'confirm' ? CONFIRM : MODES[mode]
  const details = {
    name: form.name,
    color: form.color,
    icon: form.icon,
    [mode === 'create' ? 'parent' : 'folder']: form.folder,
  }

  // A new project starts in the default projects folder, if she chose one (she can still pick another place).
  useEffect(() => {
    if (mode === 'create' && projectsFolder) setForm((current) => (current.folder ? current : { ...current, folder: projectsFolder }))
  }, [mode, projectsFolder])

  useEffect(() => {
    dialog.current?.querySelector('input:not(.visually-hidden), .choice-card, .confirm button')?.focus()
  }, [step])

  useEffect(() => {
    const onKeyDown = (event) => event.key === 'Escape' && !working && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [working, onClose])

  const update = (changes) => {
    setForm((current) => ({ ...current, ...changes }))
    setError('')
  }

  const run = async (action) => {
    setWorking(true)
    setError('')
    try {
      await action()
    } finally {
      setWorking(false)
    }
  }

  const chooseFolder = () =>
    run(async () => {
      const picked = await window.workshop.pickFolder(mode)
      if (!picked) return
      setForm((current) => ({
        ...current,
        folder: picked.folder,
        name: mode === 'existing' && !current.name.trim() ? picked.name : current.name,
      }))
    })

  const submit = (event) => {
    event.preventDefault()
    run(async () => {
      if (mode === 'create') {
        const plan = await window.workshop.planProject(details)
        plan.ok ? setPlannedFolder(plan.folder) : setError(plan.message)
      } else {
        const result = await window.workshop.addProject(details)
        result.ok ? onAdded(result.project) : setError(result.message)
      }
    })
  }

  const create = () =>
    run(async () => {
      const result = await window.workshop.createProject(details)
      if (result.ok) return onAdded(result.project)
      setPlannedFolder(null)
      setError(result.message)
    })

  const backToChoices = () => {
    setMode(null)
    setError('')
  }

  const nameField = (
    <label className="field" key="name">
      <span className="field__label">{words.nameLabel}</span>
      <input
        className="field__input"
        value={form.name}
        maxLength={MAX_PROJECT_NAME_CHARS}
        placeholder={mode === 'create' ? 'Cookie Jar' : ''}
        onChange={(event) => update({ name: event.target.value })}
      />
    </label>
  )

  const folderField = (
    <div className="field field--wide" key="folder">
      <span className="field__label">{words.folderLabel}</span>
      <div className="folder-choice">
        <span className={`folder-choice__path${form.folder ? '' : ' folder-choice__path--empty'}`} data-testid="chosen-folder">
          {form.folder ? <PathText path={form.folder} /> : words.noFolder}
        </span>
        <button type="button" className="button button--ghost" onClick={chooseFolder} disabled={working}>
          {form.folder ? 'Change…' : 'Choose…'}
        </button>
      </div>
      {mode === 'create' && form.folder && form.name.trim() && (
        <span className="field__hint">A folder named “{form.name.trim()}” will be created in this spot.</span>
      )}
    </div>
  )

  return (
    <div className="modal-backdrop">
      <div
        ref={dialog}
        className="modal workshop-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-title"
        data-testid="new-project-dialog"
      >
        <header className="workshop-dialog__header">
          <PuppyFace mood={working ? 'thinking' : 'happy'} size={58} />
          <div>
            <h2 id="new-project-title" className="modal__title">
              {words.title}
            </h2>
            <p className="workshop-dialog__subtitle">{words.subtitle}</p>
          </div>
          <button type="button" className="dialog-close" aria-label="Close" onClick={onClose} disabled={working}>
            ×
          </button>
        </header>

        {step === 'choose' && <ChooseStep onPick={setMode} />}

        {step === 'form' && (
          <form className="project-form" onSubmit={submit}>
            <div className="project-form__fields">
              {mode === 'create' ? [nameField, folderField] : [folderField, nameField]}
            </div>
            <ProjectLookPicker name={form.name} color={form.color} icon={form.icon} onChange={update} />
            {error && (
              <p className="dialog-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal__actions">
              <button type="button" className="button button--ghost" onClick={backToChoices} disabled={working}>
                Back
              </button>
              <button type="submit" className="button button--send" disabled={working || !form.name.trim() || !form.folder}>
                {words.submit}
              </button>
            </div>
          </form>
        )}

        {step === 'confirm' && (
          <div className="confirm">
            <p className="confirm__text">The Workshop will create this new, empty folder:</p>
            <p className="confirm__path" data-testid="planned-folder">
              <PathText path={plannedFolder} />
            </p>
            <p className="confirm__text">Nothing else on your computer will change.</p>
            <div className="modal__actions">
              <button type="button" className="button button--ghost" onClick={() => setPlannedFolder(null)} disabled={working}>
                Go back
              </button>
              <button type="button" className="button button--send" onClick={create} disabled={working}>
                Yes, create it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
