import { useState } from 'react'
import { replyText } from '../conversation-text.js'
import { useNames } from '../profile.js'
import { tidyReplyText } from '../tidy-text.js'
import Markdown from './Markdown.jsx'
import DroppedItems from './DroppedItems.jsx'
import FriendlyError from './FriendlyError.jsx'
import PictureStrip from './PictureStrip.jsx'
import PuppyFace from './PuppyFace.jsx'
import ThoughtCloud from './ThoughtCloud.jsx'

const MOOD_BY_PHASE = { streaming: 'thinking', failed: 'worried' }

/**
 * One chat bubble. The puppy's replies get his thought cloud above them: the
 * cloud holds what he DID (thinking notes, tools, problems); the bubble holds
 * only what he SAID, plus a short friendly note if it didn't finish.
 */
/** Copy this reply's words, or the words with its Thoughts. */
function CopyReply({ message }) {
  const { puppy } = useNames()
  const [copied, setCopied] = useState('')
  const copy = async (thoughts) => {
    const ok = await window.workshop.copyText(replyText(message, { thoughts, puppyName: puppy })).catch(() => false)
    setCopied(ok ? (thoughts ? 'with' : 'plain') : '')
    setTimeout(() => setCopied(''), 1500)
  }
  return (
    <div className="bubble__copy">
      <button type="button" className="bubble__copy-button" onClick={() => copy(false)} data-testid="copy-reply">
        {copied === 'plain' ? 'Copied!' : 'Copy'}
      </button>
      {(message.activity ?? []).length > 0 && (
        <button type="button" className="bubble__copy-button" onClick={() => copy(true)} data-testid="copy-reply-thoughts">
          {copied === 'with' ? 'Copied!' : 'Copy with thoughts'}
        </button>
      )}
    </div>
  )
}

export default function MessageBubble({ message, onCopyLog, onErrorAction, thoughtsShown = 'folded' }) {
  const { puppy } = useNames()
  if (message.role === 'user') {
    return (
      <div className="bubble bubble--user" data-testid="user-message">
        <PictureStrip pictures={message.pictures} testId="sent-pictures" />
        <DroppedItems items={message.dropped} testId="sent-drops" />
        {message.text}
        {message.oldMap && (
          <span className="map-tag" data-testid="map-tag" title="An older version of the Workshop added a project map in front of this message">
            + project map (older Workshop)
          </span>
        )}
      </div>
    )
  }

  const waiting = message.phase === 'streaming' && !message.text
  return (
    <div className="puppy-turn">
      <ThoughtCloud message={message} onCopyLog={onCopyLog} shown={thoughtsShown} />
      <div className="bubble-row">
        <PuppyFace mood={MOOD_BY_PHASE[message.phase] ?? 'happy'} size={38} />
        <div
          className={`bubble bubble--puppy bubble--${message.phase}`}
          data-testid="puppy-message"
          data-phase={message.phase}
        >
          {waiting ? (
            <span className="typing-dots" aria-label={`${puppy} is writing`}>
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Markdown text={tidyReplyText(message.text)} streaming={message.phase === 'streaming'} />
          )}
          {message.model && (
            <div className="bubble__model" data-testid="reply-model" title="The model Code Puppy reported for this reply">
              {message.phase === 'streaming' ? 'Working with' : 'Answered by'} {message.model}
            </div>
          )}
          {message.phase === 'stopped' && <div className="bubble__note bubble__note--stopped">Stopped</div>}
          {message.phase === 'failed' && <FriendlyError technical={message.errorDetail} fallback={message.error} model={message.model} onAction={onErrorAction} />}
          {message.phase !== 'streaming' && message.text && <CopyReply message={message} />}
        </div>
      </div>
    </div>
  )
}
