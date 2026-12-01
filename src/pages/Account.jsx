import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import Pixel, { BADGE_LAYERS } from '../components/Pixel.jsx'
import { useApp } from '../lib/store.jsx'
import { BADGES, levelOf } from '../lib/data.js'
import { ago } from '../lib/measure.js'

const card = 'rounded-2xl bg-surface-container-lowest p-5 shadow-sm'
const input = 'min-h-12 w-full rounded-xl bg-surface-container-low px-4 outline-none focus-visible:ring-2 focus-visible:ring-secondary'

export default function Account() {
  const {
    t, user, authenticate, logout, updateAccount, mine, apiConfigured, apiReady, authReady, authError,
    setAuthError, contributionsLoading,
  } = useApp()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [profileName, setProfileName] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [profilePending, setProfilePending] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')
  const [profileError, setProfileError] = useState('')
  const n = mine.length
  useEffect(() => setProfileName(user?.name || ''), [user?.name])

  const submit = async (event) => {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    setAuthError('')
    try {
      await authenticate(mode, name.trim(), email.trim(), password)
    } catch (issue) {
      setError(issue.message === 'backend-not-configured' ? t('backend_missing') : t('account_request_failed'))
    } finally {
      setPending(false)
    }
  }

  const signOut = async () => {
    setError('')
    try {
      await logout()
    } catch {
      setError(t('signout_failed'))
    }
  }

  const saveProfile = async (event) => {
    event.preventDefault()
    if (profilePending) return
    setProfilePending(true)
    setProfileMessage('')
    setProfileError('')
    try {
      await updateAccount({
        name: profileName.trim(),
        ...(newPassword ? { currentPassword, newPassword } : {}),
      })
      setCurrentPassword('')
      setNewPassword('')
      setProfileMessage(t('profile_update_success'))
    } catch {
      setProfileError(t('profile_update_failed'))
    } finally {
      setProfilePending(false)
    }
  }

  if (!authReady) {
    return <div className="px-margin"><p className={card}>{t('account_loading')}</p></div>
  }

  if (!user) {
    const registering = mode === 'register'
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    const valid = validEmail && password.length >= 8 && (!registering || name.trim().length > 0)
    return (
      <div className="mx-auto w-full max-w-xl space-y-4 px-margin pb-6">
        <section className={`${card} space-y-4`}>
          <div>
            <h1 className="font-headline-md text-headline-md font-extrabold">{t(registering ? 'register_title' : 'login_title')}</h1>
            <p className="mt-1 font-body-md text-body-md text-on-surface-variant">{t('account_subtitle')}</p>
          </div>
          <div className="flex rounded-full bg-surface-container-high p-1" role="group" aria-label={t('account_mode')}>
            {['login', 'register'].map((value) => (
              <button key={value} type="button" onClick={() => { setMode(value); setError('') }} className={`min-h-11 flex-1 rounded-full font-label-md text-label-md font-bold ${mode === value ? 'bg-secondary text-on-secondary shadow-sm' : 'text-on-surface-variant'}`}>
                {t(value === 'login' ? 'login_tab' : 'register_tab')}
              </button>
            ))}
          </div>
          {!apiReady && <p role="status" className="rounded-xl bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container">{t(apiConfigured ? 'backend_unavailable' : 'backend_missing')}</p>}
          <form onSubmit={submit} className="space-y-3">
            {registering && (
              <label className="block space-y-1 font-label-md text-label-md font-bold">
                {t('name')}
                <input autoComplete="name" className={input} value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} />
              </label>
            )}
            <label className="block space-y-1 font-label-md text-label-md font-bold">
              {t('email')}
              <input autoComplete="email" className={input} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} />
            </label>
            <label className="block space-y-1 font-label-md text-label-md font-bold">
              {t('password')}
              <input autoComplete={registering ? 'new-password' : 'current-password'} className={input} type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
            </label>
            {registering && <p className="font-body-sm text-body-sm text-on-surface-variant">{t('password_hint')}</p>}
            <button type="submit" disabled={!valid || pending || !apiReady} className="min-h-12 w-full rounded-full bg-primary-container font-label-lg text-label-lg font-extrabold text-on-primary-container disabled:cursor-not-allowed disabled:opacity-50">
              {pending ? t('account_working') : t(registering ? 'register_btn' : 'login_btn')}
            </button>
          </form>
          {(error || authError) && <p role="alert" className="rounded-xl bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container">{error || t('account_request_failed')}</p>}
        </section>
        <Link to="/settings" className="flex min-h-11 items-center justify-center gap-2 font-label-lg text-label-lg font-bold text-secondary"><Icon name="tune" />{t('open_settings')}</Link>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-margin pb-6">
      <section className={`${card} flex items-center gap-4`}>
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary font-headline-md text-headline-md font-bold text-on-primary">{user.name?.charAt(0).toUpperCase() || <Icon name="person" />}</div>
        <div className="min-w-0"><h1 className="truncate font-headline-sm text-headline-sm font-extrabold">{user.name}</h1><p className="truncate font-body-md text-body-md text-on-surface-variant">{user.email}</p></div>
      </section>
      {(error || authError) && <p role="alert" className="rounded-xl bg-error-container px-4 py-3 font-body-sm text-body-sm text-on-error-container">{error || t('account_request_failed')}</p>}
      <section className={`${card} space-y-3`}>
        <h2 className="font-title-lg text-title-lg font-bold">{t('account_settings')}</h2>
        <form onSubmit={saveProfile} className="space-y-3">
          <label className="block space-y-1 font-label-md text-label-md font-bold">
            {t('name')}
            <input className={input} value={profileName} onChange={(event) => setProfileName(event.target.value)} required maxLength={80} />
          </label>
          <label className="block space-y-1 font-label-md text-label-md font-bold">
            {t('current_password_optional')}
            <input autoComplete="current-password" className={input} type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </label>
          <label className="block space-y-1 font-label-md text-label-md font-bold">
            {t('new_password_optional')}
            <input autoComplete="new-password" className={input} type="password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          </label>
          <button type="submit" disabled={profilePending || (!newPassword && profileName.trim() === user.name) || (newPassword && (!currentPassword || newPassword.length < 8))} className="min-h-12 w-full rounded-full bg-secondary font-label-lg text-label-lg font-bold text-on-secondary disabled:cursor-not-allowed disabled:opacity-50">
            {profilePending ? t('account_working') : t('save_account')}
          </button>
        </form>
        {profileMessage && <p role="status" className="font-body-sm text-body-sm text-emerald-700">{profileMessage}</p>}
        {profileError && <p role="alert" className="font-body-sm text-body-sm text-error">{profileError}</p>}
      </section>
      <section className="grid grid-cols-3 gap-2">
        {[[t('readings'), n], [t('points'), n * 50], [t('lvl'), levelOf(n)]].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-surface-container-lowest p-3 text-center shadow-sm">
            <div className="font-headline-sm text-headline-sm font-extrabold text-secondary">{value}</div>
            <div className="font-label-sm text-label-sm text-on-surface-variant">{label}</div>
          </div>
        ))}
      </section>
      <section className={`${card} space-y-3`}>
        <h2 className="font-title-lg text-title-lg font-bold">{t('badge_col')}</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{BADGES.map((badge) => <div key={badge.key} className="flex justify-center"><Pixel layers={BADGE_LAYERS[badge.key]} size={48} gray={n < badge.need} /></div>)}</div>
        <Link to="/rewards" className="block min-h-11 pt-2 text-center font-label-lg text-label-lg font-bold text-secondary">{t('view_all')}</Link>
      </section>
      <section className={`${card} space-y-3`}>
        <h2 className="font-title-lg text-title-lg font-bold">{t('my_readings')}</h2>
        {contributionsLoading && <p className="font-body-md text-body-md text-on-surface-variant">{t('account_loading')}</p>}
        {!contributionsLoading && n === 0 && <p className="font-body-md text-body-md text-on-surface-variant">{t('none_yet')}</p>}
        <ul className="divide-y divide-surface-container">
          {[...mine].reverse().map((record) => (
            <li key={record.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 font-body-sm text-body-sm">
              <span className="font-bold">{record.carrier} {record.effectiveType || ''}</span>
              <span>{record.downlinkMbps == null ? t('not_provided') : `${record.downlinkMbps} Mbps`}</span>
              <span className="text-on-surface-variant">{record.capturedAt ? ago(new Date(record.capturedAt).getTime(), t) : ''}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link to="/settings" className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-surface-container-high px-4 font-label-lg text-label-lg font-bold"><Icon name="tune" />{t('open_settings')}</Link>
        <button type="button" onClick={signOut} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-error-container px-4 font-label-lg text-label-lg font-bold text-on-error-container"><Icon name="logout" />{t('signout')}</button>
      </div>
    </div>
  )
}
