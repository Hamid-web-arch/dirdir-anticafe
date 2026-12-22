import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { config } from './config.js'
import { prisma } from './db.js'
import { serveImage } from './images.js'
import { authRouter } from './routes/auth.js'
import { competitionsRouter } from './routes/competitions.js'
import { slidesRouter } from './routes/slides.js'
import { promoRouter } from './routes/promo.js'
import { getPricing } from './pricing.js'
import { gamesRouter } from './routes/games.js'
import { adminContentRouter } from './routes/admin-content.js'
import { getSiteImages, getHeroVideo, getFonts, getNewYear } from './site.js'
import { serveVideo } from './videos.js'
import { notifyOpenVisits } from './open-visits.js'
import { wheelRouter, adminWheelRouter } from './routes/wheel.js'
import { pollsRouter, adminPollsRouter } from './routes/polls.js'
import { clubRouter, adminClubRouter } from './routes/club.js'
import { optionalAuth } from './auth.js'
import { feedbackSchema } from './validation.js'
import { adminRouter } from './routes/admin.js'
import { adminVisitsRouter } from './routes/admin-visits.js'
import { adminAdminsRouter } from './routes/admin-admins.js'
import { adminStatsRouter } from './routes/admin-stats.js'
import { errorHandler, notFound } from './middleware/error.js'

const limiter = (limit, windowMinutes, options = {}) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    ...options,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !config.RATE_LIMIT_ENABLED,
    message: {
      error: { code: 'RATE_LIMITED', message: 'Çox sayda sorğu göndərildi, bir az sonra yenidən yoxla.' },
    },
  })

export function createApp() {
  const app = express()

  // Render/Railway kimi hostinqlər proksi arxasındadır — real IP rate limit üçün lazımdır.
  app.set('trust proxy', 1)
  // Şəkillər başqa domendəki saytda (Vercel) göstərilir — helmet-in standart "same-origin" qadağası olmamalıdır.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || config.CORS_ORIGINS.includes(origin)),
    }),
  )
  app.use(express.json({ limit: '50kb' }))

  // Oyadıcı (UptimeRobot) üçün: serveri oyaq saxlayır, bazaya toxunmur — Neon-un pulsuz limiti yeyilmir
  app.get('/api/ping', (req, res) => {
    res.json({ ok: true })
  })

  app.get('/api/health', async (req, res) => {
    await prisma.$queryRaw`SELECT 1`
    res.json({ ok: true })
  })

  // Şəkillər brauzerdə keşlənir; sorğu limitinə daxil deyil ki, şəkilli səhifələr limiti yeməsin.
  app.get('/api/images/:id', serveImage)
  // Video da hissə-hissə (Range) yüklənir — hər hissə bir sorğudur, limitə daxil deyil
  app.get('/api/videos/:id', serveVideo)

  // Şifrə təxmin etməyə və kod axtarmağa qarşı daha sərt limit
  app.use('/api/auth/login', limiter(10, 15))
  app.use('/api/auth/google', limiter(30, 15))
  // Bir hesaba müxtəlif IP-lərdən təxmin: hesab (email/telefon) üzrə ayrıca limit
  app.use(
    '/api/auth/login',
    limiter(30, 60, {
      keyGenerator: (req) => {
        const login = String(req.body?.login ?? req.body?.email ?? '').trim().toLowerCase()
        return `login:${login.includes('@') ? login : login.replace(/\D/g, '').slice(-9)}`
      },
    }),
  )
  // Qeydiyyat + kod təsdiqi + yeni kod (kafenin Wi-Fi-ında çox adam eyni IP-dən qeydiyyatdan keçir).
  // Kodu təxmin etməyə qarşı əsas qoruma — hər kod üçün 5 səhv cəhd (src/emailCodes.js).
  app.use('/api/auth/register', limiter(40, 60))
  app.use('/api/auth/password', limiter(15, 15)) // şifrə bərpası: kod istəmək və təsdiq
  app.use('/api/auth/me/password', limiter(10, 15))
  app.use('/api/auth/me/avatar', limiter(20, 60)) // hər yükləmə serverdə emal olunur
  app.use('/api/promo', limiter(20, 1))
  app.use('/api/feedback', limiter(5, 15)) // spam olmasın
  app.use('/api/wheel/spin', limiter(10, 15))
  app.use('/api', limiter(300, 15))

  // Şəxsi məlumatlı cavablar brauzerdə və aralıq keşlərdə saxlanmasın (şəkillər yuxarıda, ayrıca keşlənir)
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // Saytdakı qiymət cədvəli və hesablayıcı (admin paneldən dəyişir)
  app.get('/api/pricing', async (req, res) => {
    res.json({ pricing: await getPricing() })
  })

  // Admin paneldən dəyişən şəkillər (giriş / qeydiyyat)
  app.get('/api/site', async (req, res) => {
    const [images, heroVideo, fonts, newYear] = await Promise.all([getSiteImages(), getHeroVideo(), getFonts(), getNewYear()])
    res.json({ images, heroVideo, fonts, newYear })
  })

  // Gündəlik yoxlama (GitHub Actions cədvəli çağırır): 23:00-dan sonra bağlanmamış sifariş varsa — adminlərə email.
  // Açar lazım deyil: heç nə qaytarmır, 23:00-dan əvvəl heç nə etmir və gündə ən çox bir məktub göndərir.
  app.post('/api/cron/open-visits', async (req, res) => {
    const { sent } = await notifyOpenVisits()
    res.json({ ok: true, sent })
  })

  // Rəy və təkliflər — hər kəs yaza bilər; daxil olubsa, kimin yazdığı da saxlanır
  app.post('/api/feedback', optionalAuth, async (req, res) => {
    const { website, ...data } = feedbackSchema.parse(req.body)
    // Gizli "website" sahəsini yalnız botlar doldurur — uğurlu kimi cavab veririk, amma saxlamırıq
    if (!website) await prisma.feedback.create({ data: { ...data, userId: req.user?.id ?? null } })
    res.status(201).json({ ok: true })
  })

  app.use('/api/auth', authRouter)
  app.use('/api/games', gamesRouter)
  app.use('/api/competitions', competitionsRouter)
  app.use('/api/slides', slidesRouter)
  app.use('/api/promo', promoRouter)
  app.use('/api/admin', adminRouter)
  app.use('/api/admin', adminContentRouter)
  app.use('/api/admin', adminVisitsRouter)
  app.use('/api/admin', adminAdminsRouter)
  app.use('/api/admin', adminStatsRouter)
  app.use('/api/wheel', wheelRouter)
  app.use('/api/polls', pollsRouter)
  app.use('/api/admin', adminPollsRouter)
  app.use('/api/club', clubRouter)
  app.use('/api/admin', adminClubRouter)
  app.use('/api/admin', adminWheelRouter)

  app.use(notFound)
  app.use(errorHandler)
  return app
}
