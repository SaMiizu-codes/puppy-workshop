// `npm run e2e:dark`: the same real-window suites, in the dark Workshop
// (harness.js RUN_THEME). Stops at the first suite that fails.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const suites = ['native.e2e.js', 'workshop.e2e.js', 'chats.e2e.js', 'layout.e2e.js', 'updates.e2e.js', 'providers.e2e.js', 'first-launch.e2e.js']
for (const suite of suites) {
  const file = fileURLToPath(new URL(suite, import.meta.url))
  const { status } = spawnSync(process.execPath, [file], { stdio: 'inherit', env: { ...process.env, WORKSHOP_E2E_THEME: 'dark' } })
  if (status !== 0) process.exit(status ?? 1)
}
