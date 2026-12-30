import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { prisma } from './db.js'

// Hədiyyə çarxının ayarları bazada (AppSetting "wheel") saxlanır və admin paneldən dəyişir.
// periodDays — bir istifadəçi neçə gündə bir dəfə fırlada bilər; validDays — hədiyyə neçə gün etibarlıdır;
// chance — hədiyyənin düşmə şansı (nisbi çəki; cəmi 100 olanda — faiz).
// Hər hədiyyənin hesablanma növü (type) ayrıcadır — adından asılı deyil:
//   toy       — oyuncaq aparatında value cəhd (hesaba təsir etmir, admin "Verildi" basır)
//   minutes   — ümumi zalda value dəqiqə pulsuz; ödənişli vaxt ən az minMinutes qalır
//   perPerson — ümumi zal seansı ən az minMinutes olanda hər ödənişli nəfərə value ₼ endirim (seansda bir dəfə,
//               tələbə endirimi ilə birlikdə)
//   groupFree — sahibi ilə birlikdə ən az minPeople nəfər, zalda ən az minMinutes: sahibinin payı tam silinir
//   roomHour  — cinema otağında ən az minMinutes rezervasiyada value dəqiqənin (bir əlavə saatın) pulu silinir
//   percent   — payın value faizi (only: hall | room | boş — hər ikisi)
//   gift      — sadə hədiyyə (çay, desert…), hesaba təsir etmir
export const PRIZE_TYPES = ['toy', 'minutes', 'perPerson', 'groupFree', 'roomHour', 'percent', 'gift']

const text = (az, en, ru) => ({ az, en, ru })

