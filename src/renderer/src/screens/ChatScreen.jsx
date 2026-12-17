import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AskDialog from '../components/AskDialog.jsx'
import AboutButton from '../components/AboutButton.jsx'
import ChatModel from '../components/ChatModel.jsx'
import { UsageButton } from '../components/UsagePanel.jsx'
import ChatNotebook from '../components/ChatNotebook.jsx'
import ProjectSettings from '../components/ProjectSettings.jsx'
import StuckNote from '../components/StuckNote.jsx'
import Composer from '../components/Composer.jsx'
import DiagnosticLogDialog from '../components/DiagnosticLogDialog.jsx'
import { useEditorTabs } from '../components/editor/useEditorTabs.js'
import FilesRoom from '../components/files/FilesRoom.jsx'
import { useOpenFolders } from '../components/files/useOpenFolders.js'
import MessageBubble from '../components/MessageBubble.jsx'
import BlockNotice from '../components/BlockNotice.jsx'
import TrustPrompt from '../components/TrustPrompt.jsx'
import ChangesRoom from '../components/ChangesRoom.jsx'
import PuppyFace from '../components/PuppyFace.jsx'
import StatusPill from '../components/StatusPill.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { conversationIdOf, isDraft } from '../chat-state.js'
import { conversationText } from '../conversation-text.js'
import { useThoughtsShown } from '../useThoughtsShown.js'
import { useNames } from '../profile.js'
import { usageText } from '../usage-text.js'
import { askMain } from '../ask-main.js'
import CommandPalette, { fillComposer } from '../components/CommandPalette.jsx'
import { OpenFileContext } from '../open-file.js'
import { statusInfo } from '../status.js'
import { useChatSetting } from '../useChatSetting.js'
import { useDrops } from '../useDrops.js'
import { usePictures } from '../usePictures.js'
import { useStuck } from '../useStuck.js'
import { useTakingLong } from '../useTakingLong.js'

const CAN_OPEN_CHATS = new Set(['ready', 'busy'])
/** How long re-opening a saved chat may take before the window offers a way out. */
const SLOW_OPEN_MS = 20_000

function EmptyChat() {
  const { puppy } = useNames()
  return (
    <div className="chat__empty">
      <PuppyFace mood="happy" size={92} />
      <p className="chat__empty-title">Say hi to {puppy} to get started.</p>
      <p className="chat__empty-hint">Brainstorm ideas, plan features, or just chat.</p>
    </div>
  )
}

/**
 * While a chat is being found. If Code Puppy takes too long re-opening a saved
 * chat, offer to restart him: that ends the search (the chat then says so,
 * with "Try again"). Saved chats are only read here, never changed.
 */
function OpeningChat({ slow, onRestart }) {
  const { puppy } = useNames()
  return (
    <div className="chat__empty" data-testid="chat-opening">
      <PuppyFace mood="thinking" size={72} />
      <p className="chat__empty-title">Finding that chat…</p>
      {slow && (
        <>
          <p className="chat__empty-hint" data-testid="chat-opening-slow">
            This is taking longer than usual. Restarting {puppy} ends the search (and anything in the middle of
            being done); your saved chats stay safe, and you can try again right after.
          </p>
          <button type="button" className="button button--send" onClick={onRestart} data-testid="restart-puppy-opening">
            Restart {puppy}
          </button>
        </>
      )}
    </div>
  )
}

/** A saved chat picked while Code Puppy isn't running: its messages live in Code Puppy's saves. */
function NeedsPuppy() {
  const { puppy } = useNames()
  return (
    <div className="chat__empty" data-testid="chat-needs-puppy">
      <PuppyFace mood="sleepy" size={72} />
      <p className="chat__empty-title">This chat is safe and sound.</p>
      <p className="chat__empty-hint">Its messages will show up here once {puppy} can connect again.</p>
    </div>
  )
}

