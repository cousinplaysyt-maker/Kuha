import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import Icon from './Icon.jsx'
import logo from '../assets/logo.svg'
import { useApp } from '../lib/store.jsx'

const TABS = [
  { to: '/', key: 'nav_kuha', icon: 'radar' },
  { to: '/mapa', key: 'nav_map', icon: 'map' },
  { to: '/ambag', key: 'nav_ambag', icon: 'volunteer_activism' },
]
const TITLES = { '/': 'nav_kuha', '/mapa': 'nav_map', '/ambag': 'nav_ambag', '/account': 'title_account', '/settings': 'title_settings', '/rewards': 'rewards' }

export default function Layout() {
  const { pathname } = useLocation()
  const { t, online, user } = useApp()
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-on-surface selection:bg-secondary-container">
      <header className="fixed top-0 z-50 w-full bg-surface shadow-[0_1px_12px_rgba(11,28,48,0.06)] pt-safe">
        <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between gap-space-sm px-margin lg:px-8">
          <div className="flex items-center gap-space-sm min-w-0">
            <img alt="Kuha logo" className="h-8 w-8 shrink-0" src={logo} />
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-space-xs">
                <span className="font-title-lg text-title-lg tracking-tight leading-none">Kuha</span>
                <span className="font-label-sm text-label-sm text-secondary bg-secondary-fixed px-1.5 py-0.5 rounded-full">PH</span>
              </div>
              <span className="font-label-sm text-label-sm text-on-surface-variant truncate">{t(TITLES[pathname] || 'nav_kuha')}</span>
            </div>
          </div>
          <div className="flex items-center gap-space-xs shrink-0">
            <div className="flex items-center gap-1.5 rounded-full bg-surface-container-high px-2.5 py-1.5" role="status">
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-600' : 'bg-error'}`} />
              <span className="font-label-sm text-label-sm">{t(online ? 'online' : 'offline')}</span>
            </div>
            <Link to="/settings" title={t('title_settings')} aria-label={t('title_settings')} className="flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface">
              <Icon name="tune" className="text-[22px]" />
            </Link>
            <Link to="/account" title={t('title_account')} aria-label={t('title_account')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary font-label-lg text-on-primary">
              {user ? user.name.charAt(0).toUpperCase() : <Icon name="person" className="text-[18px]" />}
            </Link>
          </div>
        </div>
        <div className="h-0.5 w-full bg-gradient-to-r from-secondary via-primary-container to-secondary opacity-70" />
      </header>

      <main className="relative mx-auto flex w-full max-w-screen-2xl flex-1 flex-col bg-surface pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] pt-[calc(5rem+env(safe-area-inset-top,0px))] lg:ml-[15rem] lg:w-[calc(100%_-_15rem)] lg:pb-8">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 z-50 w-full bg-surface-container-lowest pb-safe shadow-[0_-2px_16px_rgba(11,28,48,0.06)] lg:bottom-0 lg:left-0 lg:top-16 lg:w-60 lg:pb-0 lg:shadow-[2px_0_16px_rgba(11,28,48,0.06)]">
        <div className="mx-auto flex h-20 max-w-lg items-center justify-around px-gutter lg:h-auto lg:max-w-none lg:flex-col lg:items-stretch lg:gap-2 lg:px-3 lg:py-6">
          {TABS.map((x) => (
            <NavLink key={x.to} to={x.to} end className={({ isActive }) => `flex min-h-12 min-w-[64px] flex-col items-center justify-center gap-1 py-1 transition-colors lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 ${isActive ? 'text-on-surface lg:bg-secondary-fixed' : 'text-on-surface-variant hover:text-on-surface lg:hover:bg-surface-container-low'}`}>
              {({ isActive }) => (
                <>
                  <div className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors lg:w-9 ${isActive ? 'bg-primary-container text-on-primary-container' : ''}`}>
                    <Icon name={x.icon} className="text-[24px]" />
                  </div>
                  <span className="font-label-sm text-label-sm lg:text-label-md">{t(x.key)}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
