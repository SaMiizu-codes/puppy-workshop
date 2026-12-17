// The secure entry window's bridge: three calls and nothing else. The main window never gets it, and this window
// never gets the Workshop's bridge (see index.js).
import { contextBridge, ipcRenderer } from 'electron'
import { Channels } from '../shared/channels.js'

export function exposeSecretEntry() {
  contextBridge.exposeInMainWorld('secretEntry', {
    describe: () => ipcRenderer.invoke(Channels.SECRET_DESCRIBE),
    submit: (value) => ipcRenderer.invoke(Channels.SECRET_SUBMIT, value),
    cancel: () => ipcRenderer.invoke(Channels.SECRET_CANCEL),
  })
}