// Kafe sahibinin təsdiqlədiyi hədiyyələr (admin paneldə dəyişmək olar)
export const DEFAULT_WHEEL = {
  enabled: true,
  periodDays: 7,
  validDays: 7,
  prizes: [
    {
      type: 'toy',
      value: 1,
      chance: 30,
      label: text('Oyuncaq aparatında 1 cəhd', '1 try on the claw machine', '1 попытка в автомате с игрушками'),
      short: text('Oyuncaq: 1 cəhd', 'Claw: 1 try', 'Автомат: 1'),
      terms: text(
        'Ödənişli ziyarət zamanı oyuncaq aparatında 1 pulsuz cəhd. Hədiyyə pul şəklində verilmir.',
        'One free try on the claw machine during a paid visit. Cannot be exchanged for cash.',
        'Одна бесплатная попытка в автомате с игрушками во время платного визита. Не обменивается на деньги.',
      ),
    },
    {
      type: 'minutes',
      value: 30,
      minMinutes: 60,
      chance: 20,
      label: text('Ümumi zalda 30 dəqiqə bonus', '30 bonus minutes in the hall', '30 бонусных минут в зале'),
      short: text('Zal +30 dəq', 'Hall +30 min', 'Зал +30 мин'),
      terms: text(
        'Ən az 1 saat ödənişli qalanda əlavə 30 dəqiqə pulsuz. Yalnız ümumi zalda.',
        'Pay for at least 1 hour and get 30 extra minutes free. Main hall only.',
        'При оплате минимум 1 часа — ещё 30 минут бесплатно. Только в общем зале.',
      ),
    },
    {
      type: 'toy',
      value: 2,
      chance: 15,
      label: text('Oyuncaq aparatında 2 cəhd', '2 tries on the claw machine', '2 попытки в автомате с игрушками'),
      short: text('Oyuncaq: 2 cəhd', 'Claw: 2 tries', 'Автомат: 2'),
      terms: text(
        'Ödənişli ziyarət zamanı oyuncaq aparatında 2 pulsuz cəhd. Hədiyyə pul şəklində verilmir.',
        'Two free tries on the claw machine during a paid visit. Cannot be exchanged for cash.',
        'Две бесплатные попытки в автомате с игрушками во время платного визита. Не обменивается на деньги.',
      ),
    },
    {
      type: 'perPerson',
      value: 1,
      minMinutes: 120,
      chance: 12,
      label: text('Adambaşı 1 AZN DırDır bonusu', '1 AZN off for everyone', 'Скидка 1 AZN каждому'),
      short: text('Hər nəfərə 1 ₼', '1 ₼ each', 'Каждому 1 ₼'),
      terms: text(
        'Ən az 2 saatlıq ümumi zal seansında hər ödənişli nəfərə 1 AZN endirim (məs. 4 nəfərə 4 AZN). Seansda bir dəfə tətbiq olunur, tələbə endirimi ilə birlikdə keçərlidir.',
        'In a main hall session of at least 2 hours, every paying guest gets 1 AZN off (e.g. 4 AZN for 4 people). Once per session; can be combined with the student discount.',
        'В сеансе в общем зале от 2 часов каждый платящий гость получает скидку 1 AZN (например, 4 AZN на 4 человек). Один раз за сеанс, суммируется со студенческой скидкой.',
      ),
    },
    {
      type: 'groupFree',
      minPeople: 4,
      minMinutes: 120,
      chance: 10,
      label: text('Qrup bonusu — Sən pulsuz!', 'Group bonus — you go free!', 'Групповой бонус — ты бесплатно!'),
      short: text('Sən pulsuz!', 'You go free!', 'Ты бесплатно!'),
      terms: text(
        'Özün daxil ən az 4 nəfərlik qrupla ümumi zalda ən az 2 saat qalanda sənin seans haqqın tam silinir. Digərləri adi qiymət və endirimlərlə ödəyir. Qrup üzvlərinin qeydiyyatlı olması vacib deyil.',
        'Come with a group of at least 4 (including you) and stay at least 2 hours in the main hall — your session is free. The others pay the usual prices and discounts. Group members do not need an account.',
        'Приходи с компанией от 4 человек (включая тебя) и проведи в общем зале от 2 часов — твой сеанс бесплатный. Остальные платят по обычным ценам и скидкам. Регистрация остальных не обязательна.',
      ),
    },
    {
      type: 'minutes',
      value: 60,
      minMinutes: 120,
      chance: 6,
      label: text('Ümumi zalda 1 saat bonus', '1 bonus hour in the hall', '1 бонусный час в зале'),
      short: text('Zal +1 saat', 'Hall +1 hour', 'Зал +1 час'),
      terms: text(
        'Ən az 2 saat ödənişli qalanda əlavə 1 saat pulsuz. Yalnız ümumi zalda.',
        'Pay for at least 2 hours and get 1 extra hour free. Main hall only.',
        'При оплате минимум 2 часов — ещё 1 час бесплатно. Только в общем зале.',
      ),
    },
    {
      type: 'toy',
      value: 3,
      chance: 5,
      label: text('Oyuncaq aparatında 3 cəhd', '3 tries on the claw machine', '3 попытки в автомате с игрушками'),
      short: text('Oyuncaq: 3 cəhd', 'Claw: 3 tries', 'Автомат: 3'),
      terms: text(
        'Ödənişli ziyarət zamanı oyuncaq aparatında 3 pulsuz cəhd. Hədiyyə pul şəklində verilmir.',
        'Three free tries on the claw machine during a paid visit. Cannot be exchanged for cash.',
        'Три бесплатные попытки в автомате с игрушками во время платного визита. Не обменивается на деньги.',
      ),
    },
    {
      type: 'roomHour',
      value: 60,
      minMinutes: 120,
      chance: 2,
      label: text('DırDır Jackpot — 1 saat cinema hədiyyəsi', 'DırDır Jackpot — 1 free cinema hour', 'DırDır Джекпот — 1 час кинозала'),
      short: text('Jackpot: kino', 'Jackpot: cinema', 'Джекпот: кино'),
      terms: text(
        'Ən az 2 saatlıq cinema rezervasiyasında 1 saat pulsuz. Uyğun boş saatı DırDır təyin edir; artıq rezerv olunmuş saatlara tətbiq olunmur. Hədiyyə pul şəklində verilmir.',
        'One free hour with a cinema room booking of at least 2 hours. DırDır picks a suitable free slot; it does not apply to slots already booked. Cannot be exchanged for cash.',
        'Один бесплатный час при бронировании кинозала от 2 часов. Подходящее свободное время назначает DırDır; на уже забронированное время не действует. Не обменивается на деньги.',
      ),
    },
  ],
}

const SETTING_KEY = 'wheel'

const name = (max, message) => z.string().trim().max(max, message).default('')
const langs = (field, max, message) =>
  z.object({
    az: field,
    en: name(max, message),
    ru: name(max, message),
  })
const LABEL_MAX = 60
const SHORT_MAX = 24
const TERMS_MAX = 800

