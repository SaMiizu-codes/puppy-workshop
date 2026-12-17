// Put a reopened chat's activity back together: thinking notes come from Code
// Puppy's replayed history (its own copy, never duplicated); everything else
// comes from the Workshop's activity notebook. Nothing is ever made up: a
// placeholder whose note Code Puppy didn't save stays an honest "not saved".
import { PICTURE_ID } from '../../shared/pictures.js'
import { promptFingerprint } from './activity-notebook.js'

/** Code Puppy 0.0.x's "share your reasoning" tool: in old chats, shown as a reasoning step. */
export const REASONING_TOOL = 'agent_share_your_reasoning'

/** The ids of the pictures a page's message was sent with ([] if none, or the page is damaged). */
export function pictureIdsOf(page) {
  const ids = page?.pictures
  return Array.isArray(ids) && ids.every((id) => typeof id === 'string' && PICTURE_ID.test(id)) ? [...ids] : []
}

/** Activity for a turn the notebook knows nothing about (e.g. chats from before the puppy's Thoughts). */
function fromReplayOnly(item) {
  if (item.kind === 'thought') return { kind: 'thought', at: null, text: item.text }
  if (item.title === REASONING_TOOL) return { kind: 'reasoning', at: null, text: null, nextSteps: '' }
  return { kind: 'tool', at: null, title: item.title, status: null, detailsMissing: true }
}

/**
 * Fill the notebook's thinking-note placeholders with the replayed notes, in
 * order. One live note can be two saved ones (back-to-back pieces join up
 * while streaming), so a placeholder takes further notes while they still
 * fit inside the length it recorded.
 */
export function mergeTurn(page, replayed) {
  if (!page) return replayed.map(fromReplayOnly)
  const notes = replayed.filter((item) => item.kind === 'thought').map((item) => item.text)
  const merged = page.entries.map((entry) => {
    if (entry.kind !== 'thought') return { ...entry }
    if (notes.length === 0) return { kind: 'thought', at: entry.at, text: null, unsaved: true }
    let text = notes.shift()
    while (notes.length && text.length + notes[0].length <= entry.chars) text += `\n\n${notes.shift()}`
    return { kind: 'thought', at: entry.at, text }
  })
  // Saved notes with no placeholder left: still real, but where they go is a guess.
  return [...merged, ...notes.map((text) => ({ kind: 'thought', at: null, text, orderUnsure: true }))]
}

/**
 * Join a replayed transcript (see replayToTranscript) with the chat's
 * notebook pages. Pages are matched to turns by the fingerprint of the
 * message that started them, in order, so a turn missing from Code Puppy's
 * history can't shift everything after it. The puppy entries come back with
 * `activity` (each item with an `id`) and, for failed turns, `outcome` and
 * `friendlyError` (and `errorDetail`). Messages sent with pictures come back
 * with `pictureIds` (see pictureIdsOf). A message's `dropped` (already split
 * off its text, see conversations.js) is kept as it is.
 */
export function restoreActivity(transcript, pages) {
  const restored = []
  let nextPage = 0
  let nextId = 1
  const withIds = (activity) => activity.map((item) => ({ ...item, id: `r${nextId++}` }))
  const puppyFrom = (entry, page) => ({
    role: 'puppy',
    text: entry?.text ?? '',
    activity: withIds(mergeTurn(page, entry?.activity ?? [])),
    ...(page?.outcome === 'failed' ? { outcome: 'failed', friendlyError: page.friendlyError ?? '', ...(page.errorDetail ? { errorDetail: page.errorDetail } : {}) } : {}),
  })

  for (let i = 0; i < transcript.length; i++) {
    const entry = transcript[i]
    if (entry.role !== 'user') {
      restored.push(puppyFrom(entry, null))
      continue
    }
    const fingerprint = promptFingerprint(entry.text)
    const found = pages.findIndex((page, index) => index >= nextPage && page.prompt === fingerprint)
    const page = found === -1 ? null : pages[found]
    if (page) nextPage = found + 1
    const pictureIds = pictureIdsOf(page)
    restored.push({
      role: 'user',
      text: entry.text,
      ...(pictureIds.length ? { pictureIds } : {}),
      ...(entry.dropped ? { dropped: entry.dropped } : {}),
    })
    if (transcript[i + 1]?.role === 'puppy') {
      restored.push(puppyFrom(transcript[++i], page))
    } else if (page && (page.entries.length > 0 || page.outcome !== 'done')) {
      restored.push(puppyFrom(null, page)) // e.g. stopped or failed before the puppy said a word
    }
  }
  return restored
}
