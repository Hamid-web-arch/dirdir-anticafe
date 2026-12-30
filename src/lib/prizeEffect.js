// Hədiyyə çarxının hədiyyəsinin hesaba təsiri. Serverdəki server/src/wheel.js → prizeEffect ilə eynidir.
// Yeni hədiyyələrdə növü və şərtləri fırlatmada saxlanır (prize.effect); köhnələrdə — adından anlaşılır.
export function prizeEffect(prize) {
  if (prize?.effect?.kind) return prize.effect
  const text = String(prize?.az ?? '').toLowerCase()
  const room = /kino|cinema/.test(text)
  const percent = text.match(/(\d+(?:[.,]\d+)?)\s*%/)
  if (percent) return { kind: 'percent', value: Math.min(100, Number(percent[1].replace(',', '.'))), minMinutes: 0, minPeople: 1, only: room ? 'room' : null }
  const minutes = text.match(/(\d+)\s*(dəq|deq|dəqiqə)/)
  if (minutes) return { kind: 'minutes', value: Number(minutes[1]), minMinutes: 60, minPeople: 1, only: 'hall' }
  const hours = text.match(/(\d+(?:[.,]\d+)?)\s*saat/)
  if (hours) return { kind: 'minutes', value: Math.round(Number(hours[1].replace(',', '.')) * 60), minMinutes: 60, minPeople: 1, only: 'hall' }
  return { kind: 'gift', value: 0, minMinutes: 0, minPeople: 1, only: null }
}

// Sifarişə endirim kimi tətbiq olunmayan hədiyyələr — admin "Verildi" basır
export const handedOver = (effect) => effect?.kind === 'toy' || effect?.kind === 'gift'

// Hədiyyə növünün ikonu (çarxda, kabinetdə, admin paneldə)
export const PRIZE_ICONS = { toy: '🧸', minutes: '⏱️', perPerson: '🪙', groupFree: '👥', roomHour: '🎬', percent: '🏷️', gift: '🎁' }
export const prizeIcon = (kind) => PRIZE_ICONS[kind] ?? '🎁'

// Admin paneldə növlərin adı
export const PRIZE_KINDS = {
  toy: 'Oyuncaq aparatı — cəhd sayı',
  minutes: 'Ümumi zal — pulsuz dəqiqə',
  perPerson: 'Ümumi zal — adambaşı manat endirim',
  groupFree: 'Ümumi zal — qrupla gələn sahibinə 100%',
  roomHour: 'Cinema otağı — pulsuz saat',
  percent: 'Faiz endirim',
  gift: 'Sadə hədiyyə (çay, desert…)',
}

const hoursText = (m) => (m % 60 === 0 ? `${m / 60} saat` : `${m} dəq`)

// Adminə qısa izah: hesaba necə tətbiq olunur və şərtləri
export function effectText(effect) {
  const min = Number(effect.minMinutes) || 0
  switch (effect.kind) {
    case 'toy':
      return `oyuncaq aparatında ${effect.value} cəhd · "Verildi" ilə verilir`
    case 'minutes':
      return `zalda ${hoursText(effect.value)} pulsuz · ən az ${hoursText(min || 60)} ödənişli`
    case 'perPerson':
      return `hər ödənişli nəfərə ${effect.value} ₼ · zalda, seans ən az ${hoursText(min)}; tələbə endirimi ilə birlikdə`
    case 'groupFree':
      return `sahibinin payı 100% · zalda, ən az ${effect.minPeople} nəfər və ${hoursText(min)}`
    case 'roomHour':
      return `kinoda ${hoursText(effect.value)} pulsuz · rezervasiya ən az ${hoursText(min)}`
    case 'percent': {
      const where = effect.only === 'room' ? 'yalnız kino' : effect.only === 'hall' ? 'yalnız zal' : 'zal və kino'
      return `${effect.value}% endirim · ${where}`
    }
    default:
      return 'sadə hədiyyə — hesaba təsir etmir, "Verildi" ilə verilir'
  }
}

// Növbəti fırlatmaya qalan vaxt: "2 gün 3 saat", "5 saat 10 dəq", "12 dəq"
export function waitText(until, t) {
  const ms = Math.max(0, new Date(until).getTime() - Date.now())
  const minutes = Math.ceil(ms / 60000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days) return t('wheel.waitDays', { days, hours })
  if (hours) return t('wheel.waitHours', { hours, minutes: minutes % 60 })
  return t('wheel.waitMinutes', { minutes })
}
