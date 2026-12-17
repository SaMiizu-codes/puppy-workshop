// Single source of truth for IPC names, shared by main, preload and renderer.

export const Channels = Object.freeze({
  GET_STATE: 'workshop:get-state',
  LIST_PROJECTS: 'workshop:list-projects',
  PICK_FOLDER: 'workshop:pick-folder',
  PLAN_PROJECT: 'workshop:plan-project',
  CREATE_PROJECT: 'workshop:create-project',
  ADD_PROJECT: 'workshop:add-project',
  // Code Puppy's trust for a project's folder: read it, and her answer (engine/project-trust.js).
  TRUST_STATUS: 'workshop:trust-status',
  TRUST_DECIDE: 'workshop:trust-decide',
  LIST_CONVERSATIONS: 'workshop:list-conversations',
  OPEN_CONVERSATION: 'workshop:open-conversation',
  // Saved chats: search, rename, archive, delete (Windows asks first), and continuing an old Workshop chat.
  SEARCH_CONVERSATIONS: 'workshop:search-conversations',
  RENAME_CONVERSATION: 'workshop:rename-conversation',
  ARCHIVE_CONVERSATION: 'workshop:archive-conversation',
  DELETE_CONVERSATION: 'workshop:delete-conversation',
  CONTINUE_LEGACY: 'workshop:continue-legacy',
  // What a chat changed (Code Puppy's Changes panel) and its repository: status, a drafted message, commit, push.
  GET_CHANGES: 'workshop:get-changes',
  GIT_STATUS: 'workshop:git-status',
  GIT_DRAFT: 'workshop:git-draft',
  GIT_COMMIT: 'workshop:git-commit',
  GIT_PUSH: 'workshop:git-push',
  // About and updates: versions and compatibility, checking for and installing a Code Puppy version, going back.
  ABOUT: 'workshop:about',
  CHECK_UPDATES: 'workshop:check-updates',
  INSTALL_UPDATE: 'workshop:install-update',
  ROLLBACK_UPDATE: 'workshop:rollback-update',
  // Code Puppy's own page in a window of its own (for a Code Puppy this Workshop doesn't understand).
  OPEN_ENGINE_PAGE: 'workshop:open-engine-page',
  // Code Puppy's own switches and actions: permission mode, a chat's plan mode, steering a reply, forking a chat.
  SET_PERMISSIONS: 'workshop:set-permissions',
  PLAN_MODE: 'workshop:plan-mode',
  STEER: 'workshop:steer',
  FORK_CONVERSATION: 'workshop:fork-conversation',
  // The Workshop's profile (its name, accent, the puppy's short name, first launch) and the first-launch welcome.
  // What every open chat and delegated task is doing (models, tokens, estimated cost), as Code Puppy reports it.
  GET_WORKLOAD: 'workshop:get-workload',
  GET_PROFILE: 'workshop:get-profile',
  SAVE_PROFILE: 'workshop:save-profile',
  SEND_MESSAGE: 'workshop:send-message',
  // AI providers: what is connected and which models are ready; sign-ins Code Puppy runs (answers, cancel, link);
  // guided terminal sign-ins; the default model and the default projects folder.
  GET_PROVIDERS: 'workshop:get-providers',
  PROVIDER_CONNECT: 'workshop:provider-connect',
  AUTH_ANSWER: 'workshop:auth-answer',
  AUTH_CANCEL: 'workshop:auth-cancel',
  AUTH_DISMISS: 'workshop:auth-dismiss',
  AUTH_REOPEN_LINK: 'workshop:auth-reopen-link',
  GUIDED_START: 'workshop:guided-start',
  GUIDED_CANCEL: 'workshop:guided-cancel',
  SET_DEFAULT_MODEL: 'workshop:set-default-model',
  SET_PROJECTS_FOLDER: 'workshop:set-projects-folder',
  // The secure entry window (its own preload; the main window can never call these).
  SECRET_DESCRIBE: 'workshop-secret:describe',
  SECRET_SUBMIT: 'workshop-secret:submit',
  SECRET_CANCEL: 'workshop-secret:cancel',
  STOP: 'workshop:stop',
  ANSWER_PERMISSION: 'workshop:answer-permission',
  RECONNECT: 'workshop:reconnect',
  COPY_TEXT: 'workshop:copy-text',
  LIST_PROJECT_FOLDER: 'workshop:list-project-folder',
  // The Workshop's editor: its own path in main, never to Code Puppy (files/project-editor.js).
  EDITOR_OPEN: 'workshop:editor-open',
  EDITOR_CHECK: 'workshop:editor-check',
  EDITOR_SAVE: 'workshop:editor-save',
  EDITOR_CREATE: 'workshop:editor-create',
  EDITOR_MOVE: 'workshop:editor-move',
  EDITOR_DELETE: 'workshop:editor-delete',
  // A project's chat screen opened (new chats start in its folder).
  ENTER_PROJECT: 'workshop:enter-project',
  // Code Puppy's model (its own global setting): its list, and switching.
  GET_MODELS: 'workshop:get-models',
  SET_CHAT_MODEL: 'workshop:set-chat-model',
  // Code Puppy's agent (the "+" menu; its own global setting): its list, and switching.
  GET_AGENTS: 'workshop:get-agents',
  SET_CHAT_AGENT: 'workshop:set-chat-agent',
  // Code Puppy's own completions for what's typed (the slash-command menu).
  COMPLETE: 'workshop:complete',
  // Files and folders dropped onto the window: their paths, reported by the preload only.
  NOTE_DROPS: 'workshop:note-drops',
  // Light or dark (remembered by main, which also colours the window and its title bar).
  SET_THEME: 'workshop:set-theme',
  EVENT: 'workshop:event',
})

// Events the puppy connection emits; forwarded to the renderer as { type, payload }.
export const PuppyEvents = Object.freeze({
  STATUS: 'status',
  UPDATE: 'update',
  PERMISSION_REQUEST: 'permission-request',
  PERMISSION_CLOSED: 'permission-closed',
  USAGE: 'usage', // { sessionId, usage: { contextTokens, contextWindow, cost, costIsLowerBound } }
  WORKLOAD: 'workload', // { sessions, tasks }: see main/engine/workload.js
})

// Events the provider service emits (main/providers/), forwarded the same way.
export const ProviderEvents = Object.freeze({
  AUTH: 'auth-flow', // the sign-in being run: its dialog, link or outcome (never a secret)
  GUIDED: 'guided-signin', // a guided terminal sign-in: waiting, done, or timed out
  CHANGED: 'providers-changed', // an account, key or model list changed: ask again
})

// Events about saved chats, forwarded the same way.
export const ConversationEvents = Object.freeze({
  SAVED: 'conversation-saved',
  ACTIVITY: 'activity', // { entry }: a new or changed entry in the puppy's Thoughts for the reply being written
  REMOVED: 'conversation-removed', // { projectId, conversationId }: deleted
})

// Sent (no payload) once a send has finished, down the same ordered event channel
// as the reply's words: when it arrives, every word of the reply has too.
export const TURN_SETTLED = 'turn-settled'

// Long pasted prompts are normal (Code Puppy's engine takes up to 200,000 characters).
export const MAX_MESSAGE_CHARS = 200_000
export const MAX_COPY_CHARS = 200_000
// Project-relative paths for the file browser ("src/App.jsx"); ProjectGate checks them properly.
export const MAX_RELATIVE_PATH_CHARS = 1024
