import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { PiWarningBold } from 'react-icons/pi'
import { useAdminApi } from './ui.jsx'

// DailyReport sifariş dəyişəndə bu hadisəni göndərir — xəbərdarlıq dərhal yenilənir
export const VISITS_CHANGED = 'dirdir:visits-changed'

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr']
const dayLabel = (day) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`

// Bağlanmamış sifariş xəbərdarlığı (admin panelin yuxarısında): köhnə günlərdən "davam edir" qalan sifarişlər
// həmişə, bu günün açıq sifarişləri isə 23:00-dan sonra göstərilir. Server eyni vaxtda adminlərə email da göndərir.
export default function OpenVisitsAlert() {
  const request = useAdminApi()
  const { pathname, search } = useLocation()
  const [data, setData] = useState(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      request('/admin/visits/open')
        .then((d) => alive && setData(d))
        .catch(() => {})
    load()
    const id = setInterval(load, 2 * 60 * 1000)
    window.addEventListener(VISITS_CHANGED, load)
    return () => {
      alive = false
      clearInterval(id)
      window.removeEventListener(VISITS_CHANGED, load)
    }
    // Səhifə dəyişəndə (məs. sifariş bitiriləndən sonra) yenidən yoxlanır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search])

  if (!data || data.visits.length === 0) return null

  const byDay = new Map()
  for (const v of data.visits) byDay.set(v.day, (byDay.get(v.day) ?? 0) + 1)

  return (
    <div role="alert" className="mb-5 rounded-2xl border border-brand-orange bg-brand-orange-soft px-4 py-3.5 flex gap-3">
      <PiWarningBold size={22} className="shrink-0 text-brand-orange-deep mt-0.5" />
      <div className="min-w-0">
        <p className="font-bold">Bağlanmamış sifariş var: {data.visits.length}</p>
        <p className="text-[0.86rem] text-inkdim mt-0.5">Müştəri gedibsə, sifarişə “Bitir” basın — köhnə gündə bitmə vaxtını seçmək olur.</p>
        <div className="flex flex-wrap gap-2 mt-2.5">
          {[...byDay].map(([day, count]) => (
            <Link
              key={day}
              to={day === data.today ? '/admin/hesabat' : `/admin/hesabat?gun=${day}`}
              className="inline-flex items-center gap-1.5 text-[0.84rem] font-bold px-3 py-1.5 rounded-full bg-card border border-ink/10 hover:border-primary hover:text-primary"
            >
              {day === data.today ? 'Bu gün' : dayLabel(day)} — {count} sifariş →
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
