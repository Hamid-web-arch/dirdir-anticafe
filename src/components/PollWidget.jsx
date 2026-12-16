import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  PiCheckCircleFill,
  PiCheckSquareFill,
  PiSquareBold,
  PiCaretRightBold,
  PiChartBarHorizontalBold,
  PiSpinnerBold,
  PiUserPlusBold,
  PiXBold,
  PiPencilSimpleBold,
} from 'react-icons/pi'
import { api, apiEnabled } from '../lib/api.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useI18n } from '../i18n/index.jsx'

// Səsvermə: aktiv səsvermə varsa, hədiyyə çarxının üstündə düymə görünür; yeni səsvermə ana səhifədə
// bir dəfə özü açılır. Səs vermək üçün hesab lazımdır; nəticə səs verəndən sonra görünür.
// maxChoices > 1 — bir neçə variant seçmək olar; allowChange — səsini sonra dəyişmək olar.

const AUTO_OPEN_MS = 6000
const SEEN_KEY = 'dirdir.pollSeen' // özü açılmış son səsvermənin id-si
const OPEN_PARAM = 'sesverme' // giriş/qeydiyyatdan sonra pəncərə yenidən açılsın: /?sesverme=1
const COLORS = ['bg-brand-pink', 'bg-brand-teal', 'bg-brand-purple', 'bg-brand-orange', 'bg-brand-yellow', 'bg-brand-cyan']

const seen = {
  get: () => {
    try {
      return localStorage.getItem(SEEN_KEY)
    } catch {
      return null
    }
  },
  set: (id) => {
    try {
      localStorage.setItem(SEEN_KEY, id)
    } catch {}
  },
}

const hasVoted = (poll) => poll.myOptionIds?.length > 0

export default function PollWidget() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { pathname, search } = useLocation()
  const [polls, setPolls] = useState([])
  const [open, setOpen] = useState(false)

  const reload = useCallback(
    () =>
      api('/polls', { token })
        .then((d) => setPolls(d.polls))
        .catch(() => {}),
    [token],
  )
  useEffect(() => {
    if (apiEnabled) reload()
  }, [reload])

  useEffect(() => {
    if (new URLSearchParams(search).has(OPEN_PARAM)) setOpen(true)
  }, [search])

  const waiting = polls.filter((p) => !hasVoted(p))
  const firstId = waiting[0]?.id
  useEffect(() => {
    if (pathname !== '/' || !firstId || seen.get() === firstId) return
    const id = setTimeout(() => {
      // Başqa pəncərə açıqdırsa və ya nəsə yazırsa — mane olmuruq, növbəti gəlişdə açılar
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') || document.activeElement?.matches('input, textarea, select')) return
      seen.set(firstId)
      setOpen(true)
    }, AUTO_OPEN_MS)
    return () => clearTimeout(id)
  }, [pathname, firstId])

  const close = useCallback(() => setOpen(false), [])

  if (polls.length === 0) return null

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (firstId) seen.set(firstId)
          setOpen(true)
        }}
        aria-label={t('poll.open')}
        className="fixed right-4 bottom-[156px] md:right-auto md:left-6 md:bottom-[92px] z-40 w-12 h-12 md:w-14 md:h-14 rounded-full bg-brand-purple text-white shadow-lift flex items-center justify-center hover:scale-110 active:scale-95 transition-transform"
      >
        <PiChartBarHorizontalBold size={24} />
        {waiting.length > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-primary border-2 border-bg text-[0.7rem] font-bold flex items-center justify-center">
            {waiting.length}
          </span>
        )}
      </button>
      {open && <PollModal polls={polls} setPolls={setPolls} reload={reload} onClose={close} />}
    </>
  )
}

