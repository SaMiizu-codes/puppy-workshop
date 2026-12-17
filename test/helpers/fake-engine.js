// A stand-in for `code-puppy --web` for tests: the same guard (token header,
// Host, WebSocket token + Origin), the routes the Workshop calls, and turns
// replayed from the protocol-2 fixture recorded in M0
// (test/fixtures/engine/protocol-2.json). No dependencies: a tiny WebSocket
// server (RFC 6455 text frames) is built in.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'

export const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/engine/protocol-2.json', import.meta.url), 'utf8'))

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

function frame(text) {
  const payload = Buffer.from(text, 'utf8')
  const length = payload.length
  const header = length < 126 ? Buffer.from([0x81, length]) : length < 65536 ? Buffer.from([0x81, 126, length >> 8, length & 255]) : null
  if (header) return Buffer.concat([header, payload])
  const big = Buffer.alloc(10)
  big[0] = 0x81
  big[1] = 127
  big.writeBigUInt64BE(BigInt(length), 2)
  return Buffer.concat([big, payload])
}

/** Decode client frames (masked); calls onText for text frames, onClose for a close frame. */
function reader(onText, onClose) {
  let buffer = Buffer.alloc(0)
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f
      let length = buffer[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (buffer.length < 4) return
        length = buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (buffer.length < 10) return
        length = Number(buffer.readBigUInt64BE(2))
        offset = 10
      }
      const masked = (buffer[1] & 0x80) !== 0
      const total = offset + (masked ? 4 : 0) + length
      if (buffer.length < total) return
      const mask = masked ? buffer.subarray(offset, offset + 4) : null
      const data = Buffer.from(buffer.subarray(offset + (masked ? 4 : 0), total))
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4]
      buffer = buffer.subarray(total)
      if (opcode === 0x1) onText(data.toString('utf8'))
      if (opcode === 0x8) onClose()
    }
  }
}

/**
 * startFakeEngine({ token }) → { url, token, host, sessions, sockets, sent, close(), broadcast(msg) }.
 * `sent` records every API call ({ method, path, body }) for assertions.
 * `plugins`: a list ([{ name, status }]) to serve at /api/plugins; `/plugins disable NAME` switches one off. Without it the route is absent.
 * A message containing "go silent" is dropped the way a clashing plugin makes the real engine do it: the chat goes busy, then idle, no turn.
 */