function OpenFailed({ error, onRetry }) {
  return (
    <div className="chat__empty" role="alert" data-testid="chat-open-failed">
      <PuppyFace mood="worried" size={72} />
      <p className="chat__empty-title">{error}</p>
      <button type="button" className="button button--send" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

const problemNotes = (puppy) => ({
  missing: `${puppy} couldn’t find the saved pages for this chat, so it can only be read. Nothing was deleted. Start a new chat to keep going.`,
  interrupted: `This chat closed before ${puppy} could save the first reply. You can carry on right here.`,
  legacy: 'This chat is from the old Workshop. It is shown from its original file, which stays exactly as it is. To keep talking, continue it with Code Puppy 1.0: a copy is handed over, and its Thoughts stay with it.',
})

/** Above a chat: how the puppy's Thoughts show (remembered), and copying the whole chat with or without them. */
function ChatTools({ shown, onShown, onCopy, usage = null }) {
  const { puppys } = useNames()
  const [withThoughts, setWithThoughts] = useState(false)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    setCopied(Boolean(await onCopy(withThoughts).catch(() => false)))
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="chat-tools" data-testid="chat-tools">
      {usageText(usage) && (
        <span className="chat-tools__item chat-tools__usage" data-testid="chat-usage">
          {usageText(usage)}
        </span>
      )}
      <label className="chat-tools__item">
        {puppys} Thoughts:
        <select value={shown} onChange={(event) => onShown(event.target.value)} data-testid="thoughts-shown">
          <option value="folded">folded</option>
          <option value="open">open</option>
          <option value="hidden">hidden</option>
        </select>
      </label>
      <span className="chat-tools__item">
        <button type="button" className="bubble__copy-button" onClick={copy} data-testid="copy-chat">
          {copied ? 'Copied!' : 'Copy chat'}
        </button>
        <label>
          <input type="checkbox" checked={withThoughts} onChange={(event) => setWithThoughts(event.target.checked)} data-testid="copy-chat-thoughts" /> with thoughts
        </label>
      </span>
    </div>
  )
}

/** Chat with the puppy, or work on the project's files (the Workshop's own editor, never sent to the puppy). */
function ViewSwitch({ view, onChange }) {
  const option = (id, label) => (
    <button type="button" className="view-switch__option" aria-pressed={view === id} onClick={() => onChange(id)}>
      {label}
    </button>
  )
  return (
    <div className="view-switch" role="group" aria-label="Show" data-testid="view-switch">
      {option('chat', 'Chat')}
      {option('files', 'Files')}
      {option('changes', 'Changes')}
    </div>
  )
}

/** "Choose another model": bring Code Puppy's model list into view and open it. Nothing is switched until one is picked. */
function showModelChoice() {
  const select = document.getElementById('workshop-model-select')
  select?.scrollIntoView({ block: 'center' })
  select?.focus()
  try {
    select?.showPicker?.()
  } catch {
    // Opening a list needs a fresh click; focusing it is enough.
  }
}

export default function ChatScreen({ project, puppy, onBack, onProjectChange }) {
  const names = useNames()
  const { connection, chats, turn, stop, reconnect } = puppy
  const [view, setView] = useState('chat')
  // Open files (and the tree's open folders) live here, so unsaved work survives a look at the chat.
  const editor = useEditorTabs(project.id, view === 'files')
  const folders = useOpenFolders()
  const [leaving, setLeaving] = useState(false)
  const stayHere = useCallback(() => setLeaving(false), [])
  // A file the puppy names in a reply opens in the editor, at its line, with its folders open in the tree.
  const openFile = useMemo(
    () => ({
      folder: project.path,
      open: (path, line) => {
        setView('files')
        editor.open(path, line)
        folders.reveal(path)
      },
    }),
    [project.path, editor.open, folders.reveal],
  )
  const [notebookClosed, setNotebookClosed] = useState(false)
  const [logFor, setLogFor] = useState(null) // the the puppy message whose diagnostic log is previewing
  const openKey = chats.openKey(project.id)
  const savedId = openKey && !isDraft(openKey) ? conversationIdOf(openKey) : null
  const page = chats.page(openKey)
  const answeringHere = turn?.key === openKey
  const needsLoading =
    openKey && !isDraft(openKey) && !chats.isLoaded(openKey) && !answeringHere && CAN_OPEN_CHATS.has(connection.status)
  const chatEnd = useRef(null)
  const busyHere = connection.status === 'busy' && answeringHere
  const stopper = useStuck(busyHere, stop)
  const pictures = usePictures({ enabled: connection.acceptsPictures === true })
  const drops = useDrops({ pictures })
  const chatModel = useChatSetting({ project, openKey, puppy, setting: 'model' })
  const chatAgent = useChatSetting({ project, openKey, puppy, setting: 'agent' })
  const completeHere = useCallback((text) => puppy.complete(project.id, text), [puppy.complete, project.id])
  // The steps a friendly error offers. Nothing happens unless pressed; a model is only ever switched by picking one.
  const onErrorAction = useCallback(
    (kind) => {
      const lastPrompt = [...page.messages].reverse().find((m) => m.role === 'user')?.text ?? ''
      if (kind === 'switch-model') showModelChoice()
      else if (kind === 'retry' && lastPrompt) void puppy.send(project.id, lastPrompt, [], [])
      else if (kind === 'compact') void puppy.send(project.id, '/compact', [], [])
      else if (kind === 'new-chat') puppy.newChat(project.id)
      else if (kind === 'restart') reconnect()
    },
    [page.messages, puppy, project.id, reconnect],
  )

  useEffect(() => {
    void puppy.enterProject(project.id)
  }, [project.id, puppy.enterProject])

  useEffect(() => {
    if (needsLoading) void puppy.loadConversation(project.id, openKey)
  }, [needsLoading, project.id, openKey, puppy.loadConversation])

  // Follow new messages, but not new thoughts: opening a cloud shouldn't yank the page around.
  const messageCount = page.messages.length
  const lastText = page.messages.at(-1)?.text
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ block: 'end' })
  }, [messageCount, lastText, openKey])

  const closeLog = useCallback(() => setLogFor(null), [])
  // The preview follows the live message, so it stays up to date while the puppy works.
  const logMessage = logFor && page.messages.find((message) => message.id === logFor)
  const logContext = logMessage && {
    project,
    chatId: conversationIdOf(openKey),
    chatTitle: chats.list(project.id)?.find((chat) => chat.id === openKey)?.title ?? '',
    replyNumber: page.messages.filter((message) => message.role === 'puppy').indexOf(logMessage) + 1,
    message: logMessage,
    connection,
  }

  const waiting = !openKey || page.status === 'loading' || (!isDraft(openKey) && !chats.isLoaded(openKey))
  const needsPuppy = waiting && openKey && !isDraft(openKey) && connection.status === 'blocked'
  // The saved chats never came (nothing open yet): say so, with "Try again".
  const listProblem = !openKey ? chats.listProblem(project.id) : null
  const slowOpening = useTakingLong(page.status === 'loading', SLOW_OPEN_MS)
  const readOnly = page.problem === 'missing' || page.problem === 'legacy'
  const [thoughtsShown, setThoughtsShown] = useThoughtsShown()
  // Each finished reply in this project may have changed files: the explorer and Changes look again.
  const [repliesDone, setRepliesDone] = useState(0)
  const wasAnswering = useRef(false)
  useEffect(() => {
    if (wasAnswering.current && !answeringHere) setRepliesDone((n) => n + 1)
    wasAnswering.current = answeringHere
  }, [answeringHere])
  const [manageProblem, setManageProblem] = useState('')
  const [continuing, setContinuing] = useState(false)
  const continueHere = async () => {
    setContinuing(true)
    setManageProblem(await puppy.continueLegacy(project.id, openKey))
    setContinuing(false)
  }
  const manage = useMemo(() => {
    const report = (outcome) => setManageProblem(outcome?.problem ?? '')
    return {
      rename: async (id, title) => report(await puppy.renameChat(project.id, id, title)),
      fork: async (id) => {
        const outcome = await puppy.forkChat(project.id, id)
        report(outcome)
        if (outcome.conversation) puppy.showConversation(project.id, outcome.conversation.id)
      },
      archive: async (id, archived) => report(await puppy.archiveChat(project.id, id, archived)),
      remove: async (id) => report(await puppy.deleteChat(project.id, id)),
      search: async (query, archived) => {
        const outcome = await puppy.searchChats(project.id, query, archived)
        report(outcome)
        return outcome.conversations ?? null
      },
    }
  }, [puppy.renameChat, puppy.forkChat, puppy.showConversation, puppy.archiveChat, puppy.deleteChat, puppy.searchChats, project.id])

  // Ctrl+K: everything in one list (the Workshop's actions and Code Puppy's commands).
  const [palette, setPalette] = useState(false)
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  const savedChat = openKey && !isDraft(openKey) ? conversationIdOf(openKey) : null
  const paletteActions = [
    { id: 'new-chat', label: 'New chat', run: () => puppy.newChat(project.id) },
    { id: 'view-chat', label: 'Show the chat', run: () => setView('chat') },
    { id: 'view-files', label: 'Show the files and editor', run: () => setView('files') },
    { id: 'view-changes', label: 'Show what changed', hint: 'diffs, commit, push', run: () => setView('changes') },
    { id: 'thoughts-open', label: `${names.puppys} Thoughts: open`, run: () => setThoughtsShown('open') },
    { id: 'thoughts-folded', label: `${names.puppys} Thoughts: folded`, run: () => setThoughtsShown('folded') },
    { id: 'thoughts-hidden', label: `${names.puppys} Thoughts: hidden`, run: () => setThoughtsShown('hidden') },
    { id: 'copy-chat', label: 'Copy this chat', run: () => window.workshop.copyText(conversationText(page.messages, { puppyName: names.puppy })) },
    { id: 'compact', label: 'Compact this chat', hint: '/compact: keeps the gist, frees room', run: () => fillComposer('/compact') },
    ...(savedChat && !readOnly ? [{ id: 'fork', label: 'Fork this chat', hint: 'a copy to try something else', run: () => manage.fork(savedChat) }] : []),
  ]

  return (
    <div className={`app tint-${project.color}`}>
      <header className="topbar">
        <button type="button" className="button button--ghost" onClick={() => (editor.unsaved > 0 ? setLeaving(true) : onBack())}>
          ← All projects
        </button>
        <PuppyFace mood={statusInfo(connection.status).mood} />
        <div className="topbar__info">
          <h1 className="topbar__title">{project.name}</h1>
          <StatusPill status={connection.status} />
        </div>
        <ProjectSettings project={project} connection={connection} conversationId={savedId && !readOnly ? savedId : null} />
        <ViewSwitch view={view} onChange={setView} />
        <ThemeToggle />
        <AboutButton className="topbar__brand" />
      </header>

      {view === 'files' && (
        <FilesRoom project={project} onProjectChange={onProjectChange} editor={editor} folders={folders} refreshSignal={repliesDone} />
      )}
      {view === 'changes' && (
        <ChangesRoom
          projectId={project.id}
          conversationId={openKey && !isDraft(openKey) ? conversationIdOf(openKey) : null}
          readOnly={readOnly}
          refreshSignal={repliesDone}
          onOpenFile={(file) => openFile.open(file)}
        />
      )}
      {/* Kept mounted while Files shows, so the chat stays just as it was left. */}
      <div className="chat-view" hidden={view !== 'chat'}>
        {connection.status === 'blocked' && <BlockNotice connection={connection} onCheckAgain={reconnect} />}
        <TrustPrompt projectId={project.id} ready={CAN_OPEN_CHATS.has(connection.status)} />
        {connection.status === 'error' && (
          <div className="banner banner--error" role="alert">
            <pre className="banner__detail">{connection.detail}</pre>
            <button className="button button--send" onClick={reconnect}>
              Try again
            </button>
          </div>
        )}

        <div className="chat-layout">
          <ChatNotebook
            conversations={chats.list(project.id)}
            openKey={openKey}
            answeringKey={turn?.key}
            collapsed={notebookClosed}
            onToggle={() => setNotebookClosed((closed) => !closed)}
            onOpen={(id) => puppy.showConversation(project.id, id)}
            onNewChat={() => puppy.newChat(project.id)}
            manage={{ ...manage, problem: manageProblem }}
          />

          <div className={`chat-column${drops.dragging ? ' chat-column--dropping' : ''}`} {...drops.dropZone} data-testid="chat-column">
            <ChatModel
              choices={chatModel.choices}
              chosen={chatModel.chosen}
              onChoose={chatModel.choose}
              problem={chatModel.problem}
              busy={chatModel.busy}
              readOnly={readOnly}
              inUse={puppy.workload.sessions.find((entry) => entry.id === savedId)?.model || chatModel.chosen || ''}
              extra={<UsageButton workload={puppy.workload} sessionId={savedId} chosenModel={chatModel.chosen} />}
            />
            <main className="chat" data-testid="chat-page" data-chat={openKey ?? ''}>
              {page.problem && (
                <p className={`chat__note chat__note--${page.problem}`} data-testid="chat-problem">
                  {problemNotes(names.puppy)[page.problem]}
                  {page.problem === 'legacy' && (
                    <button type="button" className="button button--send chat__continue" disabled={continuing || connection.status !== 'ready'} onClick={continueHere} data-testid="continue-legacy">
                      {continuing ? 'Handing it over\u2026' : 'Continue with Code Puppy 1.0'}
                    </button>
                  )}
                </p>
              )}
              {page.status === 'failed' ? (
                <OpenFailed error={page.error} onRetry={() => puppy.loadConversation(project.id, openKey)} />
              ) : listProblem ? (
                <OpenFailed error={listProblem} onRetry={() => puppy.enterProject(project.id)} />
              ) : needsPuppy ? (
                <NeedsPuppy />
              ) : waiting ? (
                <OpeningChat slow={slowOpening} onRestart={reconnect} />
              ) : (
                page.messages.length === 0 && !page.problem && <EmptyChat />
              )}
              <OpenFileContext.Provider value={openFile}>
                {page.messages.length > 0 && (
                  <ChatTools
                    usage={openKey && !isDraft(openKey) ? chats.usage(conversationIdOf(openKey)) : null}
                    shown={thoughtsShown}
                    onShown={setThoughtsShown}
                    onCopy={(thoughts) =>
                      window.workshop.copyText(conversationText(page.messages, { thoughts, puppyName: names.puppy, title: chats.list(project.id)?.find((chat) => chat.id === openKey)?.title ?? '' }))
                    }
                  />
                )}
                {page.messages.map((message) => (
                  <MessageBubble key={message.id} message={message} onCopyLog={(m) => setLogFor(m.id)} onErrorAction={onErrorAction} thoughtsShown={thoughtsShown} />
                ))}
              </OpenFileContext.Provider>
              <div ref={chatEnd} />
            </main>

            <Composer
              canSend={connection.status === 'ready' && !waiting && page.status === 'ready' && !readOnly}
              busy={busyHere}
              onSend={(text, pictureList, dropList) => puppy.send(project.id, text, pictureList, dropList)}
              pictures={pictures}
              drops={drops}
              agent={chatAgent}
              complete={completeHere}
              draftKey={openKey}
              onSteer={async (words) => (await askMain(() => window.workshop.steer(words), { fallback: '' })).steered === true}
              onStop={stopper.pressStop}
              stopping={stopper.stopping}
              above={stopper.stuck && <StuckNote onRestart={reconnect} />}
            />
          </div>
        </div>
      </div>
      {logContext && <DiagnosticLogDialog context={logContext} onClose={closeLog} />}
      {palette && <CommandPalette actions={paletteActions} complete={completeHere} onClose={() => setPalette(false)} />}
      {leaving && (
        <AskDialog
          title="Leave without saving?"
          detail={`${editor.unsaved === 1 ? 'An open file has' : `${editor.unsaved} open files have`} changes that are not saved yet. Leaving the project closes ${editor.unsaved === 1 ? 'it' : 'them'}.`}
          go="Leave without saving"
          stay="Keep editing"
          onGo={onBack}
          onStay={stayHere}
          testId="leave-unsaved"
        />
      )}
    </div>
  )
}
