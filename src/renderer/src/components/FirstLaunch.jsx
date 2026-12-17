import { useState } from 'react'
import CodePuppyCheck from './CodePuppyCheck.jsx'
import { LookFields, NameFields } from './ProfileFields.jsx'
import PuppyFace from './PuppyFace.jsx'
import { useProfile } from '../profile.js'
import ModelChoice from '../providers/ModelChoice.jsx'
import ProjectsFolderChoice from '../providers/ProjectsFolderChoice.jsx'
import ProvidersPanel, { providerName } from '../providers/ProvidersPanel.jsx'
import { hasConnection, useProviders } from '../providers/useProviders.js'

/**
 * The first-launch welcome (a new install only; an install that already has data never sees it), a few small
 * steps, each skippable once it is past the names: your puppy and you, the look, Code Puppy itself, where new
 * projects go, an AI to talk to, the model, and off you go. Everything here is also in the settings gear.
 */
const STEPS = ['names', 'look', 'code-puppy', 'folder', 'ai', 'model', 'done']

function Summary({ names, connected, overview, projectsFolder }) {
  const accounts = overview.connections.accounts.filter((a) => a.signedIn).map((a) => providerName(a.provider))
  if (overview.connections.claude === 'signed-in') accounts.push('Claude')
  return (
    <ul className="first-launch__summary" data-testid="welcome-summary">
      <li>
        <strong>{names.workshopName}</strong>, with {names.puppyName} {names.ownerName ? `looking after ${names.ownerName}` : 'ready to help'}
      </li>
      <li>New projects go in {projectsFolder ? <code>{projectsFolder}</code> : 'a folder you pick each time'}</li>
      <li>{connected ? `Connected: ${[...new Set(accounts)].join(', ') || 'an API key'}` : 'No AI connected yet: connect one any time from the settings gear'}</li>
      <li>{overview.choices.current && connected ? `Model: ${overview.choices.current}` : 'You’ll choose a model once an AI is connected'}</li>
    </ul>
  )
}

export default function FirstLaunch({ profile, onSave, connection, onCheckAgain }) {
  const { projectsFolder } = useProfile()
  const { overview } = useProviders()
  const connected = hasConnection(overview)
  const [stepId, setStepId] = useState(STEPS[0])
  const [names, setNames] = useState({ puppyName: profile.puppyName, ownerName: profile.ownerName, workshopName: profile.workshopName })
  const [accent, setAccent] = useState(profile.accent)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)

  // The model step only makes sense once something is connected: nothing is "ready" before that.
  const steps = STEPS.filter((id) => id !== 'model' || connected)
  const index = steps.indexOf(stepId) === -1 ? 0 : steps.indexOf(stepId)
  const last = index === steps.length - 1
  const go = async (delta) => {
    // Leaving the look: keep the names now, so the suggested projects folder is named after this Workshop.
    if (delta > 0 && steps[index] === 'look') await onSave({ ...names, accent }, false)
    setStepId(steps[Math.min(steps.length - 1, Math.max(0, index + delta))])
  }

  const finish = async () => {
    setBusy(true)
    const answer = await onSave({ ...names, accent, firstLaunchDone: true }, true)
    setBusy(false)
    if (!answer.ok) return setSaid(answer.message)
    if (answer.codePuppy && answer.codePuppy !== 'saved') setSaid(answer.codePuppy)
  }

  const content = {
    names: (
      <section data-testid="welcome-names">
        <h2 className="modal__title">Hello! Let’s set up your Workshop.</h2>
        <NameFields names={names} setNames={setNames} />
      </section>
    ),
    look: (
      <section data-testid="welcome-look">
        <h2 className="modal__title">Pick a look</h2>
        <LookFields accent={accent} setAccent={setAccent} />
      </section>
    ),
    'code-puppy': (
      <section data-testid="welcome-sign-in-check">
        <h2 className="modal__title">Code Puppy</h2>
        <p>The Workshop is a friendly home for Code Puppy, the engine that does the work. Let’s make sure it’s there.</p>
        <CodePuppyCheck connection={connection} onCheckAgain={onCheckAgain} />
      </section>
    ),
    folder: (
      <section data-testid="welcome-project">
        <h2 className="modal__title">Where should new projects go?</h2>
        <ProjectsFolderChoice />
      </section>
    ),
    ai: (
      <section data-testid="welcome-sign-in">
        <h2 className="modal__title">Connect an AI (you can skip this)</h2>
        <p>
          Code Puppy needs an AI service to talk to. If you already use Code Puppy, it’s probably connected already. The Workshop never sees your password: Code Puppy keeps every sign-in itself.
        </p>
        <ProvidersPanel heading={false} />
      </section>
    ),
    model: (
      <section data-testid="welcome-model">
        <h2 className="modal__title">Which model should it use?</h2>
        <p>Only models you can really use are offered first. You can change this any time.</p>
        <ModelChoice />
      </section>
    ),
    done: (
      <section data-testid="welcome-done-step">
        <h2 className="modal__title">All set!</h2>
        <Summary names={names} connected={connected} overview={overview} projectsFolder={projectsFolder} />
        <p className="first-launch__hint">Everything here lives in the settings gear too.</p>
      </section>
    ),
  }[steps[index]]

  const nextWord = steps[index] === 'ai' && !connected ? 'Skip for now' : 'Next'

  return (
    <div className="modal-backdrop">
      <div className="modal workshop-dialog first-launch" role="dialog" aria-modal="true" aria-label="Welcome" data-testid="first-launch" data-step={steps[index]}>
        <div className="first-launch__top">
          <PuppyFace mood="happy" size={64} />
          <p className="first-launch__progress" data-testid="welcome-progress">
            Step {index + 1} of {steps.length}
          </p>
        </div>
        {content}
        {said && (
          <p className="changes__note" role="alert" data-testid="welcome-said">
            {said}
          </p>
        )}
        <div className="modal__actions">
          {index > 0 && (
            <button type="button" className="button button--ghost" onClick={() => go(-1)} disabled={busy}>
              Back
            </button>
          )}
          {!last ? (
            <button type="button" className="button button--send" onClick={() => go(1)} disabled={steps[index] === 'names' && !names.puppyName.trim()} data-testid="welcome-next">
              {nextWord}
            </button>
          ) : (
            <button type="button" className="button button--send" onClick={finish} disabled={busy} data-testid="welcome-done">
              {busy ? 'Saving…' : 'Start'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
