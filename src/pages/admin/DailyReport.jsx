import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  PiArmchairBold,
  PiArrowCounterClockwiseBold,
  PiCalendarBlankBold,
  PiCaretDownBold,
  PiCaretLeftBold,
  PiCaretRightBold,
  PiCheckBold,
  PiCheckCircleFill,
  PiClockBold,
  PiCoinsBold,
  PiCreditCardBold,
  PiFilmSlateBold,
  PiMagnifyingGlassBold,
  PiMinusBold,
  PiMoneyBold,
  PiPencilSimpleBold,
  PiPlayFill,
  PiPlusBold,
  PiStopFill,
  PiStudentBold,
  PiTicketBold,
  PiTagBold,
  PiHandCoinsBold,
  PiCrownBold,
  PiTrashBold,
  PiUserCircleCheckBold,
  PiUsersBold,
  PiXBold,
  PiFilePdfBold,
  PiFileXlsBold,
  PiSignOutBold,
} from 'react-icons/pi'
import { downloadCsv, downloadPdf, dayText } from './exportReport.js'
import { usePricing } from '../../pricing/PricingContext.jsx'
import {
  visitPrice,
  visitMinutes,
  elapsedClock,
  durationText,
  useNow,
  bakuDay,
  bakuTime,
  shiftDay,
  toBakuInput,
  fromBakuInput,
  studentTiers,
  paymentSplit,
} from '../../pricing/visitPrice.js'
import { formatAzDate } from '../../i18n/index.jsx'
import { tierStyle } from '../../lib/club.js'
import { useAdminApi, card, Button, ConfirmButton, Label, TextInput, ErrorBox, Spinner } from './ui.jsx'
import { useConfirm } from '../../components/ConfirmDialog.jsx'
import { VISITS_CHANGED } from './OpenVisitsAlert.jsx'
import { effectText, handedOver, prizeIcon } from '../../lib/prizeEffect.js'

// Məbləğ: 4 → "4₼", 5.5 → "5.50₼"
const money = (n) => `${Number.isInteger(n) ? n : n.toFixed(2)}₼`
const round2 = (n) => Math.round(n * 100) / 100

// Xüsusi endirim formada: { type: 'percent' | 'amount', value: '' } (mətn — sahəni boşaltmaq olsun)
const EMPTY_DISCOUNT = { type: 'percent', value: '' }
// Formadakı endirim → serverə; boşdursa və ya 0-dırsa — endirim yoxdur (null)
const discountBody = (d) => {
  const value = Number(String(d.value).replace(',', '.'))
  return String(d.value).trim() !== '' && value > 0 ? { type: d.type, value } : null
}
// Tətbiq olunan endirimin adı (cəmlənmir — ən böyüyü)
const DISCOUNT_SOURCE = {
  student: 'tələbə endirimi',
  promo: 'promokod',
  custom: 'xüsusi endirim',
  club: 'DırDır Club',
  gift: 'hədiyyə çarxı',
  mixed: 'endirimlər',
}

// Sifariş ümumi "nağd + kart" ilə ödənilib — nəfərlərə bölünmür, yalnız sifarişin nağd və kart cəmi görünür
const orderSplitPaid = (v) => v.paymentMethod === 'split' && v.cashAmount != null && (v.persons?.length ?? 0) > 0

// Hədiyyə bu yerdə (zal / kino) işləyirmi
const giftFits = (effect, kind) => effect && !handedOver(effect) && (!effect.only || effect.only === kind)

// Müştərinin DırDır Club statusu: "☕ Qonaq · −10%" (axtarışda və seçiləndə)
function ClubTag({ club, kind = 'hall' }) {
  if (!club?.tier) return null
  const { tier } = club
  const style = tierStyle(tier.color)
  const percent = kind === 'room' ? tier.roomPercent : tier.hallPercent
  return (
    <span className={`inline-flex items-center gap-1 text-[0.7rem] font-bold px-2 py-0.5 rounded-full ${style.soft} ${style.text}`}>
      {tier.icon} {tier.name.az}
      {percent > 0 && ` · −${percent}%`}
      {percent > 0 && tier.minHours > 0 && ` (${tier.minHours} saatdan)`}
    </span>
  )
}
// Beh formada: { amount: '', method: 'cash' | 'card' }
const EMPTY_DEPOSIT = { amount: '', method: 'cash' }
// Formadakı beh → serverə; boşdursa və ya 0-dırsa — beh yoxdur (null)
const depositBody = (d) => {
  const amount = Number(String(d.amount).replace(',', '.'))
  return String(d.amount).trim() !== '' && amount > 0 ? { amount, method: d.method } : null
}
// Bir neçə seansın pulu ödəniş üsuluna görə (beh öz üsulunda, qalıq bitəndə seçilən üsulda)
const sumSplit = (visits, method) => round2(visits.reduce((s, v) => s + paymentSplit(v)[method], 0))
// "−15%" və ya "−2₼"
const discountLabel = (type, value) => (type === 'amount' ? `−${money(value)}` : `−${value}%`)

// Ödəniş üsulları — seans bitəndə seçilir
const PAYMENT = {
  cash: { label: 'Nağd', icon: PiMoneyBold },
  card: { label: 'Kart', icon: PiCreditCardBold },
}

// Ödəniş seçimi: nağd, kart və ya "nağd + kart" (bir hissəsi nağd, qalanı kartla)
const PAY_OPTIONS = {
  ...PAYMENT,
  split: { label: 'Nağd + kart', short: 'N + K', icon: PiCoinsBold },
}

// "Nağd + kart": nağd hissəni yaz, kart hissə özü hesablanır. due — ödəniləcək məbləğ.
// Düzgündür: 0 ilə məbləğ arası (hamısı nağd — "nağd", 0 — "kart" kimi yazılır).
const cashValid = (cash, due) => cash !== '' && cash != null && Number(cash) >= 0 && round2(Number(cash)) <= round2(Math.max(0, due))
function CashSplit({ id, due, value, onChange, autoFocus }) {
  const cash = Number(value)
  const ok = cashValid(value, due)
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-[0.8rem]">
      <label htmlFor={id} className="font-bold">
        Nağd
      </label>
      <span className={`inline-flex items-center bg-bg border-2 rounded-lg ${value && !ok ? 'border-brand-pink' : 'border-ink/15'}`}>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-[4.5rem] bg-transparent px-2 py-1 font-bold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="pr-2 text-inkdim">₼</span>
      </span>
      <span className={`font-bold tabular-nums ${value && !ok ? 'text-brand-pink-deep' : 'text-inkdim'}`}>
        {value && !ok
          ? `0 ilə ${money(due)} arası`
          : ok && round2(cash) === round2(due)
            ? 'hamısı nağd'
            : ok && cash === 0
              ? 'hamısı kart'
              : `+ kart ${money(round2(due - (ok ? cash : 0)))}`}
      </span>
    </span>
  )
}

// Seansın növü
const KINDS = {
  hall: { label: 'Ümumi zal', short: 'Zal', icon: PiArmchairBold },
  room: { label: 'Cinema otağı', short: 'Kino', icon: PiFilmSlateBold },
}

const dayLabel = (day, options = { day: 'numeric', month: 'long', year: 'numeric' }) => formatAzDate(`${day}T12:00:00`, options)

// Günün hesabatı: admin hər gələn müştərinin seansını başladır, məbləğ canlı hesablanır.
// Gün URL-dədir (?gun=2026-11-07) — tarixçədən seçilən gün səhifə yenilənəndə də qalır.
export default function AdminDailyReport() {
  const request = useAdminApi()
  const pricing = usePricing()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState(null) // { day, today, visits }
  const [error, setError] = useState(null)
  const [daysVersion, setDaysVersion] = useState(0) // tarixçəni yeniləmək üçün
  const [pdfBusy, setPdfBusy] = useState(false)
  const [toast, notify] = useToast()
  const requested = params.get('gun')

  const load = useCallback(async () => {
    try {
      const d = await request(`/admin/visits${requested ? `?day=${requested}` : ''}`)
      setData(d)
      setError(null)
    } catch (err) {
      setError(err)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested])

  useEffect(() => {
    setData(null)
    load()
  }, [load])

  const isToday = data && data.day === data.today
  const hasActive = Boolean(data?.visits.some((v) => !v.endedAt))

  // Bu gün açıqdırsa, başqa cihazdan edilən dəyişikliklər də görünsün
  useEffect(() => {
    if (!isToday) return
    const id = setInterval(load, 30_000)
    return () => clearInterval(id)
  }, [isToday, load])

  const now = useNow(1000, hasActive)

  const goTo = (day) => {
    if (!day) return
    setParams(data && day === data.today ? {} : { gun: day })
  }

  // Seans dəyişəndə siyahını yerində yeniləyirik, tarixçənin cəmini də
  const replace = (visit) => {
    setData((d) => {
      const others = d.visits.filter((v) => v.id !== visit.id)
      // Başlama vaxtı başqa günə keçibsə, bu gündən çıxır
      const visits = visit.day === d.day ? [...others, visit] : others
      return { ...d, visits: visits.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt)) }
    })
    setDaysVersion((v) => v + 1)
    window.dispatchEvent(new Event(VISITS_CHANGED)) // bağlanmamış sifariş xəbərdarlığı yenilənsin
  }
  const remove = (id) => {
    setData((d) => ({ ...d, visits: d.visits.filter((v) => v.id !== id) }))
    setDaysVersion((v) => v + 1)
    window.dispatchEvent(new Event(VISITS_CHANGED)) // bağlanmamış sifariş xəbərdarlığı yenilənsin
  }

  const visits = data?.visits ?? []
  const active = visits.filter((v) => !v.endedAt)
  const ended = visits.filter((v) => v.endedAt)
  const liveAmount = (v) => visitPrice(pricing, visitMinutes(v.startedAt, now), v).amount
  const roomBusy = active.find((v) => v.kind === 'room')
  const peopleCount = visits.reduce((sum, v) => sum + v.people, 0)
  const endedTotal = round2(ended.reduce((sum, v) => sum + v.amount, 0))
  const paidBy = (method) => sumSplit(ended, method)
  const total = round2(endedTotal + active.reduce((sum, v) => sum + liveAmount(v), 0))

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-[1.6rem] sm:text-[1.9rem] leading-tight">Günün hesabatı</h1>
          <p className="text-inkdim text-[0.9rem]">
            {data ? (isToday ? `Bu gün, ${dayLabel(data.day)}` : dayLabel(data.day)) : ' '}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DayPicker day={data?.day ?? requested} today={data?.today} onChange={goTo} />
          {data && (
            <span className="inline-flex gap-1">
              <Button
                variant="outline"
                size="sm"
                title="PDF faylı kimi yüklə"
                loading={pdfBusy}
                onClick={async () => {
                  setPdfBusy(true)
                  try {
                    await downloadPdf({
                      filename: `dirdir-hesabat-${data.day}`,
                      title: 'Günün hesabatı',
                      subtitle: dayText(data.day),
                      visits: data.visits,
                      mode: 'day',
                    })
                  } catch (err) {
                    setError(err)
                  } finally {
                    setPdfBusy(false)
                  }
                }}
              >
                <PiFilePdfBold size={16} /> PDF
              </Button>
              <Button
                variant="outline"
                size="sm"
                title="Excel faylı kimi yüklə"
                onClick={() => downloadCsv({ filename: `dirdir-hesabat-${data.day}`, visits: data.visits })}
              >
                <PiFileXlsBold size={16} /> Excel
              </Button>
            </span>
          )}
        </div>
      </header>

      <ErrorBox error={error} />

      {!data ? (
        !error && <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Stat icon={PiUsersBold} label="Müştəri" value={peopleCount} />
            <Stat
              icon={PiClockBold}
              label="İndi içəridə"
              value={active.reduce((sum, v) => sum + v.people, 0)}
              accent={active.length > 0}
            />
            <Stat icon={PiMoneyBold} label="Nağd" value={money(paidBy('cash'))} />
            <Stat icon={PiCreditCardBold} label="Kart" value={money(paidBy('card'))} />
            <Stat icon={PiHandCoinsBold} label="Beh" value={money(paidBy('deposit'))} />
            <Stat
              icon={PiCoinsBold}
              label={active.length ? 'Cəmi (canlı)' : 'Cəmi'}
              value={money(total)}
              hint={active.length ? `Bitmiş: ${money(endedTotal)}` : null}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
            <div className="flex flex-col gap-5 xl:sticky xl:top-6">
              {!isToday && (
                <div className={`${card} text-[0.9rem] text-inkdim`}>
                  Keçmiş günə baxırsan: <b className="text-ink">{dayLabel(data.day)}</b>. Unudulan sifarişi aşağıdan bu günə yaz —
                  başlama saatını seç, sonra cədvəldə "Bitir" basıb bitmə vaxtını və ödənişi qeyd et.
                  <Button variant="dark" size="sm" className="mt-3" onClick={() => goTo(data.today)}>
                    Bu günə qayıt
                  </Button>
                </div>
              )}
              <NewVisit
                key={data.day}
                day={isToday ? null : data.day}
                onCreated={(visit) => {
                  replace(visit)
                  notify(isToday ? `${visit.name} — seans başladı` : `${visit.name} — sifariş ${dayLabel(data.day)} gününə yazıldı, indi "Bitir" ilə bağla`)
                }}
                roomBusy={isToday ? roomBusy : null}
              />
              <History day={data.day} today={data.today} version={daysVersion} onSelect={goTo} />
            </div>

            <VisitsTable
              visits={visits}
              now={now}
              pricing={pricing}
              isToday={isToday}
              onChange={replace}
              onDelete={remove}
              notify={notify}
            />
          </div>
        </>
      )}
      <Toast toast={toast} />
    </div>
  )
}

