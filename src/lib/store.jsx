import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { DICT } from './i18n.js'
import { api, isApiConfigured } from './api.js'
import { CARRIERS } from './data.js'

const Ctx = createContext(null)
const KEY = 'kuha-preferences-v2'
const LEGACY_KEY = 'kuha-state-v1'
const DEFAULTS = { lang: 'en', carrier: 'Smart', fuzz: true, user: null, readings: [], last: null }

function readPreferences() {
  try {
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    // Continue when browser storage is restricted.
  }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}')
    return {
      ...DEFAULTS,
      lang: saved.lang === 'tl' ? 'tl' : 'en',
      carrier: CARRIERS.includes(saved.carrier) ? saved.carrier : DEFAULTS.carrier,
      fuzz: typeof saved.fuzz === 'boolean' ? saved.fuzz : DEFAULTS.fuzz,
      last: saved.last && Number.isFinite(saved.last.ts) ? saved.last : null,
    }
  } catch {
    return DEFAULTS
  }
}

function recordsFrom(result) {
  const records = Array.isArray(result) ? result : result?.contributions
  if (!Array.isArray(records)) throw new Error('invalid-contributions-response')
  return records
}

export function AppProvider({ children }) {
  const [s, setS] = useState(readPreferences)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [authReady, setAuthReady] = useState(!isApiConfigured)
  const [apiReady, setApiReady] = useState(false)
  const [authError, setAuthError] = useState('')
  const [contributionsLoading, setContributionsLoading] = useState(false)
  const [mapReadings, setMapReadings] = useState([])
  const [mapLoading, setMapLoading] = useState(isApiConfigured)
  const [mapError, setMapError] = useState('')

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        lang: s.lang, carrier: s.carrier, fuzz: s.fuzz, last: s.last,
      }))
    } catch {
      // Preferences and an unsubmitted scan are optional if storage is unavailable.
    }
  }, [s.lang, s.carrier, s.fuzz, s.last])

  const set = useCallback((patch) => {
    setS((old) => ({ ...old, ...(typeof patch === 'function' ? patch(old) : patch) }))
  }, [])

  const t = useCallback((key, values) => {
    let text = (DICT[s.lang] || DICT.en)[key] ?? DICT.en[key] ?? key
    if (values) for (const name in values) text = text.replace(`{${name}}`, values[name])
    return text
  }, [s.lang])

  const refreshContributions = useCallback(async () => {
    setContributionsLoading(true)
    try {
      const result = await api.contributions()
      set({ readings: recordsFrom(result) })
    } finally {
      setContributionsLoading(false)
    }
  }, [set])

  useEffect(() => {
    if (!isApiConfigured) return
    let active = true
    api.mapContributions()
      .then((result) => { if (active) setMapReadings(recordsFrom(result)) })
      .catch(() => { if (active) setMapError('map-unavailable') })
      .finally(() => { if (active) setMapLoading(false) })
    api.session()
      .then(async (result) => {
        if (!active) return
        setApiReady(true)
        const user = result?.user || null
        set({ user })
        if (user) {
          setContributionsLoading(true)
          try {
            const records = await api.contributions()
            if (active) set({ readings: recordsFrom(records) })
          } catch (error) {
            if (active) setAuthError(error.message)
          } finally {
            if (active) setContributionsLoading(false)
          }
        }
      })
      .catch((error) => {
        if (active) {
          setApiReady(false)
          setAuthError(error.message)
        }
      })
      .finally(() => { if (active) setAuthReady(true) })
    return () => { active = false }
  }, [set])

  const authenticate = useCallback(async (mode, name, email, password) => {
    setAuthError('')
    const result = mode === 'register'
      ? await api.register(name, email, password)
      : await api.login(email, password)
    if (!result?.user) throw new Error('invalid-auth-response')
    set({ user: result.user })
    await refreshContributions()
    return result.user
  }, [refreshContributions, set])

  const logout = useCallback(async () => {
    setAuthError('')
    await api.logout()
    set({ user: null, readings: [] })
  }, [set])

  const updateAccount = useCallback(async (profile) => {
    const result = await api.updateAccount(profile)
    if (!result?.user) throw new Error('invalid-account-response')
    set({ user: result.user })
    return result.user
  }, [set])

  const contributeReading = useCallback(async ({ reading, carrier, env }) => {
    if (!s.user) throw new Error('sign-in-required')
    if (!reading?.id || !Number.isFinite(reading.ts) || !['Smart', 'Globe', 'DITO'].includes(carrier)) {
      throw new Error('invalid-reading')
    }
    const lat = reading.lat
    const lng = reading.lng
    const rounded = (value) => s.fuzz ? Math.round(value * 2000) / 2000 : value
    const submitted = {
      id: reading.id,
      capturedAt: new Date(reading.ts).toISOString(),
      carrier,
      environment: env,
      effectiveType: reading.effectiveType,
      downlinkMbps: reading.downlink,
      rttMs: reading.rtt,
      ...(Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: rounded(lat), longitude: rounded(lng) } : {}),
    }
    const result = await api.contribute(submitted)
    const contribution = result?.contribution
    if (!contribution) throw new Error('invalid-contribution-response')
    set((old) => ({ readings: [...old.readings, contribution] }))
    if (Number.isFinite(contribution.latitude) && Number.isFinite(contribution.longitude)) {
      setMapReadings((old) => [contribution, ...old.filter((item) => item.id !== contribution.id)])
    }
    return contribution
  }, [s.fuzz, s.user, set])

  const refreshMap = useCallback(async () => {
    setMapError('')
    setMapLoading(true)
    try {
      const result = await api.mapContributions()
      setMapReadings(recordsFrom(result))
    } catch (error) {
      setMapError(error.message)
    } finally {
      setMapLoading(false)
    }
  }, [])

  const clearMine = useCallback(async () => {
    await api.deleteContributions()
    set({ readings: [] })
    await refreshMap()
  }, [refreshMap, set])

  const value = {
    ...s,
    set,
    t,
    mine: s.readings,
    online,
    authReady,
    authError,
    setAuthError,
    apiConfigured: isApiConfigured,
    apiReady,
    contributionsLoading,
    mapReadings,
    mapLoading,
    mapError,
    authenticate,
    logout,
    updateAccount,
    contributeReading,
    refreshContributions,
    refreshMap,
    clearMine,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useApp = () => useContext(Ctx)
