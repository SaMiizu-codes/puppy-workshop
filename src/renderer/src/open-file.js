// How a file the puppy names in a reply (`src/App.jsx:42`) opens in the user's editor:
// { open(path, line), folder (the project's folder, for full paths) }, or
// null where there is no project. Only opens; nothing is sent anywhere.
import { createContext } from 'react'

export const OpenFileContext = createContext(null)
