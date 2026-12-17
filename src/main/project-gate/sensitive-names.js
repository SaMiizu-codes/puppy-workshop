// Folders a project can never be inside of: tools' own data and where logins
// and keys are kept. Checked when a project folder is opened (project-gate.js).
// Matching uses the name's skeleton (see path-rules.js), so case, full-width
// letters and look-alike letters don't get around it.
import { skeleton } from './path-rules.js'
import { Blocked, refusal } from './refusals.js'

const PROTECTED_FOLDERS = new Map([
  ['.git', 'Git\u2019s own folder (history, settings and sometimes saved logins)'],
  ['.ssh', 'where SSH keys are kept'],
  ['.aws', 'where Amazon Web Services logins are kept'],
  ['.azure', 'where Azure logins are kept'],
  ['.gnupg', 'where GPG keys are kept'],
  ['.docker', 'where Docker logins are kept'],
  ['.kube', 'where Kubernetes logins are kept'],
  ['.code_puppy', 'Code Puppy\u2019s own settings, logins and saved chats'],
  ['.svn', 'Subversion\u2019s own folder'],
  ['.hg', 'Mercurial\u2019s own folder'],
])

/** A protected folder (like .git or .ssh) among `names`, or null. */
export function protectedFolderIn(names) {
  for (const name of names) {
    const what = PROTECTED_FOLDERS.get(skeleton(name))
    if (what) return refusal(Blocked.SENSITIVE, `"${name}" is ${what}.`)
  }
  return null
}