// Qısa təsdiq mesajı (aşağıda, 3 saniyə)
function useToast() {
  const [toast, setToast] = useState(null)
  const timer = useRef(null)
  const notify = useCallback((text) => {
    clearTimeout(timer.current)
    setToast({ text, id: Date.now() })
    timer.current = setTimeout(() => setToast(null), 3000)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return [toast, notify]
}

function Toast({ toast }) {
  return (
    <div aria-live="polite" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
      {toast && (
        <div
          key={toast.id}
          className="flex items-center gap-2 bg-ink text-bg px-4 py-2.5 rounded-full shadow-lg font-bold text-[0.9rem]"
        >
          <PiCheckCircleFill size={18} className="text-brand-teal" /> {toast.text}
        </div>
      )}
    </div>
  )
}

// Günün seansları — cədvəl (kağız jurnal kimi): giriş saatı sırası ilə, aşağıda cəm sətri.
// Davam edən seansda "Çıxış" yerində canlı saat, Nağd/Kart yerində canlı məbləğ.
function VisitsTable({ visits, now, pricing, isToday, onChange, onDelete, notify }) {
  const th = 'px-3 py-2.5 text-[0.78rem] font-bold whitespace-nowrap border-b-2 border-brand-orange/40'
  const paid = (method) => sumSplit(visits, method)
  const unknown = sumSplit(visits, 'other')
  const live = round2(
    visits.filter((v) => !v.endedAt).reduce((s, v) => s + visitPrice(pricing, visitMinutes(v.startedAt, now), v).amount, 0),
  )
  const people = visits.reduce((s, v) => s + v.people, 0)
  const td = 'px-3 py-2.5'

  return (
    <section className={`${card} !p-0 overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[0.9rem] tabular-nums border-collapse">
          <thead className="bg-brand-orange-soft">
            <tr>
              <th className={`${th} text-left`}>Müştəri</th>
              <th className={`${th} text-right`}>Say</th>
              <th className={`${th} text-left`}>Yer</th>
              <th className={`${th} text-left`}>Giriş</th>
              <th className={`${th} text-left`}>Çıxış</th>
              <th className={`${th} text-right`}>Nağd</th>
              <th className={`${th} text-right`}>Kart</th>
              <th className={`${th} text-right`}>Beh</th>
              <th className={th}>
                <span className="sr-only">Əməliyyatlar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visits.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-inkdim">
                  {isToday ? 'Hələ müştəri yoxdur. Soldan yeni müştəri başlat.' : 'Bu gün üçün qeyd yoxdur.'}
                </td>
              </tr>
            ) : (
              visits.map((v) => (
                <VisitTableRow key={v.id} tone={rowTone(visits, v)} visit={v} now={now} pricing={pricing} onChange={onChange} onDelete={onDelete} notify={notify} />
              ))
            )}
          </tbody>
          {visits.length > 0 && (
            <tfoot>
              <tr className="font-bold bg-ink/[0.03] border-t-2 border-ink/15">
                <td className={td}>Cəmi</td>
                <td className={`${td} text-right`}>{people}</td>
                <td colSpan={3} className={`${td} text-[0.8rem] font-semibold text-inkdim`}>
                  {live > 0 && `Davam edənlər hələlik: ${money(live)}`}
                  {unknown > 0 && `${live > 0 ? ' · ' : ''}Üsulsuz: ${money(unknown)}`}
                </td>
                <td className={`${td} text-right`}>{money(paid('cash'))}</td>
                <td className={`${td} text-right`}>{money(paid('card'))}</td>
                <td className={`${td} text-right`}>{money(paid('deposit'))}</td>
                <td className={td} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  )
}

// Sifariş sətrinin fonu: davam edən sifarişlər növbə ilə iki fərqli rəngdə (yan-yana olanlar qarışmasın),
// bitənlər — ağ fonda
function rowTone(visits, visit) {
  if (visit.endedAt) return 'bg-card'
  const index = visits.filter((v) => !v.endedAt).indexOf(visit)
  return index % 2 === 0 ? 'bg-brand-teal-soft/60' : 'bg-brand-purple-soft/60'
}

// Cədvəlin bir sətri. "Bitir" basılanda altında ödəniş seçimi, "Düzəlt" basılanda düzəliş forması açılır.
function VisitTableRow({ tone = '', visit, now, pricing, onChange, onDelete, notify }) {
  const request = useAdminApi()
  const [editing, setEditing] = useState(false)
  const [ending, setEnding] = useState(false) // "Bitir" basılıb — ödəniş üsulu soruşulur
  const [splitCash, setSplitCash] = useState(null) // "Nağd + kart" açıqdır — nağd hissə (mətn)
  const [leaving, setLeaving] = useState(null) // "Getdi" basılan nəfərin id-si
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const isActive = !visit.endedAt
  const isRoom = visit.kind === 'room'
  // Keçmiş günə yazılıb, hələ bağlanmayıb: "Bitir"də bitmə vaxtı seçilir (ilkin — başlamadan 1 saat sonra)
  const pastDay = isActive && visit.day !== bakuDay()
  const [endAt, setEndAt] = useState(() => toBakuInput(new Date(new Date(visit.startedAt).getTime() + 3600_000)))
  const endValid = Boolean(endAt) && !Number.isNaN(Date.parse(`${endAt}:00Z`))
  const endDate = pastDay && endValid ? new Date(fromBakuInput(endAt)) : now
  const minutes = isActive ? visitMinutes(visit.startedAt, endDate) : visit.minutes
  const price = visitPrice(pricing, minutes, visit)
  const amount = isActive ? price.amount : visit.amount

  const act = async (path, options, message) => {
    if (pastDay && path.endsWith('/end')) options = { ...options, body: { ...options.body, endedAt: fromBakuInput(endAt) } }
    setBusy(true)
    setError(null)
    try {
      const res = await request(path, options)
      // Sətir cədvəldə qalır (bitən seans yerini dəyişmir) — ödəniş seçimi bağlanmalıdır
      setEnding(false)
      setLeaving(null)
      if (res?.visit) onChange(res.visit)
      else onDelete(visit.id)
      notify(typeof message === 'function' ? message(res?.visit) : message)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const grouped = hasPersonsList(visit)
  const td = `px-3 py-2.5 align-top ${grouped ? 'pb-1.5' : 'border-b border-ink/10'}`
  const full = (children, extra = '') => (
    <tr>
      <td colSpan={9} className={`px-3 py-3 border-b border-ink/10 ${extra}`}>
        {children}
      </td>
    </tr>
  )

  if (editing) {
    return full(
      <EditVisit
        visit={visit}
        onCancel={() => setEditing(false)}
        onSaved={(v) => {
          onChange(v)
          setEditing(false)
          notify('Düzəliş saxlandı')
        }}
      />,
      'bg-card',
    )
  }

  // Bitmiş seansın pulu ödəniş üsullarının sütunlarında (beh öz üsulunda, qalıq bitəndə seçilən üsulda);
  // üsulu qeyd olunmayan hissə — Nağd sütununda "?" ilə
  const split = paymentSplit(visit)
  const paidIn = (method) => (
    <>
      {split[method] !== 0 && money(split[method])}
      {method === 'cash' && split.other !== 0 && (
        <span title="Ödəniş üsulu qeyd olunmayıb" className="block">
          {money(split.other)} ?
        </span>
      )}
    </>
  )
  // Bitəndə ödəniləcək: məbləğ − beh (mənfidirsə — müştəriyə qaytarılır)
  const deposit = Number(visit.deposit ?? 0)
  const leftPaid = (visit.persons ?? []).reduce((s, p, i) => (p.leftAt && p.paymentMethod ? s + Number(p.amount ?? 0) - (i === 0 ? deposit : 0) : s), 0)
  const due = round2(amount - deposit - leftPaid)
  const stayed = (visit.persons ?? []).filter((p) => !p.leftAt).length
  const toPay = (visit.persons ?? []).filter((p) => !p.leftAt || !p.paymentMethod).length
  const canLeave = isActive && !isRoom && stayed > 1 && !pastDay
  const iconBtn = 'p-1.5 rounded-lg text-inkdim hover:text-ink hover:bg-ink/5 disabled:opacity-40'

  return (
    <>
      <tr className={`${tone} border-t-2 border-ink/20`}>
        <td className={td}>
          <div className="font-bold">{visit.name}</div>
          <div className="flex flex-wrap gap-1 mt-0.5 empty:hidden">
            <VisitBadges visit={visit} inTable />
          </div>
          {grouped && <div className="text-[0.75rem] text-inkdim mt-0.5">{personsSummary(visit.persons)}</div>}
          {price.discount > 0 && (
            <div className="text-[0.72rem] text-inkdim mt-0.5">
              {price.clubDiscount > 0 && price.discountSource !== 'club'
                ? `${DISCOUNT_SOURCE[price.discountSource]} −${money(round2(price.discount - price.clubDiscount))} · DırDır Club −${money(price.clubDiscount)}`
                : `${DISCOUNT_SOURCE[price.discountSource]} −${money(price.discount)}`}
            </div>
          )}
          {visit.note && <div className="text-[0.75rem] italic text-inkdim mt-0.5">{visit.note}</div>}
        </td>
        <td className={`${td} text-right font-semibold`}>{visit.people}</td>
        <td className={td}>{isRoom ? 'Kino' : 'Zal'}</td>
        <td className={td}>{bakuTime(visit.startedAt)}</td>
        <td className={td}>
          {isActive ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-brand-teal-deep">
              <span className="w-2 h-2 rounded-full bg-brand-teal animate-pulse" />
              {elapsedClock(visit.startedAt, now)}
            </span>
          ) : (
            <>
              {bakuTime(visit.endedAt)}
              <div className="text-[0.72rem] text-inkdim">{durationText(visit.minutes)}</div>
            </>
          )}
        </td>
        {isActive ? (
          <td colSpan={3} className={`${td} text-right`}>
            {/* Beh (və ya tez gedənlərin ödədiyi) varsa — iri rəqəm ödəniləcək qalıqdır, cəmi altda */}
            {deposit > 0 || leftPaid > 0 ? (
              <>
                <div className="font-display font-bold text-primary text-[1.05rem] leading-tight">
                  <span className="text-[0.72rem] font-sans font-bold text-inkdim mr-1">{due >= 0 ? 'qalıq' : 'qaytarılmalı'}</span>
                  {money(Math.abs(due))}
                </div>
                <div className="text-[0.7rem] text-inkdim">
                  cəmi {money(amount)}
                  {deposit > 0 && ` · beh ${money(deposit)}`}
                  {leftPaid > 0 && ` · ödənib ${money(round2(leftPaid))}`}
                </div>
              </>
            ) : (
              <div className="font-display font-bold text-primary text-[1.05rem] leading-tight">{money(amount)}</div>
            )}
            <div className="text-[0.7rem] text-inkdim">
              canlı · {!isRoom && visit.people > 1 ? `${visit.people} × ${money(price.perPerson)} · ` : ''}
              {price.capped ? 'stop çek' : `${price.billedHours} saat`}
            </div>
          </td>
        ) : (
          <>
            <td className={`${td} text-right font-semibold`}>{paidIn('cash')}</td>
            <td className={`${td} text-right font-semibold`}>{paidIn('card')}</td>
            <td className={`${td} text-right font-semibold`}>
              {split.deposit !== 0 && (
                <>
                  {money(split.deposit)}
                  <span className="block text-[0.7rem] font-normal text-inkdim">{PAYMENT[visit.depositMethod]?.label.toLowerCase() ?? '?'}</span>
                </>
              )}
            </td>
          </>
        )}
        <td className={`${td} text-right whitespace-nowrap`}>
          <span className="inline-flex items-center gap-0.5">
            {isActive ? (
              <Button variant="dark" size="sm" onClick={() => setEnding((v) => !v)} className="mr-1">
                <PiStopFill size={12} /> Bitir
              </Button>
            ) : (
              <button
                type="button"
                title="Davam etdir"
                aria-label="Davam etdir"
                disabled={busy}
                onClick={() => act(`/admin/visits/${visit.id}/resume`, { method: 'POST' }, `${visit.name} — seans yenidən davam edir`)}
                className={iconBtn}
              >
                <PiArrowCounterClockwiseBold size={16} />
              </button>
            )}
            <button type="button" title="Düzəlt" aria-label="Düzəlt" onClick={() => setEditing(true)} className={iconBtn}>
              <PiPencilSimpleBold size={16} />
            </button>
            <ConfirmButton question="Bu seans hesabatdan silinəcək." onConfirm={() => act(`/admin/visits/${visit.id}`, { method: 'DELETE' }, 'Seans silindi')}>
              <PiTrashBold size={16} />
            </ConfirmButton>
          </span>
        </td>
      </tr>
      {grouped && (
        <PersonRows
          visit={visit}
          shares={isActive ? price.persons : null}
          tone={tone}
          canLeave={canLeave}
          busy={busy}
          onLeave={setLeaving}
          onReturn={(p, label) => act(`/admin/visits/${visit.id}/persons/${p.id}/return`, { method: 'POST' }, `${label} yenidən sifarişdədir`)}
        />
      )}
      {leaving &&
        canLeave &&
        full(
          <LeavePerson
            visit={visit}
            personId={leaving}
            pricing={pricing}
            busy={busy}
            onCancel={() => setLeaving(null)}
            onLeave={(body, label) =>
              act(`/admin/visits/${visit.id}/persons/${leaving}/leave`, { method: 'POST', body }, (v) => {
                const p = v.persons.find((x) => x.id === leaving)
                return `${label} getdi — ${money(p?.amount ?? 0)} ${p?.paymentMethod ? 'ödədi' : 'sonda ödəyəcək'}`
              })
            }
          />,
          'bg-brand-orange-soft/40',
        )}
      {ending &&
        pastDay &&
        full(
          <label className="flex flex-wrap items-center justify-end gap-2 text-[0.85rem] font-bold">
            Bitmə vaxtı
            <input
              type="datetime-local"
              value={endAt}
              onChange={(e) => setEndAt(e.target.value)}
              className={`bg-bg border-2 rounded-lg px-2 py-1 font-bold ${endValid ? 'border-ink/15' : 'border-brand-pink'}`}
            />
            <span className="text-inkdim font-semibold">{durationText(minutes)}</span>
          </label>,
          'bg-brand-teal-soft/30',
        )}
      {ending &&
        isActive &&
        toPay > 1 &&
        full(
          <EndPersons
            visit={visit}
            shares={price.persons ?? []}
            amount={amount}
            busy={busy}
            onCancel={() => setEnding(false)}
            onEnd={(body) => act(`/admin/visits/${visit.id}/end`, { method: 'POST', body }, (v) => `${visit.name} — sifariş bitdi: ${money(v.amount)}`)}
          />,
          'bg-brand-teal-soft/30',
        )}
      {ending &&
        isActive &&
        !(toPay > 1) &&
        full(
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span className="text-[0.88rem] font-bold mr-1">
              {visit.name} · {deposit > 0 ? `cəmi ${money(amount)} · beh ${money(deposit)} · ` : ''}
              {due >= 0 ? 'ödəniş' : 'qaytarılmalı'}: <span className="text-primary">{money(Math.abs(due))}</span>
            </span>
            {Object.entries(PAYMENT).map(([method, { label, icon: Icon }]) => (
              <Button
                key={method}
                variant="dark"
                size="sm"
                loading={busy}
                onClick={() =>
                  act(
                    `/admin/visits/${visit.id}/end`,
                    { method: 'POST', body: { paymentMethod: method } },
                    (v) =>
                      `${visit.name} — seans bitdi: ${money(v.amount)}${deposit > 0 ? ` (beh ${money(deposit)}, qalıq ${money(round2(v.amount - deposit))} · ${label})` : ` · ${label}`}`,
                  )
                }
              >
                <Icon size={15} /> {label}
              </Button>
            ))}
            <Button variant={splitCash === null ? 'outline' : 'primary'} size="sm" onClick={() => setSplitCash((v) => (v === null ? '' : null))}>
              <PiCoinsBold size={15} /> Nağd + kart
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEnding(false)}>
              Ləğv et
            </Button>
            {splitCash !== null && (
              <div className="basis-full flex flex-wrap items-center justify-end gap-2 mt-1">
                <CashSplit id={`split-${visit.id}`} due={due} value={splitCash} onChange={setSplitCash} autoFocus />
                <Button
                  variant="dark"
                  size="sm"
                  loading={busy}
                  disabled={!cashValid(splitCash, due)}
                  onClick={() =>
                    act(
                      `/admin/visits/${visit.id}/end`,
                      { method: 'POST', body: { paymentMethod: 'split', cashAmount: round2(Number(splitCash)) } },
                      (v) => `${visit.name} — seans bitdi: ${money(v.amount)} · nağd ${money(round2(Number(splitCash)))} + kart ${money(round2(v.amount - deposit - Number(splitCash)))}`,
                    )
                  }
                >
                  <PiStopFill size={12} /> Bitir
                </Button>
              </div>
            )}
          </div>,
          'bg-brand-teal-soft/30',
        )}
      {error && full(<ErrorBox error={error} />)}
    </>
  )
}

// Seansın nişanları: cinema otağı, nəfər sayı, tələbə, promokod, qeydiyyatlı
// inTable — cədvəldə "Cinema otağı" və nəfər sayı öz sütunlarındadır, nişan kimi təkrarlanmır
function VisitBadges({ visit, inTable }) {
  const isRoom = visit.kind === 'room'
  const badge = 'inline-flex items-center gap-1 text-[0.7rem] font-bold px-2 py-0.5 rounded-full'
  return (
    <>
      {isRoom && !inTable && (
        <span className={`${badge} text-brand-orange-deep bg-brand-orange-soft`}>
          <PiFilmSlateBold size={13} /> Cinema otağı
        </span>
      )}
      {visit.people > 1 && !inTable && (
        <span className={`${badge} text-brand-purple-deep bg-brand-purple-soft`}>
          <PiUsersBold size={13} /> {visit.people} nəfər
        </span>
      )}
      {visit.students > 0 && !isRoom && !(visit.persons?.length > 1) && (
        <span className={`${badge} text-brand-cyan-deep bg-brand-cyan-soft`}>
          <PiStudentBold size={13} /> {visit.people > 1 ? `${visit.students} tələbə` : 'Tələbə'}
        </span>
      )}
      {visit.promoCode && (
        <span className={`${badge} text-brand-pink-deep bg-brand-pink-soft`}>
          <PiTicketBold size={13} /> {visit.promoCode} −{visit.promoPercent}%
        </span>
      )}
      {visit.club && !visit.persons?.length && (
        <span className={`${badge} text-brand-orange-deep bg-brand-orange-soft`} title="DırDır Club statusu (seans başlayanda)">
          <PiCrownBold size={13} /> {visit.club.name} −{isRoom ? visit.club.roomPercent : visit.club.hallPercent}%
        </span>
      )}
      {visit.deposit > 0 && (
        <span className={`${badge} text-brand-teal-deep bg-brand-teal-soft`} title="Əvvəlcədən alınan məbləğ">
          <PiHandCoinsBold size={13} /> Beh {money(visit.deposit)} · {PAYMENT[visit.depositMethod]?.label.toLowerCase() ?? '?'}
        </span>
      )}
      {visit.discountValue > 0 && (
        <span className={`${badge} text-brand-orange-deep bg-brand-orange-soft`} title="Xüsusi endirim">
          <PiTagBold size={13} /> Endirim {discountLabel(visit.discountType, visit.discountValue)}
        </span>
      )}
      {visit.user && !visit.persons?.length && (
        <span className={`${badge} text-brand-teal-deep bg-brand-teal-soft`} title="Saytda qeydiyyatı var — seans kabinetində görünür">
          <PiUserCircleCheckBold size={13} /> Qeydiyyatlı
        </span>
      )}
    </>
  )
}

function Stat({ icon: Icon, label, value, hint, accent }) {
  return (
    <div className="bg-card border border-ink/10 rounded-[18px] p-3.5 sm:p-4">
      <div className="flex items-center gap-1.5 text-[0.75rem] sm:text-[0.8rem] font-bold text-inkdim">
        <Icon size={15} className={accent ? 'text-brand-teal-deep' : ''} /> {label}
      </div>
      <div className="font-display font-bold text-[1.3rem] sm:text-[1.7rem] leading-tight mt-1 tabular-nums">{value}</div>
      {hint && <div className="text-[0.75rem] text-inkdim mt-0.5">{hint}</div>}
    </div>
  )
}

// Gün seçimi: ‹ tarix › və "Bu gün"
function DayPicker({ day, today, onChange }) {
  if (!day) return null
  const isToday = day === today
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="ghost" size="sm" aria-label="Əvvəlki gün" onClick={() => onChange(shiftDay(day, -1))}>
        <PiCaretLeftBold size={16} />
      </Button>
      {/* Tarix azərbaycanca yazılır; üstündəki görünməz tarix sahəsi kliklə təqvimi açır */}
      <label className="relative inline-flex items-center gap-2 bg-card border-2 border-ink/10 rounded-xl px-3.5 py-2 font-bold text-[0.9rem] cursor-pointer hover:border-ink/30 focus-within:border-primary">
        <PiCalendarBlankBold size={17} className="text-primary" />
        {dayLabel(day)}
        <input
          type="date"
          value={day}
          max={today}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => e.currentTarget.showPicker?.()}
          aria-label="Gün seç"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>
      <Button variant="ghost" size="sm" aria-label="Növbəti gün" disabled={isToday} onClick={() => onChange(shiftDay(day, 1))}>
        <PiCaretRightBold size={16} />
      </Button>
      {!isToday && (
        <Button variant="dark" size="sm" onClick={() => onChange(today)}>
          Bu gün
        </Button>
      )}
    </div>
  )
}

// Yeni sifariş: Club üzvləri siyahıdan bir-bir əlavə olunur (hər birinin öz statusu və endirimi),
// qeydiyyatsız qonaqlar sayla yazılır. Üzv yoxdursa — yazılan ad sifarişin adıdır (köhnə kimi).
function NewVisit({ onCreated, roomBusy, day = null }) {
  const request = useAdminApi()
  const pricing = usePricing()
  const { room, studentDiscount } = pricing
  const [focused, setFocused] = useState(false)
  const [extrasOpen, setExtrasOpen] = useState(Boolean(day)) // keçmiş gün: saat məcburidir
  const [kind, setKind] = useState('hall')
  const [members, setMembers] = useState([]) // [{ user, student }]
  const [guests, setGuests] = useState(1)
  const [guestStudents, setGuestStudents] = useState(0)
  const [promo, setPromo] = useState(null) // { code, percent }
  const [discount, setDiscount] = useState(EMPTY_DISCOUNT)
  const [deposit, setDeposit] = useState(EMPTY_DEPOSIT)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [time, setTime] = useState('') // boşdursa — indi
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // Yazdıqca qeydiyyatlı istifadəçiləri axtarırıq (bir az gözləyib — hər hərfə sorğu getməsin)
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      return
    }
    let cancelled = false
    setSearching(true)
    const id = setTimeout(() => {
      request(`/admin/users?q=${encodeURIComponent(q)}&status=active&limit=6`)
        .then((d) => !cancelled && setResults(d.users))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setSearching(false))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const isRoom = kind === 'room'
  const people = members.length + guests
  const customDiscount = discountBody(discount)

  const addMember = (user) => {
    if (!members.some((m) => m.user.id === user.id)) setMembers((list) => [...list, { user, student: false }])
    // İlk üzv əlavə olunanda "1 qonaq" avtomatik sıfırlanır — qonaq varsa admin özü artırır
    if (members.length === 0) setGuests(0)
    setQuery('')
    setResults([])
  }
  const removeMember = (id) => {
    const rest = members.filter((m) => m.user.id !== id)
    setMembers(rest)
    if (rest.length === 0 && guests === 0) setGuests(1)
  }
  const setGuestCount = (n) => {
    setGuests(n)
    setGuestStudents((s) => Math.min(s, n))
  }

  const reset = () => {
    setQuery('')
    setMembers([])
    setResults([])
    setTime('')
    setGuests(1)
    setGuestStudents(0)
    setPromo(null)
    setDiscount(EMPTY_DISCOUNT)
    setDeposit(EMPTY_DEPOSIT)
    setKind('hall')
    setExtrasOpen(false)
    document.getElementById('visit-name')?.focus()
  }

  // Sifarişin nəfərləri: əvvəl üzvlər, sonra qonaqlar
  const persons = [
    ...members.map((m) => ({
      userId: m.user.id,
      student: !isRoom && m.student,
      club: m.user.club?.tier ?? null,
      spinId: m.spin && giftFits(m.spin.effect, kind) ? m.spin.id : null,
      gift: m.spin && giftFits(m.spin.effect, kind) ? m.spin.effect : null,
    })),
    ...Array.from({ length: guests }, (_, i) => ({ userId: null, student: !isRoom && i < guestStudents, club: null })),
  ]

  const start = async (e) => {
    e.preventDefault()
    setError(null)
    const body = { kind, persons: persons.map(({ userId, student, spinId }) => ({ userId, student, ...(spinId ? { spinId } : {}) })) }
    if (members.length === 0) body.name = query.trim()
    if (promo) body.promoCode = promo.code
    if (customDiscount) body.discount = customDiscount
    if (depositBody(deposit)) body.deposit = depositBody(deposit)
    if (day && !time) {
      setError({ message: 'Keçmiş günə yazmaq üçün başlama saatını seç.' })
      return
    }
    if (time) body.startedAt = fromBakuInput(`${day ?? bakuDay()}T${time}`)
    setSaving(true)
    try {
      const { visit } = await request('/admin/visits', { method: 'POST', body })
      onCreated(visit)
      reset()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const tooMany = isRoom && people > room.maxPeople
  const canStart = (members.length > 0 || query.trim().length > 0) && people > 0 && !(isRoom && roomBusy) && !tooMany
  const showResults = focused && query.trim().length >= 2
  const visibleResults = results.filter((u) => !members.some((m) => m.user.id === u.id))
  // Əlavə seçimlərdə nə seçilib — bağlı olanda da görünsün
  const extrasSummary = [
    !isRoom && guestStudents > 0 && `${guestStudents} tələbə qonaq`,
    promo && `${promo.code} −${promo.percent}%`,
    customDiscount && `endirim ${discountLabel(customDiscount.type, customDiscount.value)}`,
    depositBody(deposit) && `beh ${money(depositBody(deposit).amount)}`,
    time && `${time}-dan`,
  ].filter(Boolean)
  // Başlanğıc məbləğ (ilk saat) — admin müştəriyə dərhal deyə bilsin. Status endirimi 2 saatdan sonra başlayır.
  const firstHour = visitPrice(pricing, 0, {
    kind,
    persons: people > 0 ? persons : [{ userId: null, student: false, club: null }],
    promoPercent: promo?.percent,
    discountType: customDiscount?.type,
    discountValue: customDiscount?.value,
  })

  return (
    <form onSubmit={start} className={card} noValidate>
      <h2 className="font-display font-bold text-[1.1rem] mb-3">Yeni sifariş</h2>

      {/* Üzvlər — hər biri öz statusu ilə */}
      {members.length > 0 && (
        <div className="flex flex-col gap-2 mb-2.5">
          {members.map((m) => (
            <div key={m.user.id}>
              <div className="flex items-center gap-2.5 bg-brand-teal-soft rounded-xl px-3 py-2">
                <PiUserCircleCheckBold size={20} className="text-brand-teal-deep shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate text-[0.92rem]">
                    {m.user.firstName} {m.user.lastName}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[0.75rem] text-inkdim">
                    <b className="text-ink">{m.user.customerCode}</b>
                    {m.user.club && <ClubTag club={m.user.club} kind={kind} />}
                  </div>
                </div>
                {!isRoom && studentTiers(studentDiscount).length > 0 && (
                  <label className="flex items-center gap-1 text-[0.75rem] font-bold text-inkdim cursor-pointer select-none" title="Tələbə endirimi">
                    <input
                      type="checkbox"
                      checked={m.student}
                      onChange={(e) => setMembers((list) => list.map((x) => (x.user.id === m.user.id ? { ...x, student: e.target.checked } : x)))}
                      className="w-4 h-4 accent-[var(--color-primary)]"
                    />
                    <PiStudentBold size={15} />
                  </label>
                )}
                <button type="button" onClick={() => removeMember(m.user.id)} aria-label="Sifarişdən çıxar" className="p-1.5 rounded-full hover:bg-ink/10">
                  <PiXBold size={14} />
                </button>
              </div>
              <UserGifts
                userId={m.user.id}
                kind={kind}
                selectedId={m.spin?.id ?? null}
                onUse={(spin) => setMembers((list) => list.map((x) => (x.user.id === m.user.id ? { ...x, spin } : x)))}
              />
            </div>
          ))}
        </div>
      )}

      <Label htmlFor="visit-name" hint={members.length ? 'daha bir üzv əlavə et' : 'qeydiyyatlıdırsa, siyahıdan seç'}>
        {members.length ? 'Üzv əlavə et' : 'Müştəri'}
      </Label>
      <div className="relative">
        <PiMagnifyingGlassBold size={17} className="absolute left-3.5 top-[0.85rem] text-inkdim pointer-events-none" />
        <TextInput
          id="visit-name"
          value={query}
          maxLength={80}
          autoComplete="off"
          placeholder={members.length ? 'Kod, ad və ya telefon' : 'Ad, telefon və ya müştəri kodu (DD1001)'}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          className="pl-10"
        />
        {/* Axtarış nəticələri — sahənin altında üzən siyahı (səhifəni itələmir) */}
        {showResults && (
          <div className="absolute left-0 right-0 top-full mt-1.5 z-20 rounded-xl border border-ink/10 bg-card shadow-xl overflow-hidden">
            {visibleResults.map((u) => (
              <button
                key={u.id}
                type="button"
                // blur-dan əvvəl seçilsin (yoxsa siyahı bağlanıb klik itir)
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addMember(u)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-ink/5 border-b border-ink/5"
              >
                <PiUserCircleCheckBold size={20} className="text-brand-teal-deep shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-bold truncate">
                    {u.firstName} {u.lastName}
                  </span>
                  <span className="block text-[0.78rem] text-inkdim truncate">
                    <b className="text-ink">{u.customerCode}</b>{u.phone && ` · ${u.phone}`} · {u.email}
                  </span>
                  {u.club && (
                    <span className="block mt-0.5">
                      <ClubTag club={u.club} />
                    </span>
                  )}
                </span>
                <PiPlusBold size={16} className="text-primary shrink-0" />
              </button>
            ))}
            <div className="px-3.5 py-2.5 text-[0.8rem] text-inkdim bg-ink/[0.03]">
              {searching
                ? 'Axtarılır…'
                : members.length
                  ? visibleResults.length
                    ? 'Üzvü seç — sifarişə əlavə olunacaq.'
                    : 'Belə üzv tapılmadı. Qeydiyyatsız nəfəri aşağıda "Qonaq" sayına əlavə et.'
                  : visibleResults.length
                    ? `Siyahıda yoxdursa, "${query.trim()}" qeydiyyatsız müştəri kimi başladılacaq.`
                    : `Qeydiyyatlı istifadəçi tapılmadı — "${query.trim()}" qeydiyyatsız müştəri kimi başladılacaq.`}
            </div>
          </div>
        )}
      </div>

      <div className="mt-3.5 flex items-end gap-3">
        <div className="flex-1 min-w-0">
          <KindToggle short value={kind} onChange={setKind} />
        </div>
        <PeopleStepper
          id="visit-guests"
          label={members.length ? 'Qonaq' : 'Nəfər'}
          value={guests}
          compact
          onChange={setGuestCount}
          min={members.length ? 0 : 1}
          max={isRoom ? Math.max(0, room.maxPeople - members.length) : 50}
        />
      </div>
      {members.length > 0 && (
        <p className="text-[0.78rem] text-inkdim mt-1.5">
          Cəmi <b className="text-ink">{people} nəfər</b>: {members.length} üzv{guests > 0 && ` + ${guests} qonaq`}. Hər kəs öz payını ödəyir, hər üzvə ziyarət yazılır.
        </p>
      )}
      {isRoom && roomBusy && (
        <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-2">
          Cinema otağı məşğuldur — {roomBusy.name} adına seans davam edir.
        </p>
      )}
      {tooMany && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-2">Cinema otağına ən çox {room.maxPeople} nəfər sığır.</p>}
      {isRoom && !roomBusy && !tooMany && (
        <p className="text-[0.75rem] text-inkdim mt-1.5">
          Otaq qiyməti bütün qrup üçündür (ən çox {room.maxPeople} nəfər) — ən yüksək statusun endirimi ilə, nəfərlərə bərabər bölünür.
        </p>
      )}

      {/* Az istifadə olunan seçimlər — bağlıdır ki, "Başlat" həmişə görünsün */}
      <button
        type="button"
        onClick={() => setExtrasOpen((v) => !v)}
        aria-expanded={extrasOpen}
        className="mt-3 w-full flex items-center gap-2 text-left text-[0.85rem] font-bold text-inkdim hover:text-ink"
      >
        <PiCaretDownBold size={14} className={`transition-transform ${extrasOpen ? 'rotate-180' : ''}`} />
        {isRoom ? 'Beh, promokod, endirim, başlama saatı' : 'Beh, tələbə, promokod, endirim, başlama saatı'}
        {!extrasOpen && extrasSummary.length > 0 && (
          <span className="ml-auto text-primary truncate">{extrasSummary.join(' · ')}</span>
        )}
      </button>
      {extrasOpen && (
        <div className="mt-3 flex flex-col gap-3.5 pl-1">
          {!isRoom && guests > 0 && studentTiers(studentDiscount).length > 0 && (
            <StudentField
              id="visit-students"
              people={guests}
              value={guestStudents}
              onChange={setGuestStudents}
              discount={studentDiscount}
              label={members.length ? 'Qonaqlardan neçəsi tələbədir' : undefined}
            />
          )}
          <div>
            <PromoField id="visit-promo" value={promo} onChange={setPromo} />
          </div>
          <DiscountField id="visit-discount" value={discount} onChange={setDiscount} error={error?.fields?.['discount.value']} />
          <DepositField id="visit-deposit" value={deposit} onChange={setDeposit} error={error?.fields?.['deposit.amount']} />
          <div>
            <Label htmlFor="visit-time" hint={day ? 'məcburi' : 'boş qalsa — indi'}>
              Başlama saatı
            </Label>
            <TextInput id="visit-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2">
        <ErrorBox error={error} />
        <Button type="submit" variant="primary" loading={saving} disabled={!canStart} className="w-full py-3 text-[1rem]">
          <PiPlayFill size={15} /> Başlat
          <span className="font-semibold opacity-80">· ilk saat {money(firstHour.amount)}</span>
        </Button>
      </div>
    </form>
  )
}

// Seçilmiş üzvün hədiyyə çarxından qazanıb hələ istifadə etmədiyi hədiyyələr.
// Endirim hədiyyəsi — "İstifadə et": bu sifarişdə tətbiq olunur, sifariş bitəndə şərtləri ödənibsə "istifadə olunub" olur
// (ödənməyibsə müştəridə qalır). Oyuncaq aparatı və sadə hədiyyə — "Verildi" basılır, siyahıdan çıxır.
function UserGifts({ userId, kind, selectedId, onUse }) {
  const request = useAdminApi()
  const [spins, setSpins] = useState([])
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    let cancelled = false
    request(`/admin/wheel/spins?status=unused&userId=${encodeURIComponent(userId)}`)
      .then((d) => !cancelled && setSpins(d.spins.filter((s) => !s.reserved)))
      .catch(() => !cancelled && setSpins([]))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const give = async (spin) => {
    setBusyId(spin.id)
    try {
      await request(`/admin/wheel/spins/${spin.id}`, { method: 'PATCH', body: { used: true } })
      setSpins((list) => list.filter((s) => s.id !== spin.id))
    } catch {
      // uğursuz olsa siyahıda qalır — admin yenidən basa bilər
    } finally {
      setBusyId(null)
    }
  }

  if (!spins.length) return null
  return (
    <div className="mt-2 rounded-xl border-2 border-dashed border-primary/40 bg-brand-orange-soft px-3.5 py-2.5">
      <p className="text-[0.8rem] font-bold text-brand-orange-deep mb-1.5">🎁 Hədiyyə çarxından qazandığı hədiyyə var:</p>
      <ul className="flex flex-col gap-1.5">
        {spins.map((s) => {
          const selected = selectedId === s.id
          const fits = giftFits(s.effect, kind)
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[120px]">
                <span className="block font-bold text-[0.9rem]">
                  {prizeIcon(s.effect?.kind)} {s.prize.az}
                </span>
                <span className="block text-[0.72rem] text-inkdim">
                  {s.effect && effectText(s.effect)}
                  {s.expiresAt && ` · ${formatAzDate(s.expiresAt, { day: 'numeric', month: 'long' })} tarixinədək`}
                </span>
              </span>
              {handedOver(s.effect) ? (
                <Button variant="dark" size="sm" loading={busyId === s.id} onClick={() => give(s)}>
                  Verildi
                </Button>
              ) : fits ? (
                <Button variant={selected ? 'primary' : 'dark'} size="sm" onClick={() => onUse?.(selected ? null : s)}>
                  {selected ? <><PiCheckBold size={13} /> Tətbiq olunur</> : 'İstifadə et'}
                </Button>
              ) : (
                <span className="text-[0.75rem] font-bold text-inkdim">{s.effect?.only === 'room' ? 'yalnız cinema otağında' : 'yalnız zalda'}</span>
              )}
            </li>
          )
        })}
      </ul>
      {selectedId && (
        <p className="text-[0.72rem] text-inkdim mt-1.5">
          Sifariş bitəndə şərtlər yoxlanır: ödənibsə endirim tətbiq olunur və hədiyyə istifadə olunmuş sayılır, ödənməyibsə müştəridə qalır.
        </p>
      )}
    </div>
  )
}

// Ümumi zal / Cinema otağı seçimi
// short — dar yerdə qısa yazı ("Zal" / "Kino")
function KindToggle({ value, onChange, short }) {
  return (
    <div className="grid grid-cols-2 bg-ink/5 rounded-xl p-1 gap-1" role="group" aria-label="Harada">
      {Object.entries(KINDS).map(([kind, { label, short: shortLabel, icon: Icon }]) => (
        <button
          key={kind}
          type="button"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg font-bold text-[0.85rem] transition-colors ${
            value === kind ? 'bg-card shadow text-ink' : 'text-inkdim hover:text-ink'
          }`}
        >
          <Icon size={16} /> {short ? shortLabel : label}
        </button>
      ))}
    </div>
  )
}

