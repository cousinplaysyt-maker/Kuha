import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApiServer } from './index.js'

test('accounts own contributions; duplicate IDs and invalid records are rejected', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'kuha-api-'))
  const api = createApiServer({
    databasePath: join(directory, 'test.sqlite'),
    publicOrigin: 'http://localhost',
    secureCookies: true,
  })
  await new Promise((resolve) => api.server.listen(0, '127.0.0.1', resolve))
  const address = api.server.address()
  const base = `http://127.0.0.1:${address.port}`
  const origin = 'http://localhost'
  const call = (path, { method = 'GET', body, cookie } = {}) => fetch(`${base}${path}`, {
    method,
    headers: {
      Origin: origin,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  try {
    const registration = await call('/api/auth/register', {
      method: 'POST',
      body: { name: 'Kuha Test', email: 'test@example.com', password: 'strong-pass-123' },
    })
    assert.equal(registration.status, 201)
    assert.match(registration.headers.get('set-cookie'), /; Secure/)
    const cookie = registration.headers.get('set-cookie').split(';')[0]
    assert.equal((await (await call('/api/auth/session', { cookie })).json()).user.email, 'test@example.com')
    assert.equal((await call('/api/auth/register', {
      method: 'POST',
      body: { name: 'Duplicate', email: 'TEST@example.com', password: 'strong-pass-123' },
    })).status, 409)
    assert.equal((await fetch(`${base}/api/auth/logout`, {
      method: 'POST', headers: { Origin: 'https://other.example', Cookie: cookie },
    })).status, 403)

    const contribution = {
      id: 'reading-1',
      capturedAt: new Date().toISOString(),
      carrier: 'Smart',
      environment: 'outdoor',
      effectiveType: '4g',
      downlinkMbps: 12.5,
      rttMs: 80,
      latitude: 10.315,
      longitude: 123.885,
    }
    const created = await call('/api/contributions', { method: 'POST', body: contribution, cookie })
    assert.equal(created.status, 201)
    assert.deepEqual((await created.json()).contribution, contribution)
    assert.equal((await call('/api/contributions', { method: 'POST', body: contribution, cookie })).status, 409)

    const invalid = await call('/api/contributions', {
      method: 'POST', body: { ...contribution, carrier: 'MadeUp' }, cookie,
    })
    assert.equal(invalid.status, 400)
    assert.equal((await (await call('/api/contributions')).json()).error, 'unauthenticated')

    const publicMap = await (await call('/api/map/contributions')).json()
    assert.equal(publicMap.contributions.length, 1)
    assert.equal('user_id' in publicMap.contributions[0], false)
    assert.equal('email' in publicMap.contributions[0], false)

    assert.equal((await call('/api/auth/logout', { method: 'POST', cookie })).status, 204)
    assert.deepEqual(await (await call('/api/auth/session', { cookie })).json(), { user: null })
    const login = await call('/api/auth/login', {
      method: 'POST', body: { email: 'TEST@example.com', password: 'strong-pass-123' },
    })
    assert.equal(login.status, 200)
    let firstUserCookie = login.headers.get('set-cookie').split(';')[0]
    assert.equal((await (await call('/api/contributions', { cookie: firstUserCookie })).json()).contributions.length, 1)
    const wrongPassword = await call('/api/account', {
      method: 'PATCH',
      body: { name: 'Updated Name', currentPassword: 'wrong-password', newPassword: 'new-secret-789' },
      cookie: firstUserCookie,
    })
    assert.equal(wrongPassword.status, 401)
    const profileUpdate = await call('/api/account', {
      method: 'PATCH',
      body: { name: 'Updated Name', currentPassword: 'strong-pass-123', newPassword: 'new-secret-789' },
      cookie: firstUserCookie,
    })
    assert.equal(profileUpdate.status, 200)
    assert.equal((await profileUpdate.json()).user.name, 'Updated Name')
    firstUserCookie = profileUpdate.headers.get('set-cookie').split(';')[0]
    assert.equal((await call('/api/auth/login', {
      method: 'POST', body: { email: 'test@example.com', password: 'strong-pass-123' },
    })).status, 401)
    assert.equal((await call('/api/auth/login', {
      method: 'POST', body: { email: 'test@example.com', password: 'new-secret-789' },
    })).status, 200)

    const secondRegistration = await call('/api/auth/register', {
      method: 'POST',
      body: { name: 'Another User', email: 'another@example.com', password: 'different-pass-456' },
    })
    assert.equal(secondRegistration.status, 201)
    const secondUserCookie = secondRegistration.headers.get('set-cookie').split(';')[0]
    assert.equal((await (await call('/api/contributions', { cookie: secondUserCookie })).json()).contributions.length, 0)
    assert.equal((await call('/api/contributions', { method: 'DELETE', cookie: secondUserCookie })).status, 204)
    assert.equal((await (await call('/api/contributions', { cookie: firstUserCookie })).json()).contributions.length, 1)
  } finally {
    await new Promise((resolve, reject) => api.server.close((error) => error ? reject(error) : resolve()))
    api.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
