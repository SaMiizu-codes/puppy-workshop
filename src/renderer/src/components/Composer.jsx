import { useEffect, useRef, useState } from 'react'
import { PICTURE_TYPES } from '../../../shared/pictures.js'
import { isSlashCommand } from '../../../shared/slash-commands.js'
import { useNames } from '../profile.js'
import AgentMenu from './AgentMenu.jsx'
import DroppedItems from './DroppedItems.jsx'
import PictureStrip from './PictureStrip.jsx'

const MAX_SUGGESTIONS = 12
/** Unsent words per chat (`draftKey`), kept while switching chats or projects (for as long as the window is open). */
const drafts = new Map()

function PictureIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v8.6l3.6-3.6 3 3 4.4-4.4 3 3V7zm4 3.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"
      />
    </svg>
  )
}

/** Put a completion in place: Code Puppy says how many characters before the end it replaces (`start`). */
export const applyCompletion = (text, completion) => text.slice(0, Math.max(0, text.length - (completion.start ?? 0))) + completion.text

/**
 * Code Puppy's slash commands while typing "/...": its own completions,
 * searched as you type. Up/Down pick, Tab (or Enter on a highlighted one)
 * fills it in, Escape closes the list. Enter with nothing highlighted sends.
 */
function useCommandSuggestions(text, complete) {
  const [items, setItems] = useState([])
  const [selected, setSelected] = useState(-1)
  const [dismissed, setDismissed] = useState(false)
  const asking = isSlashCommand(text) && !text.includes('\n') && !dismissed

  useEffect(() => {
    setSelected(-1)
    if (!asking || !complete) {
      setItems([])
      return
    }
    let current = true
    const timer = setTimeout(async () => {
      const found = await complete(text)
      if (current) setItems((found ?? []).slice(0, MAX_SUGGESTIONS))
    }, 120)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [text, asking, complete])
  useEffect(() => {
    if (!isSlashCommand(text)) setDismissed(false)
  }, [text])

  return { items: asking ? items : [], selected, setSelected, dismiss: () => setDismissed(true) }
}

/**
 * The message box. Text goes exactly as typed or pasted: multiline paste,
 * indentation and blank lines are kept (only a message that is ALL blank is
 * refused). Enter sends, Shift+Enter makes a new line, and Enter never sends
 * while an input method (IME) is still composing. Pasting never sends.
 * Messages starting with "/" are Code Puppy's own commands and go through,
 * with its completions offered as you type.
 *
 * `pictures` (usePictures) and `drops` (useDrops) go with the next message.
 * `agent` (useChatSetting) is the "+" menu: Code Puppy's agent, a global setting.
 */
export default function Composer({
  canSend,
  busy,
  onSend,
  onStop,
  stopping = false,
  above = null,
  pictures,
  drops,
  agent,
  complete = null,
  draftKey = null,
  onSteer = null,
}) {
  const { puppy } = useNames()
  const [text, setText] = useState(() => drafts.get(draftKey) ?? '')
  const shownKey = useRef(draftKey)
  // Switching chats: keep what was typed in the old one, bring back the new one's.
  useEffect(() => {
    if (shownKey.current === draftKey) return
    shownKey.current = draftKey
    setText(drafts.get(draftKey) ?? '')
  }, [draftKey])
  useEffect(() => {
    if (text) drafts.set(shownKey.current, text)
    else drafts.delete(shownKey.current)
  }, [text])
  const picker = useRef(null)
  const input = useRef(null)
  const hasWords = text.trim().length > 0
  const sendable = canSend && (hasWords || pictures.pictures.length > 0 || drops.drops.length > 0)
  const problem = pictures.problem || drops.problem || agent.problem
  const suggestions = useCommandSuggestions(text, complete)

  // The command palette (and anything else) can fill the box, e.g. with a Code Puppy command to finish.
  useEffect(() => {
    const fill = (event) => {
      setText(String(event.detail ?? ''))
      input.current?.focus()
    }
    window.addEventListener('workshop-composer-fill', fill)
    return () => window.removeEventListener('workshop-composer-fill', fill)
  }, [])

  // While the puppy is writing: add these words to the reply he is working on (Code Puppy's steering).
  const [steerNote, setSteerNote] = useState('')
  const steer = async () => {
    if (!busy || !hasWords || !onSteer) return
    const steered = await onSteer(text)
    setSteerNote(steered ? `Added to the reply ${puppy} is writing.` : 'That reply had just finished: send it as a new message.')
    if (steered) setText('')
    setTimeout(() => setSteerNote(''), 4000)
  }

  const submit = () => {
    if (busy) return steer()
    if (!sendable) return
    onSend(hasWords ? text : '', pictures.pictures, drops.drops)
    setText('')
    pictures.clear()
    drops.clear()
  }

  const fillIn = (completion) => {
    setText((current) => applyCompletion(current, completion))
    suggestions.setSelected(-1)
    input.current?.focus()
  }

  // A pasted picture joins the message; pasted words always paste as words (the textarea does it).
  const onPaste = (event) => {
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
    if (!files.length || !pictures.enabled) return
    if (!event.clipboardData.getData('text')) event.preventDefault()
    void pictures.add(files)
  }

  const onKeyDown = (event) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return // an IME is still composing
    const { items, selected, setSelected } = suggestions
    if (items.length) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        // -1 is "nothing highlighted" (Enter sends); the arrows cycle through it.
        const step = event.key === 'ArrowDown' ? 1 : -1
        const slots = items.length + 1
        setSelected(((selected + 1 + step + slots) % slots) - 1)
        return
      }
      if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey && selected >= 0)) {
        event.preventDefault()
        fillIn(items[Math.max(0, selected)])
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        suggestions.dismiss()
        return
      }
    }
    if (event.key === 'Enter' && event.ctrlKey) {
      event.preventDefault()
      void steer() // Ctrl+Enter steers, as in Code Puppy on Windows; never sends a new message
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <>
      {above}
      {problem && (
        <p className="composer__note" role="alert" data-testid="composer-problem">
          {problem}
        </p>
      )}
      {steerNote && (
        <p className="composer__note" role="status" data-testid="steer-note">
          {steerNote}
        </p>
      )}
      <PictureStrip pictures={pictures.pictures} onRemove={pictures.remove} testId="waiting-pictures" />
      <DroppedItems items={drops.drops} onRemove={drops.remove} testId="waiting-drops" />
      <div className="composer-wrap">
        {suggestions.items.length > 0 && (
          <ul className="command-menu" role="listbox" aria-label="Code Puppy commands" data-testid="command-menu">
            <li className="command-menu__hint" role="presentation">
              Code Puppy&apos;s commands: Tab fills one in, Enter sends.
            </li>
            {suggestions.items.map((item, index) => (
              <li key={`${item.display}-${index}`} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={index === suggestions.selected}
                  className="command-menu__item"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => fillIn(item)}
                  data-testid="command-option"
                >
                  <span className="command-menu__name">{item.display}</span>
                  {item.meta && <span className="command-menu__meta">{item.meta}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <AgentMenu choices={agent.choices} chosen={agent.chosen} onChoose={agent.choose} disabled={busy || agent.busy} />
          <textarea
            ref={input}
            className="composer__input"
            aria-label="Message"
            placeholder="Say hi... (/ for Code Puppy's commands)"
            title="Enter sends, Shift+Enter adds a new line, / lists Code Puppy's commands"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            rows={2}
            spellCheck
            autoFocus
            data-testid="composer-input"
          />
          {pictures.enabled && (
            <>
              <button
                type="button"
                className="button button--ghost composer__attach"
                onClick={() => picker.current?.click()}
                aria-label="Add pictures"
                title="Add pictures (or paste or drop them here)"
                data-testid="add-pictures"
              >
                <PictureIcon />
              </button>
              <input
                ref={picker}
                type="file"
                accept={Object.keys(PICTURE_TYPES).join(',')}
                multiple
                hidden
                onChange={(event) => {
                  void pictures.add(event.target.files)
                  event.target.value = ''
                }}
                data-testid="picture-input"
              />
            </>
          )}
          {busy ? (
            <>
              {onSteer && hasWords && (
                <button type="button" className="button button--ghost" onClick={steer} title={`Add this to the reply ${puppy} is writing (Ctrl+Enter)`} data-testid="composer-steer">
                  Add to reply
                </button>
              )}
              <button type="button" className="button button--stop" onClick={onStop} data-testid="composer-stop">
                {stopping ? 'Stopping…' : 'Stop'}
              </button>
            </>
          ) : (
            <button type="submit" className="button button--send" disabled={!sendable} data-testid="composer-send">
              Send
            </button>
          )}
        </form>
      </div>
    </>
  )
}
