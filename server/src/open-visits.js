import { prisma } from './db.js'
import { bakuDay } from './visits.js'
import { mailMode, sendMail } from './mail.js'

// Bağlanmamış sifarişlər haqqında xəbərdarlıq.
// Kafe 23:00-da bağlanır: bundan sonra hələ "davam edir" sifariş varsa, adminlərə (Günün hesabatı icazəsi olanlara)
// gündə bir dəfə email gedir. Admin paneldə də xəbərdarlıq zolağı görünür (GET /api/admin/visits/open).
// Yoxlamanı iki yol işə salır: server oyaq olanda hər 10 dəqiqə (index.js) və GitHub Actions-ın gündəlik
// cədvəli (.github/workflows/open-visits.yml) — Render-in pulsuz serveri boş olanda yatır, cədvəl onu oyadır.

export const CLOSING_HOUR = 23 // Bakı vaxtı
const SENT_KEY = 'notify.openVisits.day' // email hansı gün göndərilib (YYYY-MM-DD, Bakı vaxtı)
const BAKU_OFFSET_MS = 4 * 60 * 60 * 1000

export const bakuHour = (date = new Date()) => new Date(date.getTime() + BAKU_OFFSET_MS).getUTCHours()
const bakuClock = (date) => new Date(date.getTime() + BAKU_OFFSET_MS).toISOString().slice(11, 16)

export const isLate = (now = new Date()) => bakuHour(now) >= CLOSING_HOUR

export async function openVisits() {
  const visits = await prisma.visit.findMany({
    where: { endedAt: null },
    orderBy: { startedAt: 'asc' },
    select: { id: true, day: true, name: true, kind: true, people: true, startedAt: true },
  })
  return visits.map((v) => ({ ...v, startedAt: v.startedAt.toISOString() }))
}

// Admin paneldəki zolaq üçün: köhnə günlərdən qalanlar həmişə, bu günün açıqları isə 23:00-dan sonra
export async function openVisitsReport(now = new Date()) {
  const today = bakuDay(now)
  const late = isLate(now)
  const visits = await openVisits()
  const alert = visits.filter((v) => v.day < today || late)
  return { today, late, visits: alert }
}

// Bu gün üçün emaili "göndərilib" kimi qeyd edir; artıq qeyd olunubsa false (iki yoxlama eyni anda gəlsə, bir məktub gedir)
async function claimToday(today) {
  const { count } = await prisma.appSetting.updateMany({ where: { key: SENT_KEY, NOT: { value: today } }, data: { value: today } })
  if (count > 0) return true
  try {
    await prisma.appSetting.create({ data: { key: SENT_KEY, value: today } })
    return true
  } catch {
    return false // sətir var və dəyəri artıq bu gündür
  }
}

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const dayLabel = (day) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

function mailText(visits, today, siteUrl) {
  const byDay = new Map()
  for (const v of visits) byDay.set(v.day, [...(byDay.get(v.day) ?? []), v])
  const lines = []
  for (const [day, list] of byDay) {
    lines.push(`${day === today ? 'Bu gün' : dayLabel(day)} — ${list.length} sifariş:`)
    for (const v of list) {
      const where = v.kind === 'room' ? 'cinema otağı' : 'zal'
      lines.push(`  • ${v.name} (${v.people} nəfər, ${where}), başlayıb ${bakuClock(new Date(v.startedAt))}`)
    }
    lines.push(`  Bax: ${siteUrl}/admin/hesabat${day === today ? '' : `?gun=${day}`}`)
    lines.push('')
  }
  return [
    `Saat ${CLOSING_HOUR}:00-dan sonra hələ bağlanmamış ${visits.length} sifariş var.`,
    'Müştəri gedibsə, Günün hesabatında sifarişə "Bitir" basın (köhnə gündə bitmə vaxtını seçmək olur).',
    '',
    ...lines,
  ].join('\n')
}

// 23:00-dan sonra açıq sifariş varsa — adminlərə email (gündə bir dəfə). Nəticə: nə edildi
export async function notifyOpenVisits(now = new Date(), siteUrl = 'https://www.dirdir.az') {
  if (!isLate(now)) return { sent: false, reason: 'early' }
  if (mailMode() === null) return { sent: false, reason: 'no-mail' }
  const today = bakuDay(now)
  const visits = await openVisits()
  if (visits.length === 0) return { sent: false, reason: 'none' }

  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', blockedAt: null, OR: [{ isSuperAdmin: true }, { permissions: { has: 'hesabat' } }] },
    select: { email: true },
  })
  if (admins.length === 0) return { sent: false, reason: 'no-admins' }
  if (!(await claimToday(today))) return { sent: false, reason: 'already-sent' }

  const subject = `Bağlanmamış sifariş: ${visits.length}`
  const text = mailText(visits, today, siteUrl)
  let failed = 0
  for (const { email } of admins) {
    try {
      await sendMail({ to: email, subject, text, footer: 'Bu məktub avtomatik gəlir: hər gün 23:00-dan sonra açıq sifariş qalanda.' })
    } catch (err) {
      failed++
      console.error('Bağlanmamış sifariş məktubu getmədi:', err.message)
    }
  }
  // Heç kimə getmədisə, növbəti yoxlama yenidən cəhd etsin
  if (failed === admins.length) await prisma.appSetting.deleteMany({ where: { key: SENT_KEY, value: today } })
  return { sent: failed < admins.length, count: visits.length, recipients: admins.length - failed }
}
