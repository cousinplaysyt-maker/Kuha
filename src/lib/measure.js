function connectionInfo() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  return {
    effectiveType: connection?.effectiveType || null,
    downlink: Number.isFinite(connection?.downlink) ? connection.downlink : null,
    rtt: Number.isFinite(connection?.rtt) ? connection.rtt : null,
  }
}

export function getPos() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ position: null, error: 'unsupported' })
      return
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ position: { lat: coords.latitude, lng: coords.longitude }, error: null }),
      (error) => resolve({
        position: null,
        error: error.code === error.PERMISSION_DENIED ? 'permission-denied'
          : error.code === error.TIMEOUT ? 'timeout' : 'unavailable',
      }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  })
}

export function km(a, b) {
  const radians = (value) => value * Math.PI / 180
  const dLat = radians(b[0] - a[0])
  const dLng = radians(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(a[0])) * Math.cos(radians(b[0])) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

export async function scan(step = () => {}) {
  if (!navigator.onLine) throw new Error('offline')
  step('loc')
  const location = await getPos()
  step('read')
  const info = connectionInfo()

  return {
    id: `r${Date.now()}`,
    ts: Date.now(),
    ...location.position,
    locationError: location.error,
    effectiveType: info.effectiveType,
    downlink: info.downlink,
    rtt: info.rtt,
  }
}

export const ago = (ts, t) => {
  const m = Math.round((Date.now() - ts) / 60000)
  return m < 1 ? t('just_now') : m < 60 ? t('min_ago', { n: m }) : m < 1440 ? t('h_ago', { n: Math.round(m / 60) }) : t('d_ago', { n: Math.round(m / 1440) })
}