// Promokod: yazılır və "Tətbiq et" ilə yoxlanır; tətbiq olunanda kod və faiz görünür.
// Tələbə endirimi ilə cəmlənmir — hansı çoxdursa, o tətbiq olunur.
function PromoField({ id, value, onChange }) {
  const request = useAdminApi()
  const [code, setCode] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState(null)

  if (value) {
    return (
      <>
        <span className="block text-[0.85rem] font-bold mb-1.5">Promokod</span>
        <div className="flex items-center gap-2.5 bg-brand-pink-soft rounded-xl px-3.5 py-2.5">
          <PiTicketBold size={20} className="text-brand-pink-deep shrink-0" />
          <span className="flex-1 font-bold">
            {value.code} <span className="text-brand-pink-deep">−{value.percent}%</span>
          </span>
          <button type="button" onClick={() => onChange(null)} aria-label="Promokodu sil" className="p-1.5 rounded-full hover:bg-ink/10">
            <PiXBold size={15} />
          </button>
        </div>
      </>
    )
  }

  const apply = async () => {
    const trimmed = code.trim().toUpperCase()
    if (!trimmed) return
    setChecking(true)
    setError(null)
    try {
      const promo = await request('/promo/validate', { method: 'POST', body: { code: trimmed } })
      onChange({ code: promo.code, percent: promo.percent })
      setCode('')
    } catch (err) {
      setError(err.code === 'PROMO_NOT_FOUND' ? 'Bu promokod tapılmadı və ya vaxtı keçib.' : err.message)
    } finally {
      setChecking(false)
    }
  }

  return (
    <>
      <Label htmlFor={id} hint="könüllü">
        Promokod
      </Label>
      <div className="flex gap-2">
        <TextInput
          id={id}
          value={code}
          maxLength={32}
          autoComplete="off"
          placeholder="məs. DIRDIR10"
          onChange={(e) => {
            setCode(e.target.value.toUpperCase())
            setError(null)
          }}
          onKeyDown={(e) => {
            // Formanı göndərmək əvəzinə kodu yoxla
            if (e.key === 'Enter') {
              e.preventDefault()
              apply()
            }
          }}
          error={error}
          className="uppercase"
        />
        <Button variant="outline" size="md" loading={checking} disabled={!code.trim()} onClick={apply} className="shrink-0 self-start">
          Tətbiq et
        </Button>
      </div>
    </>
  )
}

