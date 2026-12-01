const configuredBase = import.meta.env.VITE_API_BASE_URL
const API_BASE = (configuredBase && configuredBase !== 'disabled' ? configuredBase : '').replace(/\/+$/, '')

export const isApiConfigured = configuredBase !== 'disabled'

async function request(path, { method = 'GET', body, allowUnauthorized = false } = {}) {
  if (!isApiConfigured) throw new Error('backend-not-configured')
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (allowUnauthorized && response.status === 401) return null
  if (!response.ok) {
    let message = `request-failed-${response.status}`
    try {
      const result = await response.json()
      if (typeof result.error === 'string') message = result.error
    } catch {
      // Keep the HTTP status when the server does not return a JSON error.
    }
    throw new Error(message)
  }
  if (response.status === 204) return null
  return response.json()
}

export const api = {
  session: () => request('/api/auth/session', { allowUnauthorized: true }),
  register: (name, email, password) => request('/api/auth/register', { method: 'POST', body: { name, email, password } }),
  login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  updateAccount: (profile) => request('/api/account', { method: 'PATCH', body: profile }),
  contributions: () => request('/api/contributions'),
  contribute: (reading) => request('/api/contributions', { method: 'POST', body: reading }),
  deleteContributions: () => request('/api/contributions', { method: 'DELETE' }),
  mapContributions: () => request('/api/map/contributions'),
}
