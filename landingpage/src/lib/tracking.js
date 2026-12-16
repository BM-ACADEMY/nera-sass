const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid']
const STORAGE_KEY = 'getnera_utm_params'

export function captureUtmParams() {
  if (typeof window === 'undefined') return {}
  try {
    const params = new URLSearchParams(window.location.search)
    const found = {}
    for (const k of UTM_KEYS) {
      const v = params.get(k)
      if (v) found[k] = v.trim().slice(0, 120)
    }
    if (Object.keys(found).length > 0) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(found))
      return found
    }
    const saved = sessionStorage.getItem(STORAGE_KEY)
    return saved ? JSON.parse(saved) : {}
  } catch {
    return {}
  }
}

export function getUtmParams() {
  return captureUtmParams()
}

export function initPixel() {
  if (typeof window === 'undefined') return
  const pixelId = import.meta.env.VITE_META_PIXEL_ID
  if (!pixelId) return
  if (window.fbq) return

  /* eslint-disable */
  !(function (f, b, e, v, n, t, s) {
    if (f.fbq) return
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
    }
    if (!f._fbq) f._fbq = n
    n.push = n
    n.loaded = !0
    n.version = '2.0'
    n.queue = []
    t = b.createElement(e)
    t.async = !0
    t.src = v
    s = b.getElementsByTagName(e)[0]
    s.parentNode.insertBefore(t, s)
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  /* eslint-enable */

  // Disable automatic events (e.g. SubscribedButtonClick) and Automatic Advanced Matching
  // so no form/DOM fields (phone, email, OTP) are ever scraped or sent automatically.
  window.fbq('set', 'autoConfig', false, pixelId)
  window.fbq('init', pixelId)
  window.fbq('track', 'PageView')
}

export function trackEvent(eventName, params = {}) {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return
  const utm = getUtmParams()
  window.fbq('track', eventName, { ...utm, ...params })
}

export function trackCustomEvent(eventName, params = {}) {
  if (typeof window === 'undefined' || typeof window.fbq !== 'function') return
  const utm = getUtmParams()
  window.fbq('trackCustom', eventName, { ...utm, ...params })
}
