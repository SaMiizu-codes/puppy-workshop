// Code Puppy's built-in `emoji_filter` plugin deletes emojis from the puppy's
// replies before they reach us, leaving their surrounding spaces behind:
// "Hey the user! <puppy emoji> Ready?" arrives as "Hey the user!  Ready?".
//
// We can't bring the emoji back (that's a global puppy.cfg setting), so we
// tidy the gap for DISPLAY ONLY. Rules, chosen to be boring and safe:
//   * only ever removes plain spaces, never any other character,
//     so emojis that do arrive are untouched;
//   * collapses 2+ spaces BETWEEN words to one;
//   * drops spaces at the very start of the reply;
//   * leaves code alone: ``` fenced blocks and `inline code` keep their spacing,
//     as does indentation at the start of any line.

const FENCE = /^\s*```/
// Either an inline code span (kept as-is) or a run of 2+ spaces between words.
const CODE_OR_GAP = /(`[^`\n]*`)|(?<=\S) {2,}(?=\S)/g

function tidyProse(line) {
  return line.replace(CODE_OR_GAP, (match, code) => code ?? ' ')
}

export function tidyReplyText(text) {
  if (!text) return text
  let inFence = false
  const lines = text.split('\n').map((line) => {
    if (FENCE.test(line)) {
      inFence = !inFence
      return line
    }
    return inFence ? line : tidyProse(line)
  })
  return lines.join('\n').replace(/^ +/, '')
}
