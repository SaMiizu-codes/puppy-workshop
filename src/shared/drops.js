// Files and folders dropped into a chat: the rules the window and main
// share. The window only passes their paths; main checks every one exists
// (main/files/dropped.js) and adds them to the message as `@path` lines, the
// way Code Puppy's own composer does (main/engine/dropped-text.js).

/** Per message. */
export const MAX_DROPS = 20

/** A full Windows path is never longer than this (long-path names included). */
export const MAX_DROP_PATH_CHARS = 32_767

/**
 * The words of a message that is only dropped items, so it doesn't vanish
 * when the chat is reopened (like PICTURE_ONLY_TEXT). Never shown in the chat.
 */
export const DROP_ONLY_TEXT = '(Dropped in without a message.)'
