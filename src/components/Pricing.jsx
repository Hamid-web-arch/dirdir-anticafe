import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  PiArmchairBold,
  PiFilmSlateBold,
  PiCalculatorBold,
  PiCaretLeftBold,
  PiCaretRightBold,
  PiWhatsappLogoBold,
  PiCheckCircleFill,
} from 'react-icons/pi'
import Reveal from './Reveal.jsx'
import { business, reserveUrl } from '../data/business.js'
import { useI18n } from '../i18n/index.jsx'
import { usePricing } from '../pricing/PricingContext.jsx'
import { studentTiers } from '../pricing/visitPrice.js'

const money = (n) => `${n}${business.currency}`
const SWIPE_PX = 40
const AUTOPLAY_MS = 5000
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Qiymət: iki rəngli kart arasında sürüşən slayd — Ümumi zal (bənövşəyi-çəhrayı) və Leaf Room (tünd).
// Solda başlıq, şüar və mətn, sağda qiymət cədvəli. Qiymətlər admin paneldəki ayarlardandır.
export default function Pricing() {
  const { t } = useI18n()
  const { hall, room, studentDiscount } = usePricing()
  const [index, setIndex] = useState(0)
  // Özü dəyişir (5 san.); siçan üstündə olanda dayanır, istifadəçi özü dəyişəndə birdəfəlik dayanır
  const [autoplay, setAutoplay] = useState(() => !prefersReducedMotion())
  const [hovered, setHovered] = useState(false)
  const dragX = useRef(null)

  const tiers = studentTiers(studentDiscount)
  const slides = [
    {
      key: 'hall',
      icon: PiArmchairBold,
      tone: 'from-brand-purple to-brand-pink',
      title: t('pricing.hallName'),
      lead: t('pricing.hallLead', { first: money(hall.firstHour), cap: money(hall.cap) }),
      text: t('pricing.hallText', { cap: money(hall.cap) }),
      bullets: t('pricing.included'),
      note: t('pricing.perPerson'),
      rows: [
        [t('pricing.firstHour'), money(hall.firstHour)],
        [t('pricing.nextHour'), money(hall.nextHour)],
        [t('pricing.cap'), money(hall.cap)],
        tiers.length > 0 && [t('pricing.students'), t('pricing.studentsValue', { percent: Math.max(...tiers.map((x) => x.percent)) })],
      ].filter(Boolean),
      cta: { to: '/#hesabla', icon: PiCalculatorBold, label: t('pricing.calcCta') },
    },
    {
      key: 'room',
      icon: PiFilmSlateBold,
      tone: 'from-night to-brand-teal-deep',
      title: t('pricing.roomName'),
      lead: t('pricing.room'),
      text: t('pricing.roomText'),
      bullets: null,
      note: t('pricing.roomUpTo', { max: room.maxPeople }),
      rows: [
        [t('pricing.roomSmallFirst', { small: room.smallGroup.maxPeople }), money(room.smallGroup.firstHour)],
        [t('pricing.nextHour'), money(room.smallGroup.nextHour)],
        [t('pricing.roomGroup', { from: room.smallGroup.maxPeople + 1, to: room.group.includedPeople }), money(room.group.perHour)],
        [t('pricing.roomExtra', { included: room.group.includedPeople }), `+${money(room.group.extraPerPerson)}${t('pricing.perHourSuffix')}`],
      ],
      cta: { href: reserveUrl, icon: PiWhatsappLogoBold, label: t('pricing.roomCta') },
    },
  ]
  const count = slides.length
  const goTo = (i) => {
    setAutoplay(false)
    setIndex((i + count) % count)
  }

  useEffect(() => {
    if (!autoplay || hovered) return
    const id = setTimeout(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS)
    return () => clearTimeout(id)
  }, [autoplay, hovered, index, count])

  return (
    <section id="pricing" className="py-14 sm:py-24">
      <div className="max-w-[1120px] mx-auto px-5 sm:px-7">
        <Reveal className="flex flex-wrap items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <span className="inline-block text-[0.8rem] tracking-wide uppercase text-brand-teal-deep font-bold mb-3 bg-brand-teal-soft px-3 py-1.5 rounded-full">
              {t('pricing.chip')}
            </span>
            <h2 className="font-display font-bold text-[1.9rem] md:text-[2.5rem]">{t('pricing.title')}</h2>
          </div>
          {/* Zal / Leaf Room seçimi və oxlar */}
          <div className="flex items-center gap-2">
            <div role="tablist" className="inline-flex bg-ink/5 rounded-full p-1 gap-1">
              {slides.map((s, i) => (
                <button
                  key={s.key}
                  role="tab"
                  aria-selected={i === index}
                  onClick={() => goTo(i)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full font-bold text-[0.88rem] transition-colors ${
                    i === index ? 'bg-ink text-bg' : 'text-inkdim hover:text-ink'
                  }`}
                >
                  <s.icon size={16} /> {s.title}
                </button>
              ))}
            </div>
            <ArrowButton onClick={() => goTo(index - 1)} label={t('highlights.prev')}>
              <PiCaretLeftBold size={16} />
            </ArrowButton>
            <ArrowButton onClick={() => goTo(index + 1)} label={t('highlights.next')}>
              <PiCaretRightBold size={16} />
            </ArrowButton>
          </div>
        </Reveal>

        <Reveal>
          <div
            className="overflow-hidden rounded-[28px] touch-pan-y select-none cursor-grab active:cursor-grabbing"
            role="region"
            aria-roledescription="carousel"
            aria-label={t('pricing.chip')}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            // Barmaqla və ya siçanla sürüşdürmək (keçid düymələri, linklər işləməyə davam edir)
            onPointerDown={(e) => (dragX.current = e.clientX)}
            onPointerUp={(e) => {
              if (dragX.current === null) return
              const dx = e.clientX - dragX.current
              dragX.current = null
              if (Math.abs(dx) > SWIPE_PX) goTo(index + (dx < 0 ? 1 : -1))
            }}
            onPointerCancel={() => (dragX.current = null)}
          >
            <div className="flex items-stretch transition-transform duration-500 ease-out" style={{ transform: `translateX(-${index * 100}%)` }}>
              {slides.map((s, i) => (
                <PriceSlide key={s.key} slide={s} active={i === index} />
              ))}
            </div>
          </div>
        </Reveal>

        <div className="flex justify-center gap-2 mt-5">
          {slides.map((s, i) => (
            <button
              key={s.key}
              onClick={() => goTo(i)}
              aria-label={s.title}
              aria-current={i === index}
              className={`relative h-2.5 rounded-full overflow-hidden transition-all ${i === index ? 'w-10 bg-ink/15' : 'w-2.5 bg-ink/20 hover:bg-ink/40'}`}
            >
              {i === index && (
                <span
                  key={`${index}-${hovered}`}
                  className={`absolute inset-y-0 left-0 rounded-full bg-primary ${autoplay && !hovered ? 'animate-progress' : 'w-full'}`}
                  style={autoplay && !hovered ? { animationDuration: `${AUTOPLAY_MS}ms` } : undefined}
                />
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function PriceSlide({ slide, active }) {
  const { icon: Icon, cta } = slide
  const CtaIcon = cta.icon
  const ctaClass =
    'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full font-bold text-[0.92rem] bg-white text-ink hover:-translate-y-0.5 active:translate-y-0 transition-transform'
  const ctaContent = (
    <>
      <CtaIcon size={18} /> {cta.label}
    </>
  )
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-hidden={!active}
      className={`relative overflow-hidden w-full shrink-0 rounded-[28px] p-6 sm:p-8 md:p-12 text-white grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-10 items-center bg-gradient-to-br ${slide.tone}`}
    >
      <div className="absolute w-[260px] h-[260px] bg-white/10 rounded-full -top-24 -right-16" />
      <div className="absolute w-[180px] h-[180px] bg-white/5 rounded-full -bottom-16 -left-10" />

      <div className="relative z-10 flex flex-col gap-3">
        <span className="inline-flex items-center gap-2 font-display font-bold text-[1.05rem] opacity-90">
          <Icon size={20} /> {slide.title}
        </span>
        <h3 className="font-display font-bold text-[1.7rem] sm:text-[2.1rem] leading-tight">{slide.lead}</h3>
        <p className="opacity-90 max-w-[46ch]">{slide.text}</p>
        {slide.bullets && (
          <ul className="flex flex-wrap gap-2 mt-1">
            {slide.bullets.map((b) => (
              <li key={b} className="inline-flex items-center gap-1.5 bg-white/15 rounded-full px-3 py-1 text-[0.85rem] font-semibold">
                <PiCheckCircleFill className="text-brand-yellow" size={15} /> {b}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          {cta.href ? (
            <a href={cta.href} target="_blank" rel="noreferrer" tabIndex={active ? 0 : -1} className={ctaClass}>
              {ctaContent}
            </a>
          ) : (
            <Link to={cta.to} tabIndex={active ? 0 : -1} className={ctaClass}>
              {ctaContent}
            </Link>
          )}
        </div>
      </div>

      <div className="relative z-10 bg-white/15 border border-white/30 rounded-[20px] p-5 sm:p-6 backdrop-blur-sm">
        <div className="text-[0.78rem] font-bold uppercase tracking-wide opacity-80 mb-3">{slide.note}</div>
        <dl className="flex flex-col gap-2 text-[0.95rem]">
          {slide.rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 border-t border-white/15 pt-2 first:border-none first:pt-0">
              <dt className="opacity-85">{label}</dt>
              <dd className="font-display font-bold text-[1.1rem] whitespace-nowrap">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

function ArrowButton({ onClick, label, children }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="w-10 h-10 rounded-full border-2 border-ink/15 text-ink flex items-center justify-center hover:border-ink hover:bg-ink hover:text-bg active:scale-95 transition-all"
    >
      {children}
    </button>
  )
}
