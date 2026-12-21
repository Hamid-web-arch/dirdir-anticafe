import { z } from 'zod'
import { prisma } from './db.js'
import { imageUrl } from './images.js'
import { SITE_IMAGE_KEYS } from './validation.js'
import { videoUrl } from './videos.js'

// Ana səhifənin fon videosu: AppSetting "video.hero" = videonun id-si
export const HERO_VIDEO_KEY = 'video.hero'

export async function getHeroVideo() {
  const row = await prisma.appSetting.findUnique({ where: { key: HERO_VIDEO_KEY } })
  return videoUrl(row?.value ?? null)
}

// Saytın admin paneldən dəyişən şəkilləri (giriş / qeydiyyat səhifələri). AppSetting-də "image.<açar>" = şəklin id-si.
export const siteImageSettingKey = (key) => `image.${key}`

export async function getSiteImages() {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: SITE_IMAGE_KEYS.map(siteImageSettingKey) } },
  })
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  // Şəkil qoyulmayıbsa null — sayt öz standart şəklini göstərir
  return Object.fromEntries(SITE_IMAGE_KEYS.map((k) => [k, imageUrl(byKey[siteImageSettingKey(k)] ?? null)]))
}

// Saytın şriftləri: başlıq və mətn üçün ayrıca. Açarlar src/lib/fonts.js ilə eynidir.
const FONTS = ['fredoka', 'inter', 'nunito', 'comfortaa', 'shantell', 'playpen', 'balsamiq', 'pangolin', 'alternates', 'unbounded', 'pacifico']
const DEFAULT_FONTS = { display: 'fredoka', body: 'inter' }
export const fontsSchema = z.object({ display: z.enum(FONTS), body: z.enum(FONTS) })

export async function getFonts() {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: ['font.display', 'font.body'] } } })
  const saved = Object.fromEntries(rows.filter((r) => FONTS.includes(r.value)).map((r) => [r.key.slice(5), r.value]))
  return { ...DEFAULT_FONTS, ...saved }
}

export async function saveFonts(fonts) {
  await prisma.$transaction(
    Object.entries(fonts).map(([role, value]) =>
      prisma.appSetting.upsert({ where: { key: `font.${role}` }, create: { key: `font.${role}`, value }, update: { value } }),
    ),
  )
  return getFonts()
}

// Yeni il rejimi: açıq olanda saytda Yeni il loqosu və qar yağması görünür.
// AppSetting "mode.newYear" = "1" / "0". Heç saxlanmayıbsa açıqdır (bayram mövsümü).
const NEW_YEAR_KEY = 'mode.newYear'
export const newYearSchema = z.object({ on: z.boolean() })

export async function getNewYear() {
  const row = await prisma.appSetting.findUnique({ where: { key: NEW_YEAR_KEY } })
  return row ? row.value === '1' : true
}

export async function saveNewYear(on) {
  const value = on ? '1' : '0'
  await prisma.appSetting.upsert({ where: { key: NEW_YEAR_KEY }, create: { key: NEW_YEAR_KEY, value }, update: { value } })
  return on
}
