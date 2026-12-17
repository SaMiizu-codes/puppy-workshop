// A synthetic chat from the old Workshop (0.1.x on Code Puppy 0.0.x), written
// into a throwaway Workshop data folder exactly where and how that Workshop
// left them: the 0.0.x envelope and its `_meta`/`_acp` sidecars, a chat-index
// entry, and an activity-notebook page with Thoughts. Never real data.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promptFingerprint } from '../../src/main/activity/activity-notebook.js'
import { LEGACY_FOLDER } from '../../src/main/legacy/legacy-chats.js'

export const LEGACY_PROMPTS = Object.freeze(['How many cookies are left?', 'Look at this one'])

const at = (minute) => `2026-11-20T10:0${minute}:00Z`

/** Writes the chat; returns { id, files: [the three original chat files] }. */
export function writeLegacyChat(dataDir, { id = 'sess_0123456789abcdef', project, projectId = 'bakery', title = 'Old cookie chat' } = {}) {
  const folder = path.join(dataDir, LEGACY_FOLDER)
  mkdirSync(folder, { recursive: true })
  const envelope = {
    format: 2,
    code_puppy: '0.0.945',
    pydantic_ai: '2.51.0',
    encoding: 'pydantic-ai-messages',
    messages: [
      { kind: 'request', parts: [{ part_kind: 'system-prompt', content: 'You are Biscuit (old harness).', timestamp: at(0) }] },
      { kind: 'request', parts: [{ part_kind: 'user-prompt', content: LEGACY_PROMPTS[0], timestamp: at(0) }] },
      {
        kind: 'response',
        model_name: 'legacy',
        timestamp: at(1),
        parts: [
          { part_kind: 'thinking', content: 'Counting the jar.' },
          { part_kind: 'tool-call', tool_name: 'list_files', args: { directory: '.' }, tool_call_id: 'c1' },
        ],
      },
      { kind: 'request', parts: [{ part_kind: 'tool-return', tool_name: 'list_files', content: { files: [] }, tool_call_id: 'c1', timestamp: at(1) }] },
      { kind: 'response', model_name: 'legacy', timestamp: at(2), parts: [{ part_kind: 'text', content: 'There are **three** cookies left.' }] },
      {
        kind: 'request',
        parts: [{ part_kind: 'user-prompt', content: `${LEGACY_PROMPTS[1]}\n\n[Referenced resource: recipe.md (file:///C:/Recipes/recipe.md)]`, timestamp: at(3) }],
      },
      { kind: 'response', model_name: 'legacy', timestamp: at(4), parts: [{ part_kind: 'thinking', content: 'Reading the recipe.' }, { part_kind: 'text', content: 'Lovely recipe.' }] },
    ],
  }
  const files = [path.join(folder, `${id}.json`), path.join(folder, `${id}_meta.json`), path.join(folder, `${id}_acp.json`)]
  writeFileSync(files[0], JSON.stringify(envelope))
  writeFileSync(files[1], JSON.stringify({ title, timestamp: '2026-11-20T10:04:00', message_count: envelope.messages.length, scope_key: project ?? '' }))
  writeFileSync(files[2], JSON.stringify({ session_id: id, cwd: project ?? '', additional_directories: null, updated_at: at(4) }))

  const index = path.join(dataDir, 'conversations.json')
  const entry = { id, projectId, title, createdAt: at(0), updatedAt: at(4), turns: 2, stopped: [] }
  writeFileSync(index, JSON.stringify({ version: 1, conversations: [entry] }))
  // The notebook's pages: the second turn's Thoughts include a step only the Workshop recorded.
  mkdirSync(path.join(dataDir, 'activity'), { recursive: true })
  const pages = [
    { prompt: promptFingerprint(LEGACY_PROMPTS[0]), at: at(2), outcome: 'done', entries: [] },
    {
      prompt: promptFingerprint(LEGACY_PROMPTS[1]),
      at: at(4),
      outcome: 'done',
      entries: [
        { kind: 'thought', at: at(4), chars: 'Reading the recipe.'.length },
        { kind: 'tool', at: at(4), title: 'Opened recipe.md (old Workshop step)', toolKind: 'read', status: 'completed', command: '', paths: [], problem: '', output: '' },
      ],
    },
  ]
  writeFileSync(path.join(dataDir, 'activity', `${id}.json`), JSON.stringify({ version: 1, turns: pages }))
  return { id, files }
}
