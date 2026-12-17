// Where a program really is, before the Workshop runs it.
//
// Node (libuv) looks for a bare name like "taskkill" in the folder it runs in
// FIRST, and ignores NoDefaultCurrentDirectoryInExePath. So a program planted
// in a project would be what runs. The Workshop therefore never starts a
// program by bare name: always by its full path.
import path from 'node:path'

/** Full path of a Windows tool in System32 (taskkill, where...). */
export const systemProgram = (name, env = process.env) => path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', `${name}.exe`)
