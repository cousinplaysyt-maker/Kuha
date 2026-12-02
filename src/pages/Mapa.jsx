import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import Icon from '../components/Icon.jsx'
import tarsee from '../assets/tarsee.svg'
import { useApp } from '../lib/store.jsx'
import { CEBU, CARRIERS } from '../lib/data.js'
import { ago, getPos, km } from '../lib/measure.js'

const COLORS = { Smart: '#2d6197', Globe: '#f59e0b', DITO: '#bf0715' }
const average = (records, field) => {
  const values = records.map((record) => record[field]).filter(Number.isFinite)
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
}

export default function Mapa() {
  const { t, mapReadings, mapLoading, mapError, apiConfigured, apiReady, refreshMap } = useApp()
  const nav = useNavigate()
  const element = useRef(null)
  const map = useRef(null)
  const markers = useRef(null)
  const currentLocation = useRef(null)
  const [legend, setLegend] = useState(true)
  const [carrier, setCarrier] = useState('all')
  const [selectedId, setSelectedId] = useState(null)
  const [locationError, setLocationError] = useState('')

  const all = useMemo(
    () => mapReadings.filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude)),
    [mapReadings],
  )
  const visible = useMemo(
    () => all.filter((item) => carrier === 'all' || item.carrier === carrier),
    [all, carrier],
  )
  const selected = all.find((item) => item.id === selectedId)
  const nearby = selected
    ? all.filter((item) => km([item.latitude, item.longitude], [selected.latitude, selected.longitude]) < 1.5)
    : all
  const records = selected ? nearby.filter((item) => visible.includes(item)) : visible
  const topCarrier = CARRIERS.map((name) => [name, records.filter((item) => item.carrier === name)])
    .filter(([, items]) => items.length)
    .sort((a, b) => b[1].length - a[1].length)[0]
  const latest = records.reduce((newest, item) => {
    const time = new Date(item.capturedAt).getTime()
    return Number.isFinite(time) ? Math.max(newest, time) : newest
  }, 0)

  useEffect(() => {
    const instance = L.map(element.current, { zoomControl: false }).setView(CEBU, 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(instance)
    L.control.zoom({ position: 'bottomleft' }).addTo(instance)
    markers.current = L.layerGroup().addTo(instance)
    map.current = instance
    const resize = window.setTimeout(() => instance.invalidateSize(), 200)
    return () => {
      window.clearTimeout(resize)
      instance.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (!markers.current) return
    markers.current.clearLayers()
    visible.forEach((item) => {
      const color = COLORS[item.carrier] || COLORS.Smart
      L.circleMarker([item.latitude, item.longitude], {
        radius: item.id === selectedId ? 13 : 9,
        color: '#ffffff',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      })
        .bindTooltip(`${item.carrier} · ${item.effectiveType || t('network')} · ${item.downlinkMbps ?? '—'} Mbps`)
        .on('click', () => setSelectedId(item.id))
        .addTo(markers.current)
    })
  }, [visible, selectedId, t])

  const locate = async () => {
    const { position, error } = await getPos()
    if (!position || !map.current) {
      setLocationError(error || 'unavailable')
      return
    }
    setLocationError('')
    const point = [position.lat, position.lng]
    map.current.setView(point, 15)
    currentLocation.current?.remove()
    currentLocation.current = L.circleMarker(point, {
      radius: 8, color: '#ffffff', weight: 3, fillColor: COLORS.Smart, fillOpacity: 1,
    }).addTo(map.current).bindTooltip(t('map_you'))
  }

  const chip = (active) => `shrink-0 rounded-full px-3.5 py-2 font-label-sm text-label-sm font-bold shadow-sm transition-colors ${active ? 'bg-secondary text-on-secondary' : 'bg-surface-container-lowest/95 text-on-surface-variant'}`

  return (
    <div className="relative flex w-full flex-col">
      <div className="relative h-[45vh] min-h-80 max-h-[620px] w-full overflow-hidden bg-surface-container-high">
        <div ref={element} className="absolute inset-0 z-0" />
        <div className="pointer-events-none absolute inset-x-0 top-3 z-[500] flex flex-col gap-2 px-margin">
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface-container-lowest/95 px-3.5 shadow-md">
              <Icon name="explore" className="text-[20px] text-secondary" />
              <span className="truncate font-body-md text-body-md font-semibold">{t('map_overview')}</span>
              <span className="ml-auto shrink-0 rounded-full bg-secondary-fixed px-2 py-1 font-label-sm text-label-sm text-secondary">{t('map_reports')}</span>
            </div>
            <button type="button" aria-label={t('legend')} aria-expanded={legend} onClick={() => setLegend(!legend)} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-container-lowest/95 shadow-md">
              <Icon name="layers" className="text-[20px]" />
            </button>
            <button type="button" aria-label={t('map_you')} onClick={locate} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container shadow-md">
              <Icon name="my_location" className="text-[20px]" />
            </button>
          </div>
          <div className="pointer-events-auto flex gap-1.5 overflow-x-auto py-1">
            {['all', ...CARRIERS].map((name) => (
              <button key={name} type="button" aria-pressed={carrier === name} onClick={() => setCarrier(name)} className={chip(carrier === name)}>
                {name === 'all' ? t('all') : name}
              </button>
            ))}
          </div>
          <div className="inline-flex self-start items-center gap-1.5 rounded-full bg-inverse-surface/90 px-2.5 py-1 text-inverse-on-surface shadow-sm">
            <Icon name="diversity_3" className="text-[14px] text-primary-container" />
            <span className="font-label-sm text-label-sm">{t('map_crowd', { n: visible.length })}</span>
          </div>
        </div>
        {legend && (
          <div className="absolute bottom-12 right-3 z-[500] w-40 rounded-2xl bg-surface-container-lowest/95 p-3 shadow-lg">
            <div className="mb-1.5 font-label-sm text-label-sm font-bold">{t('legend')}</div>
            {CARRIERS.map((name) => (
              <div key={name} className="mb-1 flex items-center gap-1.5 font-label-sm text-label-sm">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[name] }} />{name}
              </div>
            ))}
          </div>
        )}
        {locationError && (
          <div role="status" className="absolute bottom-3 left-3 z-[500] max-w-[70%] rounded-xl bg-surface-container-lowest px-3 py-2 font-body-sm text-body-sm shadow">
            {t(`location_${locationError}`)}
          </div>
        )}
      </div>

      <div className="relative z-20 -mt-8 w-full px-margin pb-6">
        <section className="relative flex flex-col gap-space-sm rounded-t-3xl rounded-b-2xl bg-surface-container-lowest p-space-md shadow-xl">
          <div className="absolute inset-x-8 top-0 h-1 rounded-full bg-gradient-to-r from-secondary via-primary-container to-secondary" />
          <div className="mx-auto mb-1 mt-0.5 h-1.5 w-12 rounded-full bg-surface-container-highest" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Icon name="location_on" className="text-[18px] text-tertiary" />
                <h2 className="truncate font-title-lg text-title-lg tracking-tight">
                  {selected ? `${selected.latitude.toFixed(3)}, ${selected.longitude.toFixed(3)}` : t('map_overview')}
                </h2>
              </div>
              <span className="mt-0.5 flex items-center gap-1 font-body-sm text-body-sm text-on-surface-variant">
                <Icon name="update" className="text-[13px] text-secondary" />
                {latest ? t('map_updated', { t: ago(latest, t) }) : t('no_map_data')}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {selected && (
                <button type="button" aria-label={t('clear_selection') || 'Clear selected report'} onClick={() => setSelectedId(null)} className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container">
                  <Icon name="close" />
                </button>
              )}
              <div className="flex flex-col items-end">
                <span className="font-label-sm text-label-sm text-on-surface-variant">Mbps</span>
                <span className="font-title-lg text-title-lg font-extrabold text-secondary">{average(records, 'downlinkMbps') ?? '--'}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Summary label={t('map_reports')} value={records.length} />
            <Summary label={t('map_avg_speed')} value={average(records, 'downlinkMbps') ?? '--'} detail={t('mbps')} />
            <Summary label={t('map_top')} value={topCarrier?.[0] || '--'} detail={topCarrier ? `${topCarrier[1].length} ${t('map_reports')}` : ''} />
          </div>
          {records.length > 0 && (
            <div className="flex flex-col gap-2 rounded-2xl bg-surface-container-low p-3">
              <span className="font-label-sm text-label-sm font-bold">{t('map_dist')}</span>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-container-high">
                {CARRIERS.map((name) => (
                  <div key={name} className="h-full" style={{ width: `${records.filter((item) => item.carrier === name).length / records.length * 100}%`, background: COLORS[name] }} />
                ))}
              </div>
              <div className="flex flex-wrap justify-between gap-1 font-label-sm text-label-sm text-on-surface-variant">
                {CARRIERS.map((name) => (
                  <span key={name} className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ background: COLORS[name] }} />
                    {name} {Math.round(records.filter((item) => item.carrier === name).length / records.length * 100)}%
                  </span>
                ))}
              </div>
            </div>
          )}
          {!records.length && (
            <div className="rounded-xl bg-surface-container-low p-3">
              <p className="font-body-sm text-body-sm text-on-surface-variant">{mapLoading ? t('map_loading') : mapError || !apiConfigured ? t('map_unavailable') : t('no_map_data')}</p>
              {mapError && apiReady && <button type="button" onClick={refreshMap} className="mt-2 min-h-10 rounded-full bg-surface-container-high px-4 font-label-md text-label-md font-bold">{t('retry')}</button>}
            </div>
          )}
          <div className="flex items-center gap-3 rounded-2xl bg-surface-container-high/60 p-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-fixed"><img src={tarsee} alt="" className="h-8 w-8" /></div>
            <div className="min-w-0"><p className="font-label-sm text-label-sm font-bold text-primary">{t('tip_title')}</p><p className="font-body-sm text-body-sm leading-snug">{t('tip_text')}</p></div>
          </div>
          <button type="button" onClick={() => nav('/')} className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-primary-container text-on-primary-container shadow-sm transition active:scale-[0.99]">
            <Icon name="add_location_alt" className="text-[24px]" /><span className="font-label-lg text-label-lg font-extrabold">{t('map_measure')}</span>
          </button>
        </section>
      </div>
    </div>
  )
}

function Summary({ label, value, detail }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-container p-2.5">
      <div className="truncate font-label-sm text-label-sm text-on-surface-variant">{label}</div>
      <div className="truncate font-title-md text-title-md font-extrabold">{value}</div>
      {detail && <div className="font-label-sm text-label-sm text-on-surface-variant">{detail}</div>}
    </div>
  )
}
