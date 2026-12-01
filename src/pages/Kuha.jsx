import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon.jsx'
import { useApp } from '../lib/store.jsx'
import { scan } from '../lib/measure.js'
import { ago } from '../lib/measure.js'

const card = 'rounded-3xl bg-surface-container-lowest p-5 shadow-sm'

export default function Kuha() {
  const { t, last, set, online, mine, user, contributionsLoading, apiReady, apiConfigured } = useApp()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const run = async () => {
    if (busy) return
    setError('')
    try {
      const result = await scan(setBusy)
      set({ last: result })
    } catch (issue) {
      setError(issue.message === 'offline' ? t('scan_offline') : t('scan_error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="grid w-full grid-cols-1 gap-4 px-margin pb-6 lg:grid-cols-2 lg:gap-6">
      <section className={`${card} flex items-center justify-between gap-4 lg:col-span-2`}>
        <div className="flex min-w-0 items-center gap-3">
          <div className={`h-3 w-3 shrink-0 rounded-full ${online ? 'bg-emerald-500' : 'bg-error'}`} />
          <div className="min-w-0">
            <h2 className="font-title-lg text-title-lg font-extrabold">{t('connection_title')}</h2>
            <p className="font-body-md text-body-md text-on-surface-variant">
              {online ? t('connection_online') : t('connection_offline')}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-surface-container px-3 py-1 font-label-md text-label-md font-bold">
          {online ? t('online') : t('offline')}
        </span>
      </section>

      <section className={`${card} flex flex-col justify-between gap-5`}>
        <div>
          <div className="mb-2 flex items-center gap-2 text-secondary">
            <Icon name="radar" className="text-[22px]" />
            <span className="font-label-md text-label-md font-extrabold uppercase tracking-wide">{t('scanner_title')}</span>
          </div>
          <h1 className="font-headline-lg text-headline-lg font-extrabold">{t('scanner_heading')}</h1>
          <p className="mt-2 max-w-prose font-body-md text-body-md text-on-surface-variant">{t('scanner_subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={!!busy || !online}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary-container px-5 font-label-lg text-label-lg font-extrabold text-on-primary-container shadow-sm transition hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
        >
          <Icon name={busy ? 'progress_activity' : 'radar'} className={`text-[22px] ${busy ? 'animate-spin' : ''}`} />
          {busy ? t(`st_${busy}`) : t('scan_btn')}
        </button>
        {error && <p role="alert" className="rounded-xl bg-error-container px-4 py-3 font-body-md text-body-md text-on-error-container">{error}</p>}
      </section>

      <section className={`${card} flex flex-col gap-4`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-title-lg text-title-lg font-extrabold">{t('reading_title')}</h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">{last ? ago(last.ts, t) : t('no_scan')}</p>
          </div>
          <Icon name="network_check" className="text-[24px] text-secondary" />
        </div>
        {last ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Metric label={t('network_type')} value={last.effectiveType || t('not_provided')} />
              <Metric label={t('browser_downlink')} value={last.downlink == null ? t('not_provided') : `${last.downlink} Mbps`} />
              <Metric label={t('browser_rtt')} value={last.rtt == null ? t('not_provided') : `${last.rtt} ms`} />
              <Metric label={t('location')} value={Number.isFinite(last.lat) ? `${last.lat.toFixed(3)}, ${last.lng.toFixed(3)}` : t('not_provided')} />
            </div>
            {last.locationError && <p className="font-body-sm text-body-sm text-on-surface-variant">{t(`location_${last.locationError}`)}</p>}
          </>
        ) : (
          <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl bg-surface-container-low px-4 text-center">
            <Icon name="sensors_off" className="mb-2 text-[30px] text-on-surface-variant" />
            <p className="font-body-md text-body-md text-on-surface-variant">{t('scan_empty')}</p>
          </div>
        )}
        <p className="rounded-xl bg-secondary-fixed/60 px-3 py-2.5 font-body-sm text-body-sm text-on-secondary-fixed">{t('browser_limit')}</p>
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-title-lg text-title-lg font-extrabold">{t('contribution_summary')}</h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">{user?.name || t('guest')}</p>
          </div>
          <span className="rounded-xl bg-secondary-fixed px-3 py-2 font-headline-sm text-headline-sm font-extrabold text-on-secondary-fixed">
            {contributionsLoading ? '…' : mine.length}
          </span>
        </div>
        {mine.length ? (
          <ul className="divide-y divide-surface-container">
            {[...mine].reverse().slice(0, 3).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3 font-body-sm text-body-sm">
                <span className="font-bold">{item.carrier || t('unknown')}</span>
                <span className="text-on-surface-variant">{item.capturedAt ? ago(new Date(item.capturedAt).getTime(), t) : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-container-low px-3 py-3 font-body-sm text-body-sm text-on-surface-variant">
            {user ? t('no_contributions') : apiReady ? t('sign_in_to_contribute') : t(apiConfigured ? 'backend_unavailable' : 'backend_missing')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to="/ambag" className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-secondary px-4 font-label-md text-label-md font-bold text-on-secondary">
            <Icon name="cloud_upload" />{t('nav_ambag')}
          </Link>
          <Link to="/account" className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-surface-container px-4 font-label-md text-label-md font-bold text-on-surface">
            <Icon name="person" />{user ? t('title_account') : t('sign_in')}
          </Link>
        </div>
      </section>
    </div>
  )
}

function Metric({ label, value }) {
  return (
    <div className="min-w-0 rounded-2xl bg-surface-container-low p-3">
      <div className="font-label-sm text-label-sm text-on-surface-variant">{label}</div>
      <div className="mt-1 truncate font-title-md text-title-md font-extrabold">{value}</div>
    </div>
  )
}
