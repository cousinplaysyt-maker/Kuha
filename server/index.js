import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scrypt as scryptCallback, createHash, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdirSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'

const scrypt = promisify(scryptCallback)
const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const BODY_LIMIT = 32 * 1024
const PASSWORD_BYTES = 64
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const CARRIERS = new Set(['Smart', 'Globe', 'DITO'])
const ENVIRONMENTS = new Set(['indoor', 'transit', 'outdoor', 'weather'])
const NETWORK_TYPES = new Set(['slow-2g', '2g', '3g', '4g', '5g'])

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email }
}

function send(response, status, value, headers = {}) {
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    ...headers,
  })
  if (status === 204) response.end()
  else {
    response.end(JSON.stringify(value))
  }
}

function json(response, status, value, headers) {
  send(response, status, value, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
}

function setCookie(token, secure) {
  const attributes = [`kuha_session=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${SESSION_MS / 1000}`]
  if (secure) attributes.push('Secure')
  return attributes.join('; ')
}

function clearCookie(secure) {
  return `kuha_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`
}

function readCookie(request) {
  const pair = (request.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('kuha_session='))
  return pair ? pair.slice('kuha_session='.length) : ''
}

function expectedOrigin(request, configuredOrigin) {
  if (configuredOrigin) return configuredOrigin.replace(/\/+$/, '')
  const protocol = request.socket.encrypted ? 'https' : 'http'
  return `${protocol}://${request.headers.host}`
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > BODY_LIMIT) throw Object.assign(new Error('request-too-large'), { status: 413 })
    chunks.push(chunk)
  }
  if (!size) throw Object.assign(new Error('invalid-request'), { status: 400 })
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid-request')
    return body
  } catch {
    throw Object.assign(new Error('invalid-json'), { status: 400 })
  }
}

