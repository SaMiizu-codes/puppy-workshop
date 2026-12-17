// A stand-in for the `code-puppy` executable, run as `node fake-engine-process.js
// [mode] --web --port 0 --token-file FILE` by EngineProcess tests. Modes:
//   ready     print the ready line with a loopback address, then stay up
//   remote    print the ready line with a non-local address
//   crash     exit with code 3 before printing anything
//   silent    never print the ready line
import { readFileSync } from 'node:fs'

const [mode, ...rest] = process.argv.slice(2)
const tokenFile = rest[rest.indexOf('--token-file') + 1]
const token = readFileSync(tokenFile, 'utf8')
if (token.length < 32) process.exit(9)

if (mode === 'crash') process.exit(3)
if (mode === 'ready') console.log('Web UI running at http://127.0.0.1:65000/')
if (mode === 'remote') console.log('Web UI running at http://192.168.1.20:65000/')
setInterval(() => {}, 1000)