// Tələbə endirimi: tək nəfərdə "Tələbədir" qutusu, qrupda "neçəsi tələbədir" sayğacı
function StudentField({ id, people, value, onChange, discount, label }) {
  // "2 saat −10%, 3+ saat −20%" — son pillə "və çox" deməkdir
  const tiers = studentTiers(discount)
  const rule = tiers.map((tier, i) => `${tier.minHours}${i === tiers.length - 1 ? '+' : ''} saat −${tier.percent}%`).join(', ')
  if (people === 1) {
    return (
      <label htmlFor={id} className="flex items-center gap-2.5 cursor-pointer select-none rounded-xl border-2 border-ink/10 px-3.5 py-2.5">
        <input
          id={id}
          type="checkbox"
          checked={value > 0}
          onChange={(e) => onChange(e.target.checked ? 1 : 0)}
          className="w-5 h-5 accent-[var(--color-primary)]"
        />
        <PiStudentBold size={18} className="text-primary" />
        <span className="flex-1 font-bold text-[0.9rem]">Tələbədir</span>
        <span className="text-[0.75rem] text-inkdim">{rule}</span>
      </label>
    )
  }
  return (
    <>
      <Label htmlFor={id} hint={rule}>
        {label ?? 'Neçəsi tələbədir'}
      </Label>
      <PeopleStepper id={id} value={value} onChange={onChange} min={0} max={people} />
    </>
  )
}