const prizeSchema = z
  .object({
    type: z.enum(PRIZE_TYPES, { error: 'Hədiyyənin növünü seç.' }),
    label: langs(
      z.string({ error: 'Hədiyyənin adını yaz.' }).trim().min(1, 'Hədiyyənin adını yaz.').max(LABEL_MAX, `Ən çox ${LABEL_MAX} simvol.`),
      LABEL_MAX,
      `Ən çox ${LABEL_MAX} simvol.`,
    ),
    // Çarxın üstündə yazılan qısa ad (boşdursa — tam ad)
    short: langs(name(SHORT_MAX, `Ən çox ${SHORT_MAX} simvol — çarxa sığsın.`), SHORT_MAX, `Ən çox ${SHORT_MAX} simvol — çarxa sığsın.`).default({
      az: '',
      en: '',
      ru: '',
    }),
    terms: langs(name(TERMS_MAX, `Ən çox ${TERMS_MAX} simvol.`), TERMS_MAX, `Ən çox ${TERMS_MAX} simvol.`).default({ az: '', en: '', ru: '' }),
    chance: z
      .number({ error: 'Şansı yaz.' })
      .int('Şans tam ədəd olmalıdır.')
      .min(1, 'Şans ən az 1 ola bilər.')
      .max(1000, 'Şans ən çox 1000 ola bilər.'),
    value: z.number({ error: 'Rəqəm yaz.' }).min(0, 'Mənfi ola bilməz.').max(1000, 'Çox böyükdür.').default(0),
    minMinutes: z.number({ error: 'Rəqəm yaz.' }).int('Tam dəqiqə yaz.').min(0, 'Mənfi ola bilməz.').max(1440, 'Ən çox 24 saat.').default(0),
    minPeople: z.number({ error: 'Rəqəm yaz.' }).int('Tam ədəd yaz.').min(1, 'Ən az 1.').max(30, 'Ən çox 30.').default(1),
    only: z.enum(['hall', 'room']).nullable().default(null),
  })
  .superRefine((p, ctx) => {
    const need = (ok, path, message) => ok || ctx.addIssue({ code: 'custom', path: [path], message })
    if (p.type === 'toy') need(Number.isInteger(p.value) && p.value >= 1 && p.value <= 20, 'value', 'Cəhd sayı 1–20 olmalıdır.')
    if (p.type === 'minutes') need(Number.isInteger(p.value) && p.value >= 5 && p.value <= 600, 'value', 'Pulsuz dəqiqə 5–600 olmalıdır.')
    if (p.type === 'perPerson') need(p.value >= 0.5 && p.value <= 100, 'value', 'Məbləğ 0.5–100 ₼ olmalıdır.')
    if (p.type === 'roomHour') need(Number.isInteger(p.value) && p.value >= 30 && p.value <= 600, 'value', 'Pulsuz vaxt 30–600 dəqiqə olmalıdır.')
    if (p.type === 'percent') need(p.value >= 1 && p.value <= 100, 'value', 'Faiz 1–100 olmalıdır.')
    if (p.type === 'groupFree') need(p.minPeople >= 2, 'minPeople', 'Qrup ən az 2 nəfər olmalıdır.')
    if (p.type === 'roomHour') need(p.minMinutes >= p.value + 60, 'minMinutes', 'Rezervasiya pulsuz vaxtdan ən az 1 saat uzun olmalıdır.')
  })

export const wheelSchema = z.object({
  enabled: z.boolean(),
  periodDays: z
    .number({ error: 'Gün sayını yaz.' })
    .int('Gün sayı tam ədəd olmalıdır.')
    .min(1, 'Ən az 1 gün.')
    .max(365, 'Ən çox 365 gün.'),
  // Qazanılan hədiyyədən neçə gün ərzində istifadə etmək olar
  validDays: z
    .number({ error: 'Gün sayını yaz.' })
    .int('Gün sayı tam ədəd olmalıdır.')
    .min(1, 'Ən az 1 gün.')
    .max(365, 'Ən çox 365 gün.')
    .default(7),
  prizes: z.array(prizeSchema).min(2, 'Çarxda ən az 2 hədiyyə olmalıdır.').max(10, 'Çarxda ən çox 10 hədiyyə ola bilər.'),
})

// Bazadakı ayar köhnə formadadırsa (hədiyyələrin növü yoxdur) — standart siyahı, "aktivdir" ayarı saxlanır
export async function getWheel(db = prisma) {
  const row = await db.appSetting.findUnique({ where: { key: SETTING_KEY } })
  if (!row) return DEFAULT_WHEEL
  try {
    const raw = JSON.parse(row.value)
    const parsed = wheelSchema.safeParse(raw)
    if (parsed.success) return parsed.data
    if (typeof raw?.enabled === 'boolean') return { ...DEFAULT_WHEEL, enabled: raw.enabled }
  } catch {}
  return DEFAULT_WHEEL
}