export async function startFakeEngine({ token = 'f'.repeat(43), version = '1.0.6', snapshot = FIXTURE.snapshot, plugins = null } = {}) {
  const sockets = new Set()
  const sent = []
  const sessions = new Map() // id -> { id, title, workspace, items, running, questions, queue }
  let host = ''

  const broadcast = (message) => {
    for (const socket of sockets) socket.write(frame(JSON.stringify(message)))
  }
  const sessionSnapshot = (session) => ({ ...snapshot, type: 'snapshot', session: { id: session.id, title: session.title, workspace: session.workspace }, items: session.items, running: session.running, questions: session.questions, queue: [], version })

  const server = http.createServer(async (request, response) => {
    const body = await new Promise((resolve) => {
      let text = ''
      request.on('data', (chunk) => (text += chunk))
      request.on('end', () => resolve(text ? JSON.parse(text) : undefined))
    })
    const url = new URL(request.url, `http://${host}`)
    const reply = (status, json) => {
      response.writeHead(status, json === undefined ? {} : { 'content-type': 'application/json' })
      response.end(json === undefined ? '' : JSON.stringify(json))
    }
    if (request.headers.host !== host || request.headers['x-clai-token'] !== token) return reply(403)
    sent.push({ method: request.method, path: url.pathname + url.search, body })
    const parts = url.pathname.split('/').filter(Boolean) // api, sessions, id, action
    const session = parts[1] === 'sessions' && parts[2] ? sessions.get(decodeURIComponent(parts[2])) : null

    if (request.method === 'GET' && url.pathname === '/api/state') {
      if (snapshot?.session?.id && !sessions.has(snapshot.session.id)) {
        sessions.set(snapshot.session.id, { id: snapshot.session.id, title: null, workspace: 'C:\\fixture', items: [], running: false, questions: [] })
      }
      return reply(200, { ...snapshot, version })
    }
    if (plugins && request.method === 'GET' && url.pathname === '/api/plugins') return reply(200, plugins)
    if (request.method === 'GET' && url.pathname === '/api/commands/model/fields') {
      return reply(200, { title: 'Model', fields: [{ key: 'model', label: 'Model', value: 'test', choices: [{ value: 'test', label: 'test' }, { value: 'other', label: 'Other model' }] }] })
    }
    if (request.method === 'POST' && url.pathname === '/api/sessions/new') {
      const id = randomUUID()
      sessions.set(id, { id, title: null, workspace: body?.workspace ?? 'C:\\fixture', items: [], running: false, questions: [] })
      return reply(200, { id })
    }
    if (request.method === 'GET' && url.pathname === '/api/sessions') {
      const q = url.searchParams.get('q') ?? ''
      const rows = [...sessions.values()].filter((s) => !q || (s.title ?? '').includes(q))
      return reply(200, [{ key: 'C:\\fixture', folder: 'C:\\fixture', name: 'fixture', current: true, worktrees: [{ root: 'C:\\fixture', label: 'fixture', current: true, missing: false, sessions: rows.map((s) => ({ id: s.id, title: s.title, workspace: s.workspace, updated_at: '2026-12-12T00:00:00Z', created_at: '2026-12-12T00:00:00Z' })) }] }])
    }
    if (!session && parts[1] === 'sessions' && parts[2]) return reply(404, { detail: 'No such session.' })
    const action = parts.slice(3).join('/')
    if (session && request.method === 'GET' && action === 'state') return reply(200, sessionSnapshot(session))
    if (session && request.method === 'GET' && action === '') return reply(200, { id: session.id, title: session.title, workspace: session.workspace, items: session.items, openable: true, missing: false, owner_pid: null })
    if (session && request.method === 'POST' && action === 'open') return reply(200, { id: session.id })
    if (session && request.method === 'POST' && action === 'rename') {
      session.title = body.title
      return reply(204)
    }
    if (session && request.method === 'DELETE' && action === '') {
      sessions.delete(session.id)
      return reply(204)
    }
    if (session && request.method === 'POST' && action === 'input') {
      const typed = body.text.trim()
      // As the real engine (M0): a bare menu command only answers with its menu; other commands answer with a notice, no turn.
      if (typed === '/permissions') return reply(200, { menu: 'permissions' })
      const disabling = /^\/plugins disable (\S+)$/.exec(typed)
      for (const plugin of disabling && plugins ? plugins : []) if (plugin.name === disabling[1]) plugin.status = 'off'
      if (typed.startsWith('/')) {
        reply(200, { menu: null })
        setTimeout(() => broadcast({ session: session.id, type: 'notice', text: commandReply(typed), level: typed.startsWith('/oops') ? 'error' : 'info', command: typed, usage: null }), 10)
        return
      }
      replayTurn(session, body.text)
      return reply(200, { menu: null })
    }
    if (session && request.method === 'GET' && action === 'commands/permissions/fields') {
      return reply(200, { title: 'Permissions', fields: [{ key: 'mode', label: 'Mode', value: 'read-only', choices: [{ value: 'full' }, { value: 'auto' }, { value: 'read-only' }], description: 'What Code Puppy may do without asking.' }] })
    }
    if (session && request.method === 'POST' && action === 'interrupt') {
      const interrupted = session.running
      if (interrupted) endTurn(session, 'cancelled')
      return reply(200, { interrupted })
    }
    if (session && request.method === 'POST' && action.startsWith('questions/')) {
      const id = decodeURIComponent(action.slice('questions/'.length))
      session.questions = session.questions.filter((q) => q.id !== id)
      broadcast({ session: session.id, type: 'question_closed', id })
      if (!session.questions.length && session.running) endTurn(session, 'completed')
      return reply(204)
    }
    if (session && request.method === 'GET' && action === 'complete') return reply(200, FIXTURE.commands)
    return reply(404, { detail: 'Not Found' })
  })

  function commandReply(typed) {
    if (typed === '/agent list') return 'Agents (switch with /agent NAME, pin a model with /agent pin):\n* code-puppy  Code Puppy - The default agent\n  planning  Planning Agent - Plans things'
    if (typed.startsWith('/agent ')) return `Switched to Planning Agent (${typed.slice(7)}). It runs with the default model.`
    if (typed.startsWith('/oops')) return 'Unknown command: /oops'
    return `Done: ${typed}`
  }

  function replayTurn(session, text) {
    if (text.includes('go silent')) {
      const live = (busy) => ({ type: 'live', sessions: [{ id: session.id, state: busy ? 'running' : 'idle', busy, title: null, workspace: session.workspace }] })
      broadcast(live(true))
      setTimeout(() => broadcast(live(false)), 20)
      return
    }
    session.running = true
    const prompt = { id: `prompt${Date.now()}`, kind: 'user', text, name: '', args: '', state: 'done', output: '', exit_code: null, diffs: [], calls: [], by_user: false, images: [], run_id: randomUUID() }
    session.items.push(prompt)
    broadcast({ session: session.id, type: 'turn_started', item: prompt })
    for (const message of FIXTURE.thinkingTurn) {
      if (message.type === 'item' || message.type === 'text_delta') broadcast({ ...message, session: session.id })
    }
    session.items.push(...FIXTURE.thinkingState.items.filter((item) => item.kind === 'thinking' || item.kind === 'assistant'))
    if (text.includes('write')) {
      session.questions.push(FIXTURE.approval)
      broadcast({ session: session.id, type: 'question', questions: FIXTURE.approval })
      return
    }
    endTurn(session, 'completed')
  }

  function endTurn(session, outcome) {
    session.running = false
    for (const question of session.questions) broadcast({ session: session.id, type: 'question_closed', id: question.id })
    session.questions = []
    broadcast({ session: session.id, type: 'turn_ended', outcome, error: null, usage: { input_tokens: 50, output_tokens: 17, requests: 1 } })
  }

  server.on('upgrade', (request, socket) => {
    const url = new URL(request.url, `http://${host}`)
    const allowed = request.headers.host === host && request.headers.origin === `http://${host}` && url.searchParams.get('token') === token && url.pathname === '/ws'
    if (!allowed) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    const accept = createHash('sha1').update(request.headers['sec-websocket-key'] + WS_GUID).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    sockets.add(socket)
    socket.on('data', reader(() => {}, () => socket.end()))
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => sockets.delete(socket))
    socket.write(frame(JSON.stringify({ ...snapshot, version })))
    socket.write(frame(JSON.stringify({ type: 'live', sessions: [] })))
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  host = `127.0.0.1:${server.address().port}`
  return {
    url: `http://${host}/`,
    token,
    host,
    sessions,
    sockets,
    sent,
    broadcast,
    /** Drop every socket the way the engine does for a client that fell behind (1013). */
    resync() {
      for (const socket of sockets) socket.end(Buffer.from([0x88, 2, 0x03, 0xf5]))
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy()
        server.close(resolve)
      }),
  }
}
