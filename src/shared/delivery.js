// How far a message got. Only NOT_SUBMITTED proves it never left the
// Workshop; anything else must be treated as (possibly) shared.
export const Delivery = Object.freeze({
  // Never handed to Code Puppy (it was stopped or refused before that). Provable.
  NOT_SUBMITTED: 'not-submitted',
  // Code Puppy received it (it answered, even if only with an error). From
  // there it may have gone on to the AI service.
  SUBMITTED: 'submitted',
  // Handed to Code Puppy, but no answer came back (it stopped or crashed
  // meanwhile). It may or may not have been read, or sent on.
  UNCERTAIN: 'uncertain',
})
