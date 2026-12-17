/**
 * Shown when Stop hasn't worked for a while (a frozen helper agent, say).
 * Restarting ends Code Puppy and everything it started, then starts him
 * again in the same place; the chat stays and carries on.
 */
import { useNames } from '../profile.js'

export default function StuckNote({ onRestart }) {
  const { puppy } = useNames()
  return (
    <div className="banner banner--warn stuck-note" role="alert" data-testid="stuck-note">
      <p className="stuck-note__text">
        <strong>{puppy} isn&apos;t stopping.</strong> Something started (like a helper agent) may be stuck. Restarting Code Puppy
        ends this reply; your chat stays right here, so just send your next message.
      </p>
      <button type="button" className="button button--stop" onClick={onRestart} data-testid="restart-puppy">
        Restart {puppy}
      </button>
    </div>
  )
}