// Beh: əvvəlcədən alınan məbləğ + nağd/kart. Seans bitəndə yalnız qalıq ödənilir.
function DepositField({ id, value, onChange, error }) {
  return (
    <div>
      <Label htmlFor={id} hint="könüllü · bitəndə qalıq ödənilir">
        Beh
      </Label>
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <TextInput
            id={id}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            placeholder="məs. 10"
            value={value.amount}
            onChange={(e) => onChange({ ...value, amount: e.target.value })}
            error={error}
            className="pr-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <span className="absolute right-3.5 top-[0.7rem] text-[0.85rem] font-bold text-inkdim pointer-events-none">₼</span>
        </div>
        <div className="inline-flex shrink-0 self-start bg-ink/5 rounded-xl p-1 gap-1" role="group" aria-label="Behin ödəniş üsulu">
          {Object.entries(PAYMENT).map(([method, { label, icon: Icon }]) => (
            <button
              key={method}
              type="button"
              aria-pressed={value.method === method}
              onClick={() => onChange({ ...value, method })}
              className={`inline-flex items-center gap-1 px-2.5 h-[34px] rounded-lg font-bold text-[0.82rem] transition-colors ${
                value.method === method ? 'bg-card shadow text-ink' : 'text-inkdim hover:text-ink'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// Xüsusi endirim: rəqəm + faiz/manat seçimi. Boş qalsa — endirim yoxdur.
// Tələbə endirimi və promokodla cəmlənmir — hansı çoxdursa, o tətbiq olunur.
function DiscountField({ id, value, onChange, error }) {
  const isPercent = value.type === 'percent'
  return (
    <div>
      <Label htmlFor={id} hint="könüllü · ən böyük endirim tətbiq olunur">
        Xüsusi endirim
      </Label>
      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
          <TextInput
            id={id}
            type="number"
            inputMode="decimal"
            min="0"
            max={isPercent ? 100 : undefined}
            step={isPercent ? 1 : 0.5}
            placeholder={isPercent ? 'məs. 15' : 'məs. 2'}
            value={value.value}
            onChange={(e) => onChange({ ...value, value: e.target.value })}
            error={error}
            className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        </div>
        <div className="inline-flex shrink-0 self-start bg-ink/5 rounded-xl p-1 gap-1" role="group" aria-label="Endirimin növü">
          {[
            ['percent', '%', 'Faizlə'],
            ['amount', '₼', 'Manatla'],
          ].map(([type, label, title]) => (
            <button
              key={type}
              type="button"
              title={title}
              aria-label={title}
              aria-pressed={value.type === type}
              onClick={() => onChange({ ...value, type })}
              className={`w-10 h-[34px] rounded-lg font-bold transition-colors ${
                value.type === type ? 'bg-card shadow text-ink' : 'text-inkdim hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// Nəfər sayı: − 5 + (min–max)
// compact — formada "Harada" ilə yanaşı: başlığı üstündə, kiçik düymələr
function PeopleStepper({ id, value, onChange, min = 1, max = 50, compact, label = 'Nəfər' }) {
  const set = (n) => onChange(Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min)))
  const size = compact ? 'w-9 h-[42px]' : 'w-11 h-11'
  const btn = `${size} shrink-0 rounded-xl border-2 border-ink/10 flex items-center justify-center hover:border-ink disabled:opacity-40`
  const stepper = (
    <div className={`flex items-center ${compact ? 'gap-1' : 'gap-2'}`}>
      <button type="button" className={btn} onClick={() => set(value - 1)} disabled={value <= min} aria-label="Bir nəfər az">
        <PiMinusBold size={16} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        className={`${compact ? 'w-11 h-[42px]' : 'w-16 h-11'} text-center font-display font-bold text-[1.15rem] bg-bg border-2 border-ink/10 rounded-xl outline-none focus:border-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
      />
      <button type="button" className={btn} onClick={() => set(value + 1)} disabled={value >= max} aria-label="Bir nəfər çox">
        <PiPlusBold size={16} />
      </button>
    </div>
  )
  if (!compact) return stepper
  return (
    <div className="shrink-0">
      <label htmlFor={id} className="block text-[0.75rem] font-bold text-inkdim mb-1 text-center">
        {label}
      </label>
      {stepper}
    </div>
  )
}

// Səhv düzəltmək: ad (qeydiyyatsızda), başlama/bitmə vaxtı, qeyd. Bitmiş seansın məbləği server tərəfindən yenidən hesablanır.
function EditVisit({ visit, onCancel, onSaved }) {
  const request = useAdminApi()
  const { room, studentDiscount } = usePricing()
  const [form, setForm] = useState({
    name: visit.name,
    startedAt: toBakuInput(visit.startedAt),
    endedAt: visit.endedAt ? toBakuInput(visit.endedAt) : '',
    note: visit.note ?? '',
    paymentMethod: visit.paymentMethod ?? '',
    cashAmount: visit.cashAmount != null ? String(visit.cashAmount) : '',
    // Qrup sifarişində ümumi "nağd + kart": nağd hissə (mətn); null — nəfərlər üzrə ödəniş
    orderCash: orderSplitPaid(visit) ? String(visit.cashAmount) : null,
    people: visit.people,
    kind: visit.kind,
    students: visit.students,
    promo: visit.promoCode ? { code: visit.promoCode, percent: visit.promoPercent } : null,
    discount: visit.discountValue ? { type: visit.discountType, value: String(visit.discountValue) } : EMPTY_DISCOUNT,
    deposit: visit.deposit ? { amount: String(visit.deposit), method: visit.depositMethod ?? 'cash' } : EMPTY_DEPOSIT,
    // Nəfərli sifariş: [{ id, userId, user, student, paymentMethod }]
    persons: (visit.persons ?? []).map((p) => ({
      id: p.id,
      userId: p.userId,
      user: p.user,
      student: p.student,
      paymentMethod: p.paymentMethod,
      cashAmount: p.cashAmount != null ? String(p.cashAmount) : '',
      amount: p.amount,
      gift: p.gift,
    })),
  })
  const grouped = form.persons.length > 0
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) })

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const body = { startedAt: fromBakuInput(form.startedAt), note: form.note.trim() || null, people: form.people, ...(visit.endedAt ? { kind: form.kind } : {}), students: form.kind === 'room' ? 0 : form.students, promoCode: form.promo?.code ?? null, discount: discountBody(form.discount), deposit: depositBody(form.deposit) }
    if (!visit.user || grouped) body.name = form.name
    if (visit.endedAt && form.endedAt) body.endedAt = fromBakuInput(form.endedAt)
    if (grouped) {
      // Nəfərlər siyahısı; köhnə forma sahələri (people, students, paymentMethod) göndərilmir
      delete body.people
      delete body.students
      body.persons = form.persons.map((p) => ({ ...(p.id ? { id: p.id } : {}), userId: p.userId ?? null, student: form.kind !== 'room' && p.student }))
      if (visit.endedAt && form.orderCash !== null) {
        body.paymentMethod = 'split'
        if (form.orderCash !== '') body.cashAmount = round2(Number(form.orderCash))
      } else if (visit.endedAt) {
        body.payments = Object.fromEntries(form.persons.filter((p) => p.id && p.paymentMethod).map((p) => [p.id, p.paymentMethod]))
        body.cashAmounts = Object.fromEntries(
          form.persons.filter((p) => p.id && p.paymentMethod === 'split' && p.cashAmount !== '').map((p) => [p.id, round2(Number(p.cashAmount))]),
        )
      }
    } else if (visit.endedAt && form.paymentMethod) {
      body.paymentMethod = form.paymentMethod
      if (form.paymentMethod === 'split' && form.cashAmount !== '') body.cashAmount = round2(Number(form.cashAmount))
    }
    try {
      const { visit: updated } = await request(`/admin/visits/${visit.id}`, { method: 'PATCH', body })
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const fieldErrors = error?.fields ?? {}

  return (
    <div className="rounded-2xl border-2 border-primary/40 p-4">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2" noValidate>
        {(!visit.user || grouped) && (
          <div className="sm:col-span-2">
            <Label htmlFor={`name-${visit.id}`} hint={grouped ? 'sifarişin adı' : undefined}>
              Ad
            </Label>
            <TextInput id={`name-${visit.id}`} maxLength={80} {...field('name')} error={fieldErrors.name} />
          </div>
        )}
        <div>
          <span className="block text-[0.85rem] font-bold mb-1.5">Harada</span>
          {visit.endedAt ? (
            <KindToggle
              value={form.kind}
              onChange={(kind) =>
                setForm({ ...form, kind, people: kind === 'room' ? Math.min(form.people, room.maxPeople) : form.people })
              }
            />
          ) : (
            // Davam edən seansın yeri dəyişmir (zal ↔ cinema otağı) — yalnız göstərilir
            <div className="flex items-center gap-2 h-[42px] px-3.5 rounded-xl bg-ink/5 font-bold text-[0.9rem] text-inkdim">
              {(() => {
                const { label, icon: Icon } = KINDS[visit.kind]
                return (
                  <>
                    <Icon size={16} /> {label}
                  </>
                )
              })()}
            </div>
          )}
        </div>
        {grouped ? (
          <div className="sm:col-span-2">
            <PersonsEditor
              persons={form.persons}
              kind={form.kind}
              ended={Boolean(visit.endedAt) && form.orderCash === null}
              onChange={(persons) => setForm({ ...form, persons })}
            />
            {visit.endedAt && (
              <div className="mt-2.5 rounded-xl border border-ink/10 px-3 py-2">
                {form.orderCash !== null ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[0.8rem] font-bold">Ümumi ödəniş:</span>
                    <CashSplit
                      id={`edit-order-split-${visit.id}`}
                      due={round2(Number(visit.amount ?? 0) - Number(visit.deposit ?? 0))}
                      value={form.orderCash}
                      onChange={(v) => setForm({ ...form, orderCash: v })}
                    />
                    <button type="button" onClick={() => setForm({ ...form, orderCash: null })} className="ml-auto text-[0.78rem] font-bold text-primary hover:underline">
                      Nəfərlər üzrə yaz
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setForm({ ...form, orderCash: '' })} className="text-[0.8rem] font-bold text-primary hover:underline">
                    Bütün sifariş üçün nağd + kart
                  </button>
                )}
                {fieldErrors.cashAmount && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.cashAmount}</p>}
              </div>
            )}
            {(fieldErrors.persons || fieldErrors.people) && (
              <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.persons || fieldErrors.people}</p>
            )}
          </div>
        ) : (
        <div>
          <Label htmlFor={`people-${visit.id}`}>Nəfər sayı</Label>
          <PeopleStepper
            id={`people-${visit.id}`}
            value={form.people}
            onChange={(people) => setForm({ ...form, people, students: Math.min(form.students, people) })}
            max={form.kind === 'room' ? room.maxPeople : 50}
          />
          {fieldErrors.people && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.people}</p>}
        </div>
        )}
        <div className="sm:col-span-2">
          <PromoField id={`promo-${visit.id}`} value={form.promo} onChange={(promo) => setForm({ ...form, promo })} />
          {fieldErrors.promoCode && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.promoCode}</p>}
        </div>
        <div className="sm:col-span-2">
          <DiscountField
            id={`discount-${visit.id}`}
            value={form.discount}
            onChange={(discount) => setForm({ ...form, discount })}
            error={fieldErrors['discount.value']}
          />
        </div>
        <div className="sm:col-span-2">
          <DepositField
            id={`deposit-${visit.id}`}
            value={form.deposit}
            onChange={(deposit) => setForm({ ...form, deposit })}
            error={fieldErrors['deposit.amount']}
          />
        </div>
        {!grouped && form.kind !== 'room' && studentTiers(studentDiscount).length > 0 && (
          <div className="sm:col-span-2">
            <StudentField
              id={`students-${visit.id}`}
              people={form.people}
              value={form.students}
              onChange={(students) => setForm({ ...form, students })}
              discount={studentDiscount}
            />
            {fieldErrors.students && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.students}</p>}
          </div>
        )}
        <div>
          <Label htmlFor={`start-${visit.id}`}>Başlama</Label>
          <TextInput id={`start-${visit.id}`} type="datetime-local" {...field('startedAt')} error={fieldErrors.startedAt} />
        </div>
        {visit.endedAt && (
          <div>
            <Label htmlFor={`end-${visit.id}`}>Bitmə</Label>
            <TextInput id={`end-${visit.id}`} type="datetime-local" {...field('endedAt')} error={fieldErrors.endedAt} />
          </div>
        )}
        {visit.endedAt && !grouped && (
          <div className="sm:col-span-2">
            <span className="block text-[0.85rem] font-bold mb-1.5">Ödəniş</span>
            <div className="inline-flex flex-wrap bg-ink/5 rounded-full p-1 gap-1">
              {Object.entries(PAY_OPTIONS).map(([method, { label, icon: Icon }]) => (
                <button
                  key={method}
                  type="button"
                  aria-pressed={form.paymentMethod === method}
                  onClick={() => setForm({ ...form, paymentMethod: method })}
                  className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-bold text-[0.85rem] transition-colors ${
                    form.paymentMethod === method ? 'bg-ink text-bg' : 'text-inkdim hover:text-ink'
                  }`}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
            {form.paymentMethod === 'split' && (
              <div className="mt-2">
                <CashSplit
                  id={`edit-split-${visit.id}`}
                  due={round2(Number(visit.amount ?? 0) - Number(visit.deposit ?? 0))}
                  value={form.cashAmount}
                  onChange={(v) => setForm({ ...form, cashAmount: v })}
                />
                <p className="text-[0.75rem] text-inkdim mt-1">Kart hissə saxlananda yenidən hesablanmış məbləğdən çıxılır.</p>
              </div>
            )}
            {fieldErrors.cashAmount && <p className="text-[0.8rem] font-semibold text-brand-pink-deep mt-1">{fieldErrors.cashAmount}</p>}
          </div>
        )}
        <div className="sm:col-span-2">
          <Label htmlFor={`note-${visit.id}`} hint="könüllü">
            Qeyd
          </Label>
          <TextInput id={`note-${visit.id}`} maxLength={300} placeholder="məs. 2 çay, masa 4" {...field('note')} />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-2">
          <ErrorBox error={error && !Object.keys(fieldErrors).length ? error : null} />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" loading={saving}>
              Yadda saxla
            </Button>
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Ləğv et
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

// Nəfərin adı: üzv — ad (və kod), qonaq — "Qonaq 1", "Qonaq 2"…
function personLabel(persons, i) {
  const p = persons[i]
  if (p.user) return `${p.user.firstName} ${p.user.lastName}`
  return `Qonaq ${persons.slice(0, i + 1).filter((x) => !x.user && !x.userId).length}`
}

// Nəfərlərin siyahısı göstərilsinmi? Sifarişdə üzv varsa və ya nəfərlər fərqli üsulla ödəyibsə — bəli.
// Yalnız qonaqlardan ibarət, eyni üsulla ödənən sifarişdə siyahı lazım deyil ("3 nəfər: 3 qonaq" kifayətdir).
function hasPersonsList(visit) {
  const persons = visit.persons ?? []
  if (persons.some((p) => p.user || p.leftAt)) return true
  if (!visit.endedAt && visit.kind !== 'room' && persons.length > 1) return true
  return new Set(persons.map((p) => p.paymentMethod).filter(Boolean)).size > 1
}

// "7 nəfər: 4 üzv + 3 qonaq"
function personsSummary(persons) {
  const members = persons.filter((p) => p.user || p.userId).length
  const guests = persons.length - members
  const parts = [members && `${members} üzv`, guests && `${guests} qonaq`].filter(Boolean)
  return `${persons.length} nəfər: ${parts.join(' + ')}`
}

// Sifarişin nəfərləri — cədvəldə sifarişin altında hər nəfər öz sətrində: ad, kod, status solda,
// payı isə Nağd və ya Kart sütununda (davam edəndə — canlı pay). Sifarişlə eyni fon rəngində.
// Beh birinci nəfərin payından çıxılır: o, Beh sütunundadır, nəfərin Nağd/Kart-ında isə yalnız qalığı.
function PersonRows({ visit, shares, tone, canLeave, busy, onLeave, onReturn }) {
  const persons = visit.persons ?? []
  return persons.map((p, i) => {
    const last = i === persons.length - 1
    const td = `px-3 py-1 align-top ${last ? 'pb-2.5 border-b border-ink/10' : ''}`
    const share = shares && !p.leftAt ? shares[i]?.share : p.amount
    const label = personLabel(persons, i)
    const percent = p.club ? (visit.kind === 'room' ? p.club.roomPercent : p.club.hallPercent) : 0
    const paid = share == null ? null : round2(share - (i === 0 ? Number(visit.deposit ?? 0) : 0)) // ödədiyi (beh çıxılıb)
    const amountIn = (method) =>
      p.paymentMethod === 'split' && share != null ? (
        money(method === 'cash' ? Number(p.cashAmount ?? 0) : round2(paid - Number(p.cashAmount ?? 0)))
      ) : share != null && (p.paymentMethod === method || (method === 'cash' && !p.paymentMethod)) ? (
        <>
          {money(paid)}
          {!p.paymentMethod && <span title="Ödəniş üsulu qeyd olunmayıb"> ?</span>}
        </>
      ) : null
    return (
      <tr key={p.id} className={`${tone} text-[0.82rem]`}>
        <td colSpan={5} className={`${td} pl-6`}>
          <div className="flex flex-wrap items-center gap-x-1.5">
            {p.user ? (
              <PiUserCircleCheckBold size={15} className="text-brand-teal-deep shrink-0" />
            ) : (
              <PiUsersBold size={15} className="text-inkdim shrink-0" />
            )}
            <span className={`whitespace-nowrap ${p.user ? 'font-semibold' : 'text-inkdim'} ${p.leftAt ? 'line-through opacity-70' : ''}`}>{label}</span>
            {p.leftAt && <span className="text-[0.72rem] font-bold text-brand-orange-deep whitespace-nowrap">getdi {bakuTime(p.leftAt)} · {p.paymentMethod || visit.endedAt ? 'ödədi' : 'sonda ödəyəcək'}</span>}
            {p.user?.customerCode && <span className="text-inkdim text-[0.75rem] whitespace-nowrap">{p.user.customerCode}</span>}
            {p.student && <PiStudentBold size={14} className="shrink-0 text-brand-cyan-deep" title="Tələbə" />}
            {p.club && percent > 0 && (
              <span className="text-[0.72rem] font-bold text-brand-orange-deep whitespace-nowrap">
                {p.club.name} −{percent}%
              </span>
            )}
            {p.gift && (
              <span className="text-[0.72rem] font-bold text-brand-purple-deep whitespace-nowrap" title="Hədiyyə çarxından">
                {prizeIcon(p.gift.kind)} {p.gift.label?.az ?? 'hədiyyə'}
              </span>
            )}
            {p.gift && !visit.endedAt && shares?.[i] && shares[i].giftUsed === false && (
              <span className="text-[0.72rem] font-bold text-brand-pink-deep whitespace-nowrap" title={effectText(p.gift)}>
                şərt hələ ödənmir
              </span>
            )}
          </div>
        </td>
        {(shares || orderSplitPaid(visit)) && !(p.leftAt && p.paymentMethod) ? (
          <td colSpan={3} className={`${td} text-right ${shares ? 'font-semibold' : 'text-inkdim'}`}>
            {/* Davam edəndə beh birinci nəfərin payından çıxılır (bitirəndə də belə ödəyir) */}
            {share != null && shares && i === 0 && Number(visit.deposit ?? 0) > 0 ? (
              <>
                {money(round2(share - Number(visit.deposit)))}
                <div className="text-[0.68rem] font-normal text-inkdim">
                  pay {money(share)} · beh {money(Number(visit.deposit))}
                </div>
              </>
            ) : (
              share != null && money(share)
            )}
          </td>
        ) : (
          <>
            <td className={`${td} text-right`}>{amountIn('cash')}</td>
            <td className={`${td} text-right`}>{amountIn('card')}</td>
            <td className={`${td} text-right text-inkdim`}>{i === 0 && Number(visit.deposit ?? 0) > 0 && money(Number(visit.deposit))}</td>
          </>
        )}
        <td className={`${td} text-right whitespace-nowrap`}>
          {!visit.endedAt && p.leftAt && (
            <button type="button" disabled={busy} onClick={() => onReturn(p, label)} title="Səhvən basılıbsa — geri qaytar" className="text-[0.75rem] font-bold text-inkdim hover:text-ink underline disabled:opacity-40">
              Geri qaytar
            </button>
          )}
          {canLeave && !p.leftAt && (
            <button type="button" disabled={busy} onClick={() => onLeave(p.id)} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border-2 border-ink/15 text-[0.75rem] font-bold hover:border-ink disabled:opacity-40">
              <PiSignOutBold size={12} /> Getdi
            </button>
          )}
        </td>
      </tr>
    )
  })
}

// Sifarişi bitirmək: hər nəfərin payı və onun ödəniş üsulu (nağd/kart). "Hamısı nağd/kart" — birdən seçmək.
function EndPersons({ visit, shares, amount, busy, onEnd, onCancel }) {
  // Tez gedənlər artıq ödəyib — yalnız qalanlar (indeks sifarişdəki sıradır)
  const persons = visit.persons.map((p, i) => ({ ...p, i })).filter((p) => !p.leftAt || !p.paymentMethod)
  const paidBefore = round2(visit.persons.reduce((s, p) => (p.leftAt && p.paymentMethod ? s + Number(p.amount ?? 0) : s), 0))
  const [methods, setMethods] = useState({})
  const [cash, setCash] = useState({}) // "nağd + kart" seçilənlərin nağd hissəsi
  // "Hamısı nağd + kart": bütün sifariş üçün bir nağd məbləğ (null — bağlı); server onu nəfərlərə sırayla paylayır
  const [orderCash, setOrderCash] = useState(null)
  const deposit = Number(visit.deposit ?? 0)
  const all = (method) => {
    setOrderCash(null)
    setMethods(Object.fromEntries(persons.map((p) => [p.id, method])))
  }
  const dueOf = (i) => (i === 0 ? round2((shares[i]?.share ?? 0) - deposit) : (shares[i]?.share ?? 0))
  const totalDue = round2(persons.reduce((sum, p) => sum + dueOf(p.i), 0))
  const ready =
    orderCash !== null
      ? cashValid(orderCash, totalDue)
      : persons.every((p) => methods[p.id] && (methods[p.id] !== 'split' || cashValid(cash[p.id], dueOf(p.i))))
  const finish = () =>
    onEnd(
      orderCash !== null
        ? { paymentMethod: 'split', cashAmount: round2(Number(orderCash)) }
        : {
            payments: methods,
            cashAmounts: Object.fromEntries(persons.filter((p) => methods[p.id] === 'split').map((p) => [p.id, round2(Number(cash[p.id]))])),
          },
    )

  return (
    <div className="flex flex-col gap-2 w-full max-w-[560px] ml-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-[0.9rem]">
          {visit.name} · cəmi <span className="text-primary">{money(amount)}</span>
          {paidBefore > 0 && <span className="text-inkdim font-semibold"> · gedənlər ödəyib {money(paidBefore)}</span>}
          {deposit > 0 && <span className="text-inkdim font-semibold"> · beh {money(deposit)} birinci nəfərin payından çıxılır</span>}
        </span>
        <span className="inline-flex flex-wrap gap-1">
          {Object.entries(PAYMENT).map(([method, { label }]) => (
            <Button key={method} variant="outline" size="sm" onClick={() => all(method)}>
              Hamısı {label.toLowerCase()}
            </Button>
          ))}
          <Button variant={orderCash === null ? 'outline' : 'primary'} size="sm" onClick={() => setOrderCash((v) => (v === null ? '' : null))}>
            Hamısı nağd + kart
          </Button>
        </span>
      </div>
      {orderCash !== null && (
        <div className="flex flex-wrap items-center justify-end gap-2 bg-card rounded-xl px-3 py-2">
          <span className="text-[0.8rem] font-bold text-inkdim mr-auto">Ümumi {money(totalDue)}:</span>
          <CashSplit id={`order-split-${visit.id}`} due={totalDue} value={orderCash} onChange={setOrderCash} autoFocus />
        </div>
      )}
      <ul className={`flex flex-col gap-1 ${orderCash !== null ? 'hidden' : ''}`}>
        {persons.map((p) => {
          const due = dueOf(p.i)
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 bg-card rounded-xl px-3 py-1.5">
              <span className={`flex-1 min-w-0 truncate text-[0.88rem] ${p.user ? 'font-bold' : ''}`}>{personLabel(visit.persons, p.i)}</span>
              <span className="font-display font-bold tabular-nums text-[0.95rem]">
                {due >= 0 ? money(due) : `qaytar ${money(-due)}`}
              </span>
              <span className="inline-flex bg-ink/5 rounded-full p-0.5 gap-0.5">
                {Object.entries(PAY_OPTIONS).map(([method, { label, short, icon: Icon }]) => (
                  <button
                    key={method}
                    type="button"
                    title={label}
                    aria-pressed={methods[p.id] === method}
                    onClick={() => setMethods((m) => ({ ...m, [p.id]: method }))}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[0.78rem] transition-colors ${
                      methods[p.id] === method ? 'bg-ink text-bg' : 'text-inkdim hover:text-ink'
                    }`}
                  >
                    <Icon size={13} /> {short ?? label}
                  </button>
                ))}
              </span>
              {methods[p.id] === 'split' && (
                <span className="basis-full flex justify-end">
                  <CashSplit id={`split-${p.id}`} due={due} value={cash[p.id] ?? ''} onChange={(v) => setCash((c) => ({ ...c, [p.id]: v }))} autoFocus />
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Ləğv et
        </Button>
        <Button variant="dark" size="sm" loading={busy} disabled={!ready} onClick={finish}>
          <PiStopFill size={12} /> {ready ? 'Bitir' : orderCash !== null ? 'Nağd hissəni yaz' : 'Hər kəs üçün üsul seç'}
        </Button>
      </div>
    </div>
  )
}

// Bir nəfər tez gedir: getmə vaxtı (indi və ya yazılan saat), o vaxta qədərki payı və ödəniş üsulu
function LeavePerson({ visit, personId, pricing, busy, onLeave, onCancel }) {
  const i = visit.persons.findIndex((p) => p.id === personId)
  const label = personLabel(visit.persons, i)
  const [time, setTime] = useState(() => bakuTime(new Date()))
  const [method, setMethod] = useState(null)
  const [cash, setCash] = useState('')
  // Yazılan saat bu günün (Bakı) saatıdır; başlamadan əvvəl və ya gələcəkdə ola bilməz
  const leftAt = (() => {
    const [h, m] = time.split(':').map(Number)
    if (Number.isNaN(h) || Number.isNaN(m)) return null
    const d = new Date(Date.now() + 4 * 3600_000)
    d.setUTCHours(h, m, 0, 0)
    const at = new Date(d.getTime() - 4 * 3600_000)
    return at > new Date(visit.startedAt) && at <= new Date(Date.now() + 60_000) ? at : null
  })()
  const share = leftAt ? (visitPrice(pricing, visitMinutes(visit.startedAt, leftAt), visit).persons?.[i]?.share ?? 0) : 0
  const due = round2(share - (i === 0 ? Number(visit.deposit ?? 0) : 0))
  const ready = leftAt && method && (method !== 'split' || cashValid(cash, due))
  const LATER = { label: 'Sonda ödəyəcək', icon: PiClockBold }
  if (i < 0) return null
  return (
    <div className="flex flex-col gap-2 w-full max-w-[560px] ml-auto">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-[0.9rem] mr-auto">
          {label} gedir · <span className="text-primary">{leftAt ? money(due) : '—'}</span>
          {i === 0 && Number(visit.deposit ?? 0) > 0 && <span className="text-inkdim font-semibold"> (beh çıxılıb)</span>}
        </span>
        <label className="inline-flex items-center gap-1.5 text-[0.8rem] font-bold">
          Getmə vaxtı
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className={`bg-bg border-2 rounded-lg px-2 py-1 font-bold tabular-nums ${leftAt ? 'border-ink/15' : 'border-brand-pink'}`}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <span className="inline-flex bg-ink/5 rounded-full p-0.5 gap-0.5">
          {Object.entries({ ...PAY_OPTIONS, later: LATER }).map(([m, { label: text, icon: Icon }]) => (
            <button
              key={m}
              type="button"
              aria-pressed={method === m}
              onClick={() => setMethod(m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[0.78rem] transition-colors ${method === m ? 'bg-ink text-bg' : 'text-inkdim hover:text-ink'}`}
            >
              <Icon size={13} /> {text}
            </button>
          ))}
        </span>
        {method === 'split' && <CashSplit id={`leave-split-${personId}`} due={due} value={cash} onChange={setCash} autoFocus />}
      </div>
      <div className="flex flex-wrap justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Ləğv et
        </Button>
        <Button
          variant="dark"
          size="sm"
          loading={busy}
          disabled={!ready}
          onClick={() =>
            onLeave(
              method === 'later'
                ? { leftAt: leftAt.toISOString() }
                : { paymentMethod: method, leftAt: leftAt.toISOString(), ...(method === 'split' ? { cashAmount: round2(Number(cash)) } : {}) },
              label,
            )
          }
        >
          <PiSignOutBold size={13} /> {!leftAt ? 'Vaxtı düzəlt' : method === 'later' ? 'Getdi — sonda ödəyəcək' : method ? 'Getdi — ödənildi' : 'Ödəniş üsulunu seç'}
        </Button>
      </div>
    </div>
  )
}

// Düzəlişdə sifarişin nəfərləri: üzv əlavə et / çıxar, qonaq əlavə et, tələbə, (bitmişdə) ödəniş üsulu
function PersonsEditor({ persons, kind, ended, onChange }) {
  const confirm = useConfirm()
  const { room, studentDiscount } = usePricing()
  const isRoom = kind === 'room'
  const set = (i, patch) => onChange(persons.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  const full = isRoom && persons.length >= room.maxPeople

  return (
    <div>
      <span className="block text-[0.85rem] font-bold mb-1.5">Nəfərlər ({persons.length})</span>
      <ul className="flex flex-col gap-1.5">
        {persons.map((p, i) => (
          <li key={p.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 px-3 py-1.5">
            {p.user ? <PiUserCircleCheckBold size={17} className="text-brand-teal-deep" /> : <PiUsersBold size={17} className="text-inkdim" />}
            <span className={`flex-1 min-w-[120px] truncate text-[0.88rem] ${p.user ? 'font-bold' : ''}`}>
              {personLabel(persons, i)}
              {p.user?.customerCode && <span className="font-normal text-inkdim"> · {p.user.customerCode}</span>}
              {!p.id && <span className="font-normal text-primary"> · yeni</span>}
            </span>
            {!isRoom && studentTiers(studentDiscount).length > 0 && (
              <label className="flex items-center gap-1 text-[0.78rem] font-bold text-inkdim cursor-pointer select-none">
                <input type="checkbox" checked={p.student} onChange={(e) => set(i, { student: e.target.checked })} className="w-4 h-4 accent-[var(--color-primary)]" />
                Tələbə
              </label>
            )}
            {ended && p.id && (
              <span className="inline-flex bg-ink/5 rounded-full p-0.5 gap-0.5">
                {Object.entries(PAY_OPTIONS).map(([method, { label, short }]) => (
                  <button
                    key={method}
                    type="button"
                    title={label}
                    aria-pressed={p.paymentMethod === method}
                    onClick={() => set(i, { paymentMethod: method })}
                    className={`px-2.5 py-1 rounded-full font-bold text-[0.75rem] ${p.paymentMethod === method ? 'bg-ink text-bg' : 'text-inkdim hover:text-ink'}`}
                  >
                    {short ?? label}
                  </button>
                ))}
              </span>
            )}
            {ended && p.id && p.paymentMethod === 'split' && (
              <span className="basis-full flex justify-end">
                <CashSplit id={`edit-split-${p.id}`} due={Number(p.amount ?? 0)} value={p.cashAmount ?? ''} onChange={(v) => set(i, { cashAmount: v })} />
              </span>
            )}
            <button
              type="button"
              aria-label="Çıxar"
              disabled={persons.length <= 1}
              onClick={async () => (await confirm({ detail: 'Bu şəxs sifarişdən çıxarılacaq.' })) && onChange(persons.filter((_, j) => j !== i))}
              className="p-1.5 rounded-full text-inkdim hover:bg-ink/10 disabled:opacity-30"
            >
              <PiXBold size={13} />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-start gap-2 mt-2">
        <Button size="sm" disabled={full} onClick={() => onChange([...persons, { id: null, userId: null, user: null, student: false, paymentMethod: null }])}>
          <PiPlusBold size={13} /> Qonaq
        </Button>
        {!full && (
          <div className="flex-1 min-w-[200px]">
            <MemberSearch
              exclude={persons.map((p) => p.userId).filter(Boolean)}
              onPick={(u) => onChange([...persons, { id: null, userId: u.id, user: u, student: false, paymentMethod: null }])}
            />
          </div>
        )}
      </div>
      {ended && <p className="text-[0.75rem] text-inkdim mt-1.5">Yeni əlavə olunan nəfər birinci nəfərin ödəniş üsulunu alır — saxlayandan sonra dəyişmək olar.</p>}
    </div>
  )
}

// Üzv axtarışı (kod, ad, telefon) — seçiləndə onPick(user)
function MemberSearch({ exclude = [], onPick }) {
  const request = useAdminApi()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return setResults([])
    let cancelled = false
    const id = setTimeout(() => {
      request(`/admin/users?q=${encodeURIComponent(q)}&status=active&limit=6`)
        .then((d) => !cancelled && setResults(d.users))
        .catch(() => !cancelled && setResults([]))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const visible = results.filter((u) => !exclude.includes(u.id))
  return (
    <div className="relative">
      <TextInput
        value={query}
        maxLength={80}
        autoComplete="off"
        placeholder="+ Üzv: kod, ad və ya telefon"
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="py-1.5 text-[0.88rem]"
      />
      {focused && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-20 rounded-xl border border-ink/10 bg-card shadow-xl overflow-hidden">
          {visible.length === 0 && <div className="px-3 py-2 text-[0.8rem] text-inkdim">Üzv tapılmadı</div>}
          {visible.map((u) => (
            <button
              key={u.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onPick(u)
                setQuery('')
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-ink/5 border-b border-ink/5 text-[0.85rem]"
            >
              <PiUserCircleCheckBold size={17} className="text-brand-teal-deep shrink-0" />
              <span className="flex-1 min-w-0 truncate">
                <b>
                  {u.firstName} {u.lastName}
                </b>{' '}
                <span className="text-inkdim">· {u.customerCode}</span>
              </span>
              {u.club && <ClubTag club={u.club} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Tarixçə: qeyd olan günlər — müştəri sayı və cəmi. Gün seçiləndə həmin günün hesabatı açılır.
function History({ day, today, version, onSelect }) {
  const request = useAdminApi()
  const [days, setDays] = useState(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    request('/admin/visits/days')
      .then((d) => setDays(d.days))
      .catch(() => setDays([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  const list = days ? (showAll ? days : days.slice(0, 10)) : []

  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 font-display font-bold text-[1.1rem] mb-3">
        <PiCalendarBlankBold size={19} className="text-primary" /> Tarixçə
      </h2>
      {days === null ? (
        <Spinner />
      ) : days.length === 0 ? (
        <p className="text-[0.88rem] text-inkdim">Hələ heç bir gün qeyd olunmayıb.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-1">
            {list.map((d) => (
              <li key={d.day}>
                <button
                  type="button"
                  onClick={() => onSelect(d.day)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                    d.day === day ? 'bg-primary text-white' : 'hover:bg-ink/5'
                  }`}
                >
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-[0.9rem]">
                      {d.day === today ? 'Bu gün' : dayLabel(d.day, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                    <span className={`block text-[0.72rem] tabular-nums ${d.day === day ? 'text-white/80' : 'text-inkdim'}`}>
                      Nağd {money(d.cash)} · Kart {money(d.card)}
                      {d.deposit > 0 && ` · Beh ${money(d.deposit)}`}
                    </span>
                  </span>
                  <span className={`text-[0.8rem] ${d.day === day ? 'text-white/80' : 'text-inkdim'}`}>{d.count} nəfər</span>
                  <span className="font-bold text-[0.9rem] tabular-nums w-[70px] text-right">{money(d.total)}</span>
                </button>
              </li>
            ))}
          </ul>
          {days.length > 10 && (
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Az göstər' : `Hamısını göstər (${days.length})`}
            </Button>
          )}
          <p className="text-[0.75rem] text-inkdim mt-2">Cəmə yalnız bitmiş seanslar daxildir.</p>
        </>
      )}
    </section>
  )
}
