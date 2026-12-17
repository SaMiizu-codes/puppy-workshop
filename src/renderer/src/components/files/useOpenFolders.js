// Which folders are open in the Files tab's tree. Kept beside the editor's
// tabs (ChatScreen), so a look at the chat doesn't fold everything up again.
// `reveal(path)` opens the folders leading to a file (opened from a chat
// reply, or just created) and leaves every other folder as she left it.
import { useCallback, useState } from 'react'
import { isOpenIn, revealedFolders, toggledFolder } from '../../files-view.js'

export function useOpenFolders() {
  const [open, setOpen] = useState(() => new Set())
  // Counts reveals, so the open file's row scrolls into view even when nothing had to open.
  const [revealed, setRevealed] = useState(0)

  const toggle = useCallback((folder) => setOpen((was) => toggledFolder(was, folder)), [])
  const reveal = useCallback((relative) => {
    setOpen((was) => revealedFolders(was, relative))
    setRevealed((count) => count + 1)
  }, [])

  return { isOpen: (folder) => isOpenIn(open, folder), toggle, reveal, revealed }
}
