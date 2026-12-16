import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { imageUrl } from '../images.js'
import { HttpError } from '../middleware/error.js'

export const slidesRouter = Router()

const hasText = (texts) => Boolean(texts && Object.values(texts).some((v) => typeof v === 'string' && v.trim()))

// Siyahıda uzun mətn göndərmirik — yalnız "ətraflı səhifəsi var" işarəsi.
export const publicSlide = (s, { withBody = false } = {}) => ({
  id: s.id,
  position: s.position,
  imageUrl: imageUrl(s.imageId),
  fit: s.fit,
  title: s.title,
  desc: s.desc,
  hasDetails: hasText(s.body),
  ...(withBody ? { body: s.body ?? {} } : {}),
  link: s.link,
  calculator: s.calculator,
  // Əlavə şəkillər yalnız "Ətraflı" səhifəsində (sorğuya photos daxil edilibsə)
  ...(s.photos ? { photos: s.photos.map((p) => ({ id: p.imageId, url: imageUrl(p.imageId) })) } : {}),
  active: s.active,
})

export const withPhotos = { photos: { orderBy: { position: 'asc' } } }

// Slaydların neçə saniyədən bir dəyişdiyi (admin → Slider)
const SECONDS_KEY = 'slides.seconds'
const DEFAULT_SECONDS = 3
export const slideSettingsSchema = z.object({
  seconds: z.number({ error: 'Saniyəni yaz.' }).min(1, 'Ən azı 1 saniyə.').max(60, 'Ən çox 60 saniyə.'),
})

export async function getSlideSeconds() {
  const row = await prisma.appSetting.findUnique({ where: { key: SECONDS_KEY } })
  return Number(row?.value) || DEFAULT_SECONDS
}

export async function saveSlideSeconds(seconds) {
  const value = String(seconds)
  await prisma.appSetting.upsert({ where: { key: SECONDS_KEY }, create: { key: SECONDS_KEY, value }, update: { value } })
}

// Saytdakı "Nələr var?" slayderi — yalnız aktiv slaydlar, sıra ilə.
slidesRouter.get('/', async (req, res) => {
  const [slides, seconds] = await Promise.all([
    prisma.slide.findMany({ where: { active: true }, orderBy: { position: 'asc' } }),
    getSlideSeconds(),
  ])
  res.json({ slides: slides.map((s) => publicSlide(s)), seconds })
})

// "Ətraflı" səhifəsi
slidesRouter.get('/:id', async (req, res) => {
  const slide = await prisma.slide.findFirst({ where: { id: req.params.id, active: true }, include: withPhotos })
  if (!slide) throw new HttpError(404, 'NOT_FOUND', 'Səhifə tapılmadı.')
  res.json({ slide: publicSlide(slide, { withBody: true }) })
})