export async function saveWheel(input) {
  const wheel = wheelSchema.parse(input)
  const value = JSON.stringify(wheel)
  await prisma.appSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } })
  return wheel
}

// Şansa görə hədiyyə seçir (kriptoqrafik təsadüf — nəticəni təxmin etmək olmasın)
export function drawPrize(prizes) {
  const total = prizes.reduce((sum, p) => sum + p.chance, 0)
  let roll = randomInt(total)
  for (let i = 0; i < prizes.length; i++) {
    roll -= prizes[i].chance
    if (roll < 0) return i
  }
  return prizes.length - 1
}

// Növbəti fırlatma vaxtı: son fırlatmadan periodDays gün sonra (keçibsə — null, indi fırlada bilər)
export function nextSpinAt(lastSpinAt, periodDays, now = new Date()) {
  if (!lastSpinAt) return null
  const next = new Date(lastSpinAt.getTime() + periodDays * 24 * 60 * 60 * 1000)
  return next > now ? next : null
}

// Hədiyyənin hesaba təsiri (növündən): { kind, value, minMinutes, minPeople, only }
export function effectOf(p) {
  const only = ['minutes', 'perPerson', 'groupFree'].includes(p.type) ? 'hall' : p.type === 'roomHour' ? 'room' : p.type === 'percent' ? (p.only ?? null) : null
  return { kind: p.type, value: p.value ?? 0, minMinutes: p.minMinutes ?? 0, minPeople: p.minPeople ?? 1, only }
}

// Fırlatmada saxlanan hədiyyə: adı (az/en/ru), qısa adı, şərtləri və təsiri — admin sonra siyahını dəyişsə də qalır
export const spinPrize = (p) => ({ ...p.label, short: p.short, terms: p.terms, effect: effectOf(p) })

// Saytda göstərilən çarx — şanslar göstərilmir
export const publicPrizes = (wheel) => wheel.prizes.map((p) => ({ label: p.label, short: p.short, terms: p.terms, kind: p.type }))

// Hədiyyənin vaxtı keçibmi (istifadə olunmayıb və son tarix keçib)
export const spinExpired = (s, now = new Date()) => !s.usedAt && Boolean(s.expiresAt) && new Date(s.expiresAt) <= now

// Hədiyyə hələ istifadə oluna bilərmi (istifadə olunmayıb, vaxtı keçməyib)
export const spinOpen = (s, now = new Date()) => !s.usedAt && !spinExpired(s, now)

// Fırlatmadakı hədiyyənin təsiri. Köhnə fırlatmalarda növ yoxdur — onda adından (əvvəlki qayda):
// "15% endirim" → faiz; "Kino …%" → yalnız kinoda; "Pulsuz 30 dəq" / "1 saat" → zalda pulsuz dəqiqə; qalanı — sadə hədiyyə.
export function prizeEffect(prize) {
  if (prize?.effect?.kind) return prize.effect
  const label = String(prize?.az ?? '').toLowerCase()
  const room = /kino|cinema/.test(label)
  const percent = label.match(/(\d+(?:[.,]\d+)?)\s*%/)
  if (percent) return { kind: 'percent', value: Math.min(100, Number(percent[1].replace(',', '.'))), minMinutes: 0, minPeople: 1, only: room ? 'room' : null }
  const minutes = label.match(/(\d+)\s*(dəq|deq|dəqiqə)/)
  if (minutes) return { kind: 'minutes', value: Number(minutes[1]), minMinutes: 60, minPeople: 1, only: 'hall' }
  const hours = label.match(/(\d+(?:[.,]\d+)?)\s*saat/)
  if (hours) return { kind: 'minutes', value: Math.round(Number(hours[1].replace(',', '.')) * 60), minMinutes: 60, minPeople: 1, only: 'hall' }
  return { kind: 'gift', value: 0, minMinutes: 0, minPeople: 1, only: null }
}

// Sifarişə endirim kimi tətbiq olunmayan hədiyyələr (admin "Verildi" basır)
export const handedOver = (effect) => effect.kind === 'toy' || effect.kind === 'gift'

export const publicSpin = (s) => ({
  id: s.id,
  prize: s.prize,
  createdAt: s.createdAt,
  usedAt: s.usedAt,
  expiresAt: s.expiresAt ?? null,
  expired: spinExpired(s),
  effect: prizeEffect(s.prize),
})