function PollModal({ polls, setPolls, reload, onClose }) {
  const { t, pick, date, errorText } = useI18n()
  const { user, token } = useAuth()
  const { pathname } = useLocation()
  // Əvvəl səs verilməyənlər göstərilir; sıra pəncərə açıq olduqca dəyişmir
  const [order] = useState(() => [...polls].sort((a, b) => hasVoted(a) - hasVoted(b)).map((p) => p.id))
  const list = order.map((id) => polls.find((p) => p.id === id)).filter(Boolean)
  const [index, setIndex] = useState(0)
  const [choice, setChoice] = useState([])
  const [changing, setChanging] = useState(false) // səsini dəyişir — yenidən seçim ekranı
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [needAccount, setNeedAccount] = useState(false)
  const closeRef = useRef(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  const poll = list[index % (list.length || 1)]
  if (!poll) return null
  const multiple = poll.maxChoices > 1
  const showResults = hasVoted(poll) && !changing
  const next = encodeURIComponent(`${pathname}?${OPEN_PARAM}=1`)

  const toggle = (id) => {
    setError(null)
    if (!multiple) return setChoice([id])
    setChoice((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < poll.maxChoices ? [...c, id] : c))
  }

  const vote = async () => {
    if (choice.length === 0 || busy) return
    setError(null)
    if (!user) return setNeedAccount(true)
    setBusy(true)
    try {
      const res = await api(`/polls/${poll.id}/vote`, { method: 'POST', body: { optionIds: choice }, token })
      setPolls((all) => all.map((p) => (p.id === res.poll.id ? res.poll : p)))
      setChanging(false)
    } catch (err) {
      setError(err)
      if (err.code === 'POLL_VOTED' || err.code === 'POLL_CLOSED') reload()
    } finally {
      setBusy(false)
    }
  }

  const goNext = () => {
    setIndex((i) => (i + 1) % list.length)
    setChoice([])
    setChanging(false)
    setError(null)
    setNeedAccount(false)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-night/70 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-title"
        className="gift-modal relative w-full sm:max-w-[460px] max-h-[92dvh] overflow-y-auto bg-card text-ink rounded-t-[28px] sm:rounded-[28px] shadow-lift"
      >
        <div className="bg-gradient-to-br from-brand-purple to-brand-pink text-white px-6 pt-6 pb-7">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t('poll.close')}
            className="absolute top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/15"
          >
            <PiXBold size={16} />
          </button>
          <span className="inline-flex items-center gap-1.5 bg-white/20 rounded-full px-3 py-1 text-[0.78rem] font-bold uppercase tracking-wide">
            <PiChartBarHorizontalBold size={15} /> {t('poll.chip')}
            {list.length > 1 && ` ${(index % list.length) + 1}/${list.length}`}
          </span>
          <h2 id="poll-title" className="font-display font-bold text-[1.4rem] sm:text-[1.6rem] leading-tight mt-3 pr-6 break-words">
            {pick(poll.question)}
          </h2>
          <p className="text-[0.85rem] opacity-90 mt-1.5">
            {multiple ? t('poll.pickUpTo', { count: poll.maxChoices }) : t('poll.pickOne')}
            {poll.endsAt && ` · ${t('poll.until', { date: date(poll.endsAt, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}`}
          </p>
        </div>

        <div className="px-5 sm:px-6 pt-5 pb-6">
          {showResults ? (
            <ul className="flex flex-col gap-2.5">
              {poll.options.map((o, i) => (
                <ResultBar key={o.id} option={o} voters={poll.voters} mine={poll.myOptionIds.includes(o.id)} color={COLORS[i % COLORS.length]} />
              ))}
            </ul>
          ) : (
            <div role={multiple ? 'group' : 'radiogroup'} aria-labelledby="poll-title" className="flex flex-col gap-2.5">
              {poll.options.map((o, i) => {
                const on = choice.includes(o.id)
                const full = multiple && !on && choice.length >= poll.maxChoices
                return (
                  <label
                    key={o.id}
                    className={`relative flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 font-bold transition-all focus-within:ring-4 focus-within:ring-primary/20 ${
                      on ? 'border-primary bg-brand-orange-soft' : full ? 'border-ink/10 opacity-50' : 'border-ink/10 hover:border-ink/30 cursor-pointer'
                    }`}
                  >
                    <input
                      type={multiple ? 'checkbox' : 'radio'}
                      name={`poll-${poll.id}`}
                      checked={on}
                      disabled={full}
                      onChange={() => toggle(o.id)}
                      className="sr-only"
                    />
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 transition-transform ${COLORS[i % COLORS.length]} ${on ? 'scale-125' : ''}`} />
                    <span className="flex-1 min-w-0 break-words">{pick(o.label)}</span>
                    {multiple ? (
                      on ? (
                        <PiCheckSquareFill size={22} className="text-primary shrink-0" />
                      ) : (
                        <PiSquareBold size={20} className="text-ink/25 shrink-0" />
                      )
                    ) : (
                      on && <PiCheckCircleFill size={22} className="text-primary shrink-0" />
                    )}
                  </label>
                )
              })}
              {multiple && (
                <p className="text-[0.8rem] text-inkdim text-right font-semibold">{t('poll.picked', { count: choice.length, max: poll.maxChoices })}</p>
              )}
            </div>
          )}

          <div aria-live="polite" className="mt-5 text-center">
            {error && <p className="text-[0.88rem] font-semibold text-brand-pink-deep mb-3">{errorText(error)}</p>}
            {showResults ? (
              <>
                <p className="font-bold text-brand-teal-deep">
                  {t('poll.thanks')} <span className="text-inkdim font-semibold">{t('poll.total', { count: poll.voters })}</span>
                </p>
                {poll.allowChange ? (
                  <button
                    type="button"
                    onClick={() => {
                      setChoice(poll.myOptionIds)
                      setChanging(true)
                    }}
                    className="inline-flex items-center gap-1.5 mt-3 px-5 py-2.5 rounded-full font-bold text-[0.88rem] border-2 border-ink/15 hover:border-ink"
                  >
                    <PiPencilSimpleBold size={15} /> {t('poll.change')}
                  </button>
                ) : (
                  <p className="text-[0.8rem] text-inkdim mt-1.5">{t('poll.final')}</p>
                )}
              </>
            ) : needAccount && !user ? (
              <div className="wheel-prize">
                <p className="font-bold mb-3">{t('poll.needAccount')}</p>
                <div className="flex flex-col sm:flex-row gap-2 justify-center">
                  <Link
                    to={`/qeydiyyat?next=${next}`}
                    onClick={onClose}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full font-bold text-[0.9rem] bg-primary text-white"
                  >
                    <PiUserPlusBold size={17} /> {t('wheel.register')}
                  </Link>
                  <Link
                    to={`/giris?next=${next}`}
                    onClick={onClose}
                    className="inline-flex items-center justify-center px-5 py-3 rounded-full font-bold text-[0.9rem] border-2 border-ink/15 hover:border-ink"
                  >
                    {t('wheel.login')}
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={vote}
                  disabled={choice.length === 0 || busy}
                  className="inline-flex items-center justify-center gap-2 w-full px-8 py-3.5 rounded-full font-bold bg-primary text-white enabled:shadow-cta enabled:hover:-translate-y-0.5 transition-all disabled:opacity-40"
                >
                  {busy && <PiSpinnerBold size={18} className="animate-spin" />}
                  {changing ? t('poll.saveChange') : t('poll.vote')}
                </button>
                {changing && (
                  <button type="button" onClick={() => setChanging(false)} className="mt-2 font-bold text-[0.85rem] text-inkdim hover:text-ink">
                    {t('poll.cancel')}
                  </button>
                )}
                {!user && <p className="text-[0.8rem] text-inkdim mt-2">{t('poll.onlyMembers')}</p>}
                {user && !changing && !poll.allowChange && <p className="text-[0.8rem] text-inkdim mt-2">{t('poll.noChange')}</p>}
              </>
            )}
            {list.length > 1 && (
              <button type="button" onClick={goNext} className="flex items-center gap-1 mx-auto mt-4 font-bold text-[0.88rem] text-inkdim hover:text-ink">
                {t('poll.next')} <PiCaretRightBold size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// Nəticə zolağı: 0-dan faizinə qədər dolur (faiz — səs verənlərin neçəsi bu variantı seçib)
function ResultBar({ option, voters, mine, color }) {
  const { pick, t } = useI18n()
  const percent = voters ? Math.round((option.votes / voters) * 100) : 0
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => setWidth(percent), 50)
    return () => clearTimeout(id)
  }, [percent])
  return (
    <li className={`rounded-2xl border-2 px-4 py-3 ${mine ? 'border-primary' : 'border-ink/10'}`}>
      <div className="flex items-baseline justify-between gap-3 font-bold mb-2">
        <span className="min-w-0 break-words">
          {pick(option.label)}
          {mine && <span className="ml-2 text-[0.78rem] text-primary whitespace-nowrap">{t('poll.mine')}</span>}
        </span>
        <span>{percent}%</span>
      </div>
      <div className="h-3 rounded-full bg-ink/5 overflow-hidden">
        <div className={`h-full rounded-full transition-[width] duration-1000 ease-out ${color}`} style={{ width: `${width}%` }} />
      </div>
    </li>
  )
}