function validString(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

export function createApiServer({
  databasePath = process.env.KUHA_DB_PATH || resolve('data', 'kuha.sqlite'),
  publicOrigin = process.env.KUHA_PUBLIC_ORIGIN || '',
  secureCookies = process.env.NODE_ENV === 'production',
} = {}) {
  mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS contributions (
      id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      carrier TEXT NOT NULL,
      environment TEXT NOT NULL,
      captured_at TEXT NOT NULL,
      effective_type TEXT,
      downlink_mbps REAL,
      rtt_ms INTEGER,
      latitude REAL,
      longitude REAL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS contributions_created ON contributions(created_at);
  `)

  const limits = new Map()
  let activePasswordJobs = 0
  const hashPassword = async (password, salt) => {
    if (activePasswordJobs >= 4) throw Object.assign(new Error('too-many-requests'), { status: 429 })
    activePasswordJobs += 1
    try {
      return await scrypt(password, salt, PASSWORD_BYTES, SCRYPT_OPTIONS)
    } finally {
      activePasswordJobs -= 1
    }
  }
  const allowRequest = (request) => {
    const now = Date.now()
    const key = request.socket.remoteAddress || 'unknown'
    const current = limits.get(key)
    if (!current || current.until <= now) {
      limits.set(key, { count: 1, until: now + 15 * 60 * 1000 })
      if (limits.size > 2000) {
        for (const [ip, record] of limits) if (record.until <= now) limits.delete(ip)
      }
      return true
    }
    current.count += 1
    return current.count <= 20
  }

  const findUserForRequest = (request) => {
    const token = readCookie(request)
    if (!token || token.length > 128) return null
    const row = db.prepare(`
      SELECT users.id, users.name, users.email
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hashToken(token), Date.now())
    return row || null
  }

  const issueSession = (user, response) => {
    const token = randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(hashToken(token), user.id, Date.now() + SESSION_MS)
    response.setHeader('Set-Cookie', setCookie(token, secureCookies))
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      if (!url.pathname.startsWith('/api/')) return

      const writeRequest = ['POST', 'DELETE', 'PATCH'].includes(request.method)
      if (writeRequest && request.headers.origin !== expectedOrigin(request, publicOrigin)) {
        json(response, 403, { error: 'origin-not-allowed' })
        return
      }

      if (((request.method === 'POST' && ['/api/auth/login', '/api/auth/register'].includes(url.pathname))
        || (request.method === 'PATCH' && url.pathname === '/api/account')) && !allowRequest(request)) {
        json(response, 429, { error: 'too-many-requests' }, { 'Retry-After': '900' })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/auth/session') {
        const user = findUserForRequest(request)
        if (!user) {
          json(response, 200, { user: null }, { 'Set-Cookie': clearCookie(secureCookies) })
          return
        }
        json(response, 200, { user: publicUser(user) })
        return
      }

      if (request.method === 'POST' && ['/api/auth/register', '/api/auth/login'].includes(url.pathname)) {
        const body = await readJson(request)
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        if (url.pathname.endsWith('/register')) {
          const name = typeof body.name === 'string' ? body.name.trim() : ''
          if (!validString(name, 80) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
            || typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
            json(response, 400, { error: 'invalid-registration' })
            return
          }
          const salt = randomBytes(16)
          const passwordHash = await hashPassword(body.password, salt)
          let result
          try {
            result = db.prepare(`
              INSERT INTO users (name, email, password_salt, password_hash, created_at)
              VALUES (?, ?, ?, ?, ?)
            `).run(name, email, salt.toString('hex'), passwordHash.toString('hex'), new Date().toISOString())
          } catch (error) {
            if (String(error.message).includes('UNIQUE')) {
              json(response, 409, { error: 'email-already-registered' })
              return
            }
            throw error
          }
          const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(Number(result.lastInsertRowid))
          issueSession(user, response)
          json(response, 201, { user: publicUser(user) })
          return
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
          || typeof body.password !== 'string' || body.password.length > 128) {
          json(response, 400, { error: 'invalid-credentials' })
          return
        }
        const user = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email)
        const salt = user ? Buffer.from(user.password_salt, 'hex') : Buffer.alloc(16)
        const expected = user ? Buffer.from(user.password_hash, 'hex') : Buffer.alloc(PASSWORD_BYTES)
        const actual = await hashPassword(body.password, salt)
        const authenticated = timingSafeEqual(actual, expected) && Boolean(user)
        if (!authenticated) {
          json(response, 401, { error: 'invalid-credentials' })
          return
        }
        issueSession(user, response)
        json(response, 200, { user: publicUser(user) })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/auth/logout') {
        const token = readCookie(request)
        if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
        json(response, 204, null, { 'Set-Cookie': clearCookie(secureCookies) })
        return
      }

      if (request.method === 'PATCH' && url.pathname === '/api/account') {
        const sessionUser = findUserForRequest(request)
        if (!sessionUser) {
          json(response, 401, { error: 'unauthenticated' })
          return
        }
        const body = await readJson(request)
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        if (!validString(name, 80)) {
          json(response, 400, { error: 'invalid-account-update' })
          return
        }
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(sessionUser.id)
        if (body.newPassword !== undefined) {
          if (typeof body.newPassword !== 'string' || body.newPassword.length < 8 || body.newPassword.length > 128
            || typeof body.currentPassword !== 'string') {
            json(response, 400, { error: 'invalid-password-update' })
            return
          }
          const currentHash = await hashPassword(body.currentPassword, Buffer.from(user.password_salt, 'hex'))
          if (!timingSafeEqual(currentHash, Buffer.from(user.password_hash, 'hex'))) {
            json(response, 401, { error: 'current-password-incorrect' })
            return
          }
          const salt = randomBytes(16)
          const passwordHash = await hashPassword(body.newPassword, salt)
          db.prepare('UPDATE users SET name = ?, password_salt = ?, password_hash = ? WHERE id = ?')
            .run(name, salt.toString('hex'), passwordHash.toString('hex'), user.id)
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
          const updated = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(user.id)
          issueSession(updated, response)
          json(response, 200, { user: publicUser(updated) })
          return
        }
        db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, user.id)
        const updated = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(user.id)
        json(response, 200, { user: publicUser(updated) })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/map/contributions') {
        const contributions = db.prepare(`
          SELECT id, carrier, environment, captured_at AS capturedAt, effective_type AS effectiveType,
            downlink_mbps AS downlinkMbps, rtt_ms AS rttMs, latitude, longitude
          FROM contributions WHERE latitude IS NOT NULL AND longitude IS NOT NULL
          ORDER BY captured_at DESC LIMIT 5000
        `).all()
        json(response, 200, { contributions })
        return
      }

      if (request.method === 'GET' && url.pathname === '/api/contributions') {
        const user = findUserForRequest(request)
        if (!user) {
          json(response, 401, { error: 'unauthenticated' })
          return
        }
        const contributions = db.prepare(`
          SELECT id, carrier, environment, captured_at AS capturedAt, effective_type AS effectiveType,
            downlink_mbps AS downlinkMbps, rtt_ms AS rttMs, latitude, longitude
          FROM contributions WHERE user_id = ? ORDER BY captured_at DESC
        `).all(user.id)
        json(response, 200, { contributions })
        return
      }

      if (request.method === 'POST' && url.pathname === '/api/contributions') {
        const user = findUserForRequest(request)
        if (!user) {
          json(response, 401, { error: 'unauthenticated' })
          return
        }
        const body = await readJson(request)
        const capturedAt = Date.parse(body.capturedAt)
        const hasLatitude = Number.isFinite(body.latitude)
        const hasLongitude = Number.isFinite(body.longitude)
        const coordinatesValid = hasLatitude === hasLongitude
          && (!hasLatitude || (Math.abs(body.latitude) <= 90 && Math.abs(body.longitude) <= 180))
        if (!validString(body.id, 100) || !CARRIERS.has(body.carrier) || !ENVIRONMENTS.has(body.environment)
          || !Number.isFinite(capturedAt) || capturedAt > Date.now() + 5 * 60 * 1000
          || !coordinatesValid
          || (body.effectiveType != null && !NETWORK_TYPES.has(body.effectiveType))
          || (body.downlinkMbps != null && (!Number.isFinite(body.downlinkMbps) || body.downlinkMbps < 0 || body.downlinkMbps > 10000))
          || (body.rttMs != null && (!Number.isInteger(body.rttMs) || body.rttMs < 0 || body.rttMs > 60000))) {
          json(response, 400, { error: 'invalid-contribution' })
          return
        }
        const contribution = {
          id: body.id,
          carrier: body.carrier,
          environment: body.environment,
          capturedAt: new Date(capturedAt).toISOString(),
          effectiveType: body.effectiveType || null,
          downlinkMbps: body.downlinkMbps ?? null,
          rttMs: body.rttMs ?? null,
          latitude: hasLatitude ? body.latitude : null,
          longitude: hasLongitude ? body.longitude : null,
        }
        try {
          db.prepare(`
            INSERT INTO contributions (
              id, user_id, carrier, environment, captured_at, effective_type,
              downlink_mbps, rtt_ms, latitude, longitude, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            contribution.id, user.id, contribution.carrier, contribution.environment, contribution.capturedAt,
            contribution.effectiveType, contribution.downlinkMbps, contribution.rttMs,
            contribution.latitude, contribution.longitude, new Date().toISOString(),
          )
        } catch (error) {
          if (String(error.message).includes('UNIQUE')) {
            json(response, 409, { error: 'duplicate-contribution' })
            return
          }
          throw error
        }
        json(response, 201, { contribution })
        return
      }

      if (request.method === 'DELETE' && url.pathname === '/api/contributions') {
        const user = findUserForRequest(request)
        if (!user) {
          json(response, 401, { error: 'unauthenticated' })
          return
        }
        db.prepare('DELETE FROM contributions WHERE user_id = ?').run(user.id)
        json(response, 204, null)
        return
      }

      json(response, 404, { error: 'not-found' })
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 500
      if (status >= 500) console.error('Kuha API request failed:', error.message)
      if (!response.headersSent) json(response, status, { error: status === 500 ? 'internal-error' : error.message })
      else response.destroy()
    }
  })

  return {
    server,
    close() {
      db.close()
    },
  }
}

export function createStaticHandler(root = resolve('dist')) {
  const staticRoot = resolve(root)
  const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  }
  return async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost')
      const requestedPath = decodeURIComponent(url.pathname)
      const candidate = resolve(staticRoot, `.${requestedPath}`)
      const safe = candidate === staticRoot || candidate.startsWith(`${staticRoot}${sep}`)
      const file = safe && extname(candidate) ? candidate : resolve(staticRoot, 'index.html')
      const { readFile } = await import('node:fs/promises')
      const contents = await readFile(file)
      response.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
        'X-Frame-Options': 'DENY',
        'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      })
      response.end(contents)
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Run the frontend build first (`npm run build`).')
    }
  }
}

export function startServer({ port = Number(process.env.PORT || 4174), apiOnly = false } = {}) {
  const api = createApiServer()
  const staticHandler = apiOnly ? null : createStaticHandler()
  api.server.on('request', (request, response) => {
    if (!request.url.startsWith('/api/')) {
      if (staticHandler && request.method === 'GET') staticHandler(request, response)
      else json(response, 404, { error: 'not-found' })
    }
  })
  api.server.listen(port, '0.0.0.0', () => {
    console.log(`Kuha ${apiOnly ? 'API' : 'app'} listening on http://localhost:${port}`)
  })
  const stop = () => api.server.close(() => {
    api.close()
    process.exit(0)
  })
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  return api
}
