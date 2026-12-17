// Asked once when a project's folder was there before the Workshop and Code
// Puppy hasn't been told whether to trust it. Code Puppy keeps her answer (it
// is the same in PowerShell), so a yes or a no is never asked about again.
// Folders the Workshop creates are trusted without asking (main/engine/project-trust.js).
import { useEffect, useState } from 'react'

const UNDECIDED = 'undecided'

export default function TrustPrompt({ projectId, ready }) {
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (!ready) return undefined
    let current = true
    setState(null)
    window.workshop.trustStatus(projectId).then((answer) => current && setState(answer?.state ?? null))
    return () => {
      current = false
    }
  }, [projectId, ready])

  if (state !== UNDECIDED) return null

  const decide = async (yes) => {
    setWorking(true)
    setError('')
    const answer = await window.workshop.trustDecide(projectId, yes)
    setWorking(false)
    if (answer.ok) setState(answer.state)
    else setError(answer.message)
  }

  return (
    <div className="banner banner--info" data-testid="trust-prompt">
      <p>
        <strong>Do you trust this folder?</strong> Code Puppy only treats the instruction files and skills in a folder as yours if you do. It works either
        way, and your answer is kept.
      </p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="button button--send" disabled={working} onClick={() => decide(true)} data-testid="trust-yes">
        Yes, trust it
      </button>{' '}
      <button type="button" className="button button--ghost" disabled={working} onClick={() => decide(false)} data-testid="trust-no">
        No
      </button>
    </div>
  )
}
