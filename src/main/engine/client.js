// Talking to a running engine: its JSON API (token in the `x-clai-token`
// header) and its one WebSocket (`/ws?protocol=2&token=…`, from the engine's
// own origin). Lives in the main process only: the token never reaches the
// window. Knows nothing about what the messages mean (see adapters/).
import { EventEmitter } from 'node:events'

export const WIRE_PROTOCOL = 2
const TOKEN_HEADER = 'x-clai-token'
/** The engine closes a socket that fell too far behind with 1013; the client reconnects for a fresh snapshot. */
const RESYNC = 1013
const RECONNECT_DELAYS_MS = [250, 1000, 3000, 10_000]

export class EngineRequestError extends Error {
  constructor(status, detail, path) {
    super(detail || `Code Puppy answered ${status} for ${path}.`)
    this.name = 'EngineRequestError'
    this.status = status
    this.path = path
  }
}

/** The text of an error body: FastAPI's `{"detail": ...}`, or the plain text. */
function detailOf(text) {
  try {
    const parsed = JSON.parse(text)
    if (typeof parsed?.detail === 'string') return parsed.detail
    if (Array.isArray(parsed?.detail)) return parsed.detail.map((item) => item?.msg ?? '').filter(Boolean).join('; ')
  } catch {}
  return text.slice(0, 500)
}

/**
 * Events: 'message' (one parsed engine message), 'open', 'close' { code, willReconnect }.
 * `fetchImpl` / `WebSocketImpl` are injectable for tests.
 */
export class EngineClient extends EventEmitter {
  #base
  #token
  #fetch
  #WebSocket
  #socket = null
  #watched = []
  #closedByUs = false
  #attempt = 0
  #reconnectTimer = null

  constructor({ url, token, fetchImpl = globalThis.fetch, WebSocketImpl = globalThis.WebSocket }) {
    super()
    this.#base = new URL(url)
    this.#token = token
    this.#fetch = fetchImpl
    this.#WebSocket = WebSocketImpl
  }

  get origin() {
    return `http://${this.#base.host}`
  }

  get connected() {
    return this.#socket?.readyState === 1
  }

  /** One API call; resolves to the parsed JSON (or null for 204), throws EngineRequestError otherwise. */
  async request(method, path, body) {
    const response = await this.#fetch(new URL(path, this.#base), {
      method,
      headers: { [TOKEN_HEADER]: this.#token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    if (!response.ok) throw new EngineRequestError(response.status, detailOf(text), path)
    if (!text) return null
    return JSON.parse(text)
  }

  get = (path) => this.request('GET', path)
  post = (path, body) => this.request('POST', path, body)
  put = (path, body) => this.request('PUT', path, body)
  delete = (path) => this.request('DELETE', path)

  /** Raw bytes of a route (images), with the token. */
  async bytes(path) {
    const response = await this.#fetch(new URL(path, this.#base), { headers: { [TOKEN_HEADER]: this.#token } })
    if (!response.ok) throw new EngineRequestError(response.status, detailOf(await response.text()), path)
    return { mediaType: response.headers.get('content-type') ?? 'application/octet-stream', data: Buffer.from(await response.arrayBuffer()) }
  }

  /** Open the event socket; resolves once it is open. Reconnects by itself until close(). */
  connect() {
    this.#closedByUs = false
    return new Promise((resolve, reject) => {
      const url = `ws://${this.#base.host}/ws?protocol=${WIRE_PROTOCOL}&token=${encodeURIComponent(this.#token)}`
      let socket
      try {
        // Node's WebSocket (undici) takes headers as a second-argument option; the engine checks Origin.
        socket = new this.#WebSocket(url, { headers: { Origin: this.origin } })
      } catch (error) {
        reject(error)
        return
      }
      this.#socket = socket
      let opened = false
      socket.addEventListener('open', () => {
        opened = true
        this.#attempt = 0
        if (this.#watched.length) this.#send({ type: 'watch', sessions: this.#watched })
        this.emit('open')
        resolve()
      })
      socket.addEventListener('message', (event) => {
        let message
        try {
          message = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8'))
        } catch {
          return
        }
        this.emit('message', message)
      })
      socket.addEventListener('close', (event) => {
        if (this.#socket === socket) this.#socket = null
        const willReconnect = !this.#closedByUs
        this.emit('close', { code: event.code, willReconnect })
        if (!opened) reject(new Error(`Code Puppy refused the connection (${event.code}).`))
        if (willReconnect) this.#scheduleReconnect(event.code === RESYNC ? 0 : undefined)
      })
    })
  }

  /** Stream these sessions' messages (the engine sends only the default session's until told). */
  watch(sessionIds) {
    this.#watched = [...new Set(sessionIds)].filter(Boolean)
    this.#send({ type: 'watch', sessions: this.#watched })
  }

  close() {
    this.#closedByUs = true
    clearTimeout(this.#reconnectTimer)
    this.#socket?.close()
    this.#socket = null
  }

  #send(message) {
    if (this.connected) this.#socket.send(JSON.stringify(message))
  }

  #scheduleReconnect(delay) {
    clearTimeout(this.#reconnectTimer)
    const wait = delay ?? RECONNECT_DELAYS_MS[Math.min(this.#attempt, RECONNECT_DELAYS_MS.length - 1)]
    this.#attempt++
    this.#reconnectTimer = setTimeout(() => {
      if (!this.#closedByUs) this.connect().catch(() => {})
    }, wait)
  }
}
