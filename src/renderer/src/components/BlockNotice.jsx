// Shown when Code Puppy can't be used from the Workshop: it isn't installed,
// or it is a version this Workshop doesn't understand (engine/compat.js).
// Nothing can be sent until "Check again" finds it fixed.

import { useState } from 'react'
import { useNames } from '../profile.js'

const WORDS = {
  missing: {
    what: 'Code Puppy isn\u2019t installed on this computer (or the Workshop can\u2019t find it)',
    fix: 'Install it with uv tool install code-puppy, then press Check again.',
  },
  compatibility: {
    what: 'the Code Puppy installed on this computer isn\u2019t one this Workshop understands',
    fix: 'It may be older than this Workshop supports, or newer in a way it doesn\u2019t know yet. Press Check again after updating Code Puppy or the Workshop.',
  },
}

export default function BlockNotice({ connection, onCheckAgain }) {
  const { puppy } = useNames()
  if (connection.status !== 'blocked') return null
  const block = connection.block ?? { kind: 'compatibility', problems: [] }
  const words = WORDS[block.kind] ?? WORDS.compatibility
  return (
    <div className="banner banner--warn plugin-block" role="alert" data-testid="check-block" data-block-kind={block.kind}>
      <div className="plugin-block__text">
        <strong>{puppy} can&apos;t connect right now</strong> because {words.what}.
        {block.problems?.length > 0 && (
          <ul className="plugin-block__problems" data-testid="block-problems">
            {block.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}{' '}
        Nothing was sent, changed or removed: your projects and saved chats are all here. {words.fix}
      </div>
      <div className="plugin-block__actions">
        <button type="button" className="button button--send" onClick={onCheckAgain}>
          Check again
        </button>
        {block.kind === 'compatibility' && (
          <button type="button" className="button button--ghost" onClick={() => window.workshop.openEnginePage()} title="Code Puppy’s own page works with any Code Puppy, in a window of its own" data-testid="block-open-engine-page">
            Use Code Puppy’s own page
          </button>
        )}
      </div>
    </div>
  )
}

/** What the Workshop switched off so chats can answer (engine/plugin-repair.js). Goes away when dismissed. */
export function RepairNotice({ connection }) {
  const [dismissed, setDismissed] = useState(false)
  if (!connection.repairNotice || dismissed) return null
  return (
    <div className="banner banner--info version-note" data-testid="repair-notice">
      {connection.repairNotice}{' '}
      <button type="button" className="button button--ghost" onClick={() => setDismissed(true)} data-testid="repair-notice-dismiss">
        Got it
      </button>
    </div>
  )
}

/** Information only: Code Puppy isn't a version this Workshop was checked with. */
export function VersionNotice({ connection }) {
  if (!connection.versionNotice || connection.status === 'blocked') return null
  return (
    <div className="banner banner--info version-note" data-testid="version-notice">
      {connection.versionNotice}
    </div>
  )
}
