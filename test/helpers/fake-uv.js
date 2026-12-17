// Stands in for `uv` in the updates e2e (WORKSHOP_TEST_UV): records the arguments
// it was given (one JSON line per call in WORKSHOP_TEST_UV_LOG) and installs nothing.
import { appendFileSync } from 'node:fs'

appendFileSync(process.env.WORKSHOP_TEST_UV_LOG, `${JSON.stringify(process.argv.slice(2))}\n`)
console.log('Resolved 1 package (stand-in: nothing was installed)')
