import { useEffect, useState } from 'react'
import { api, apiEnabled, assetUrl } from './api.js'
import { applyFonts } from './fonts.js'

// Admin paneldən dəyişən sayt məzmunu: şəkillər (giriş / qeydiyyat), ana səhifənin fon videosu və Yeni il rejimi.
// Bir dəfə yüklənir, səhifələr arasında yaddaşda qalır.

// Yeni il rejimi server cavab verənə qədər son görünən halda qalır (loqo gözün qabağında dəyişməsin)
const NEW_YEAR_STORAGE = 'dirdir.newYear'
function savedNewYear() {
  try {
    const v = localStorage.getItem(NEW_YEAR_STORAGE)
    return v === null ? true : v === '1'
  } catch {
    return true
  }
}
function rememberNewYear(on) {
  try {
    localStorage.setItem(NEW_YEAR_STORAGE, on ? '1' : '0')
  } catch {}
}

const empty = () => ({ images: {}, heroVideo: null, newYear: savedNewYear() })

let cache = null // { images, heroVideo, newYear }
let pending = null
const listeners = new Set()

function load() {
  pending ??= api('/site')
    .then((site) => {
      if (site.fonts) applyFonts(site.fonts)
      const newYear = typeof site.newYear === 'boolean' ? site.newYear : savedNewYear()
      rememberNewYear(newYear)
      return (cache = { images: site.images ?? {}, heroVideo: site.heroVideo ?? null, newYear })
    })
    .then((c) => {
      listeners.forEach((fn) => fn(c))
      return c
    })
    .catch(() => (cache = empty()))
  return pending
}

// Hər səhifədə (admin panel də) şriftlər tətbiq olunsun — main.jsx çağırır
export const loadSite = () => apiEnabled && load()

function update(next) {
  cache = { ...(cache ?? empty()), ...next }
  pending = Promise.resolve(cache)
  listeners.forEach((fn) => fn(cache))
}

// Admin şəkli / videonu / rejimi dəyişəndə sayt dərhal yenisini göstərsin
export const setSiteImagesCache = (images) => update({ images })
export const setHeroVideoCache = (heroVideo) => update({ heroVideo })
export const setNewYearCache = (newYear) => {
  rememberNewYear(newYear)
  update({ newYear })
}

function useSite() {
  const [site, setSite] = useState(cache)
  useEffect(() => {
    listeners.add(setSite)
    if (apiEnabled && !cache) {
      load().then((s) => setSite(s))
    }
    return () => listeners.delete(setSite)
  }, [])
  return site
}

// key: 'login' | 'register' → şəklin tam ünvanı və ya null (standart şəkil göstərilir)
export function useSiteImage(key) {
  const url = useSite()?.images?.[key]
  return url ? assetUrl(url) : null
}

// Ana səhifənin fon videosu: tam ünvan və ya null (video yoxdur — sadə fon)
export function useHeroVideo() {
  const url = useSite()?.heroVideo
  return url ? assetUrl(url) : null
}

// Yeni il rejimi açıqdırmı (Yeni il loqosu + qar)
export function useNewYear() {
  const site = useSite()
  return site ? site.newYear : savedNewYear()
}
