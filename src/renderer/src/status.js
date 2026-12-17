// How each connection status looks: a friendly label and the puppy's mood.
const STATUS = Object.freeze({
  starting: { label: 'Waking up...', mood: 'sleepy' },
  ready: { label: 'Ready to help', mood: 'happy' },
  busy: { label: 'Thinking...', mood: 'thinking' },
  error: { label: 'Uh oh', mood: 'worried' },
  blocked: { label: 'Can\u2019t connect', mood: 'worried' },
  offline: { label: 'Napping', mood: 'sleepy' },
})

export function statusInfo(status) {
  return STATUS[status] ?? STATUS.offline
}
