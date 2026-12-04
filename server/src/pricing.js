import { z } from 'zod'
import { prisma } from './db.js'

// Qiymətlər bazada (AppSetting "pricing") saxlanır və admin paneldən dəyişir.
// Admin heç nə saxlamayıbsa, bu standart cədvəl işləyir (Instagram "Qiymət" story-si).
export const DEFAULT_PRICING = {
  // Ümumi zal: ilk saat + sonrakı hər saat; bir nəfər stop çekdən artıq ödəmir.
  // graceMinutes: Günün hesabatında ilk saatdan sonra vaxt yarım saatlıq addımla sayılır,
  // hər yarım saatı bu qədər dəqiqə keçmək pulsuzdur (1s10d → 1 saat, 1s15d → 1.5 saat).
  hall: { firstHour: 4, nextHour: 3, cap: 13, graceMinutes: 10 },
  // Cinema otağı: smallGroup.maxPeople nəfərə qədər ilk saat/sonrakı saat;
  // daha çox — saatı perHour, includedPeople nəfərdən sonra hər əlavə nəfər saatda +extraPerPerson.
  room: {
    maxPeople: 8,
    smallGroup: { maxPeople: 2, firstHour: 15, nextHour: 10 },
    group: { perHour: 20, includedPeople: 5, extraPerPerson: 2 },
  },
  // Tələbə endirimi (yalnız zalda), iki pillə: short.minHours saat qalanda short.percent faiz,
  // long.minHours saat və daha çox qalanda long.percent faiz (1 saatda endirim yoxdur).
  studentDiscount: { short: { minHours: 2, percent: 10 }, long: { minHours: 3, percent: 20 } },
}

const SETTING_KEY = 'pricing'

const price = (label) =>
  z
    .number({ error: `${label} yaz.` })
    .positive(`${label} 0-dan böyük olmalıdır.`)
    .max(1000, `${label} ən çox 1000 ola bilər.`)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Ən çox 2 onluq rəqəm (məs. 4.50).')

const people = (label, min, max) =>
  z
    .number({ error: `${label} yaz.` })
    .int(`${label} tam ədəd olmalıdır.`)
    .min(min, `${label} ən az ${min} ola bilər.`)
    .max(max, `${label} ən çox ${max} ola bilər.`)

const studentTier = z.object({
  minHours: z
    .number({ error: 'Saatı yaz.' })
    .min(1, 'Ən az 1 saat.')
    .max(12)
    .refine((n) => Number.isInteger(n * 2), 'Yarım saatlıq addımla yaz (məs. 2.5).'),
  percent: people('Endirim faizi', 0, 100),
})

export const pricingSchema = z
  .object({
    hall: z.object({
      firstHour: price('İlk saatın qiyməti'),
      nextHour: price('Sonrakı saatın qiyməti'),
      cap: price('Stop çek'),
      // Köhnə saxlanmış qiymətlərdə bu sahə yoxdur — standart dəyər götürülür.
      graceMinutes: people('Güzəşt dəqiqəsi', 0, 29).default(10),
    }),
    room: z.object({
      maxPeople: people('Otağın tutumu', 2, 30),
      smallGroup: z.object({
        maxPeople: people('Kiçik qrup', 1, 29),
        firstHour: price('İlk saatın qiyməti'),
        nextHour: price('Sonrakı saatın qiyməti'),
      }),
      group: z.object({
        perHour: price('Saatlıq qiymət'),
        includedPeople: people('Qiymətə daxil olan nəfər', 2, 30),
        extraPerPerson: z
          .number({ error: 'Əlavə nəfər qiymətini yaz.' })
          .min(0, 'Mənfi ola bilməz.')
          .max(1000),
      }),
    }),
    // Köhnə saxlanmış tək pilləli qayda ({ percent, minHours }) yeni pilləli standart qaydaya keçirilir
    studentDiscount: z.preprocess(
      (v) => (v && typeof v === 'object' && !('long' in v) ? DEFAULT_PRICING.studentDiscount : v),
      z.object({ short: studentTier, long: studentTier }),
    ),
  })
  .superRefine((p, ctx) => {
    if (p.hall.cap < p.hall.firstHour) {
      ctx.addIssue({ code: 'custom', path: ['hall', 'cap'], message: 'Stop çek ilk saatın qiymətindən az ola bilməz.' })
    }
    if (p.room.smallGroup.maxPeople >= p.room.maxPeople) {
      ctx.addIssue({
        code: 'custom',
        path: ['room', 'smallGroup', 'maxPeople'],
        message: 'Kiçik qrup otağın tutumundan az olmalıdır.',
      })
    }
    if (p.studentDiscount.long.minHours <= p.studentDiscount.short.minHours) {
      ctx.addIssue({
        code: 'custom',
        path: ['studentDiscount', 'long', 'minHours'],
        message: '2-ci pillənin saatı 1-ci pillədən çox olmalıdır.',
      })
    }
    const { includedPeople } = p.room.group
    if (includedPeople <= p.room.smallGroup.maxPeople || includedPeople > p.room.maxPeople) {
      ctx.addIssue({
        code: 'custom',
        path: ['room', 'group', 'includedPeople'],
        message: 'Kiçik qrupdan çox, otağın tutumundan çox olmamalıdır.',
      })
    }
  })

export async function getPricing(db = prisma) {
  const row = await db.appSetting.findUnique({ where: { key: SETTING_KEY } })
  if (!row) return DEFAULT_PRICING
  // Köhnə/zədəli qeyd saytı sındırmasın — standart cədvələ qayıdırıq.
  try {
    const parsed = pricingSchema.safeParse(JSON.parse(row.value))
    if (parsed.success) return parsed.data
  } catch {}
  return DEFAULT_PRICING
}

export async function savePricing(input) {
  const pricing = pricingSchema.parse(input)
  const value = JSON.stringify(pricing)
  await prisma.appSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } })
  return pricing
}
