import { PuppyEvents } from '../../shared/channels.js'
import { TurnActivity } from './turn-activity.js'

/**
 * Listen to the puppy for the length of one reply, writing what happens into
 * a TurnActivity and passing every new or changed entry to `onEntry`.
 * Returns { activity, note(entry), stop(), reply() }: `note` passes on entries
 * added directly (errors, Stop), `stop` stops listening, and `reply` is the
 * reply's text so far.
 */
export function recordTurn(puppy, { now, onEntry }) {
  const activity = new TurnActivity({ now })
  let reply = ''
  const note = (entry) => {
    if (entry) onEntry(entry)
    return entry
  }
  const listeners = {
    [PuppyEvents.UPDATE]: (event) => {
      if (event.type === 'text') reply += event.text
      else if (event.type === 'thought') note(activity.thought(event.text))
      else if (event.type === 'tool') note(activity.tool(event))
      else if (event.type === 'problem') note(activity.error(event.text))
    },
    [PuppyEvents.PERMISSION_REQUEST]: (request) => note(activity.permissionAsked(request)),
    [PuppyEvents.PERMISSION_CLOSED]: (closed) => note(activity.permissionAnswered(closed)),
  }
  for (const [type, listener] of Object.entries(listeners)) puppy.on(type, listener)
  return {
    activity,
    note,
    reply: () => reply,
    stop: () => {
      for (const [type, listener] of Object.entries(listeners)) puppy.off(type, listener)
    },
  }
}
