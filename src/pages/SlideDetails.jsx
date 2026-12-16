import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import { PiWhatsappLogoBold, PiArrowRightBold, PiArrowLeftBold, PiXBold, PiArrowsOutSimpleBold, PiCalculatorBold } from 'react-icons/pi'
import { supportUrl } from '../data/business.js'
import DetailPage, { useApiItem, DetailImage, RichText } from '../components/DetailPage.jsx'
import Calculator from '../components/Calculator.jsx'
import { useI18n } from '../i18n/index.jsx'
import { assetUrl } from '../lib/api.js'
import { useSeo, pageTitle, excerpt } from '../lib/seo.js'

// "Nələr var?" slayderindəki "Ətraflı" — mətni admin paneldən yazılır.
export default function SlideDetails() {
  const { id } = useParams()
  const { t, pick } = useI18n()
  const state = useApiItem(`/slides/${id}`, (res) => res.slide)
  const slide = state.data
  useSeo(
    state.failed
      ? { title: t('seo.notFound.title'), noindex: true }
      : {
          title: slide && pageTitle(pick(slide.title)),
          description: slide && excerpt(pick(slide.desc) || pick(slide.body)),
          image: slide?.imageUrl && assetUrl(slide.imageUrl),
        },
  )

  return (
    <>
      <DetailPage
        state={state}
        backTo="/#neler-var"
        backLabel={t('pages.backHome')}
        render={(slide) => (
          <article>
            {slide.photos?.length > 0 ? (
              <PhotoSlider slide={slide} title={pick(slide.title)} />
            ) : (
              <DetailImage src={slide.imageUrl} alt={pick(slide.title)} fit={slide.fit} />
            )}
            <h1 className="font-display font-bold text-[2rem] sm:text-[2.6rem] leading-tight mb-3">{pick(slide.title)}</h1>
            {pick(slide.desc) && <p className="text-inkdim text-[1.1rem] mb-6">{pick(slide.desc)}</p>}
            <RichText text={pick(slide.body)} />
            {(slide.link || slide.calculator) && (
              <div className="flex flex-wrap gap-3 mt-6">
                {slide.link && (
                  <MoreLink to={slide.link === '/#events' ? '/#pricing' : slide.link /* köhnə bölmə silinib */} label={t('pages.more')} />
                )}
                {slide.calculator && (
                  <button
                    type="button"
                    onClick={() => document.getElementById('hesabla')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-full font-bold text-[0.92rem] bg-primary text-white shadow-cta hover:-translate-y-0.5 hover:shadow-cta-hover transition-all"
                  >
                    <PiCalculatorBold size={18} /> {t('pages.calculate')}
                  </button>
                )}
              </div>
            )}
            {/* Ətraflı mətn hələ yazılmayıbsa da səhifə boş qalmasın — sualı WhatsApp-a */}
            <div className="mt-8 flex flex-wrap items-center gap-3 rounded-[20px] bg-brand-teal-soft px-5 py-4">
              <p className="flex-1 min-w-[200px] font-semibold">{t('pages.question')}</p>
              <a
                href={supportUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-[0.9rem] bg-primary text-white shadow-cta hover:-translate-y-0.5 transition-all"
              >
                <PiWhatsappLogoBold size={18} /> {t('pages.ask')}
              </a>
            </div>
          </article>
        )}
      />
      {/* Admin slaydda "hesablayıcı" seçibsə (Leaf Room) — səhifənin altında otağın hesablayıcısı */}
      {slide?.calculator && <Calculator only="room" />}
    </>
  )
}

// Əsas şəkil + admin paneldən əlavə edilən şəkillər: oxlar, nöqtələr, sürüşdürmə, kiçik şəkillər.
// Şəklə basanda tam ekran açılır.
function PhotoSlider({ slide, title }) {
  const { t } = useI18n()
  const photos = [{ id: 'main', url: slide.imageUrl, fit: slide.fit }, ...slide.photos.map((p) => ({ ...p, fit: 'cover' }))]
  const count = photos.length
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(null)
  const [paused, setPaused] = useState(false)
  const touch = useRef(null)
  const thumbs = useRef(null)
  const go = useCallback((delta) => setIndex((i) => (i + delta + count) % count), [count])

  // Özü dəyişir (5 saniyədən bir); siçan üstündə və ya tam ekran açıqda dayanır
  useEffect(() => {
    if (paused || zoomed !== null) return
    const timer = setInterval(() => go(1), 5000)
    return () => clearInterval(timer)
  }, [paused, zoomed, go, index])

  // Seçilmiş kiçik şəkil görünən yerə sürüşsün
  useEffect(() => {
    thumbs.current?.children[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }, [index])

  const onTouchEnd = (e) => {
    if (touch.current === null) return
    const dx = e.changedTouches[0].clientX - touch.current
    touch.current = null
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
  }

  const arrow =
    'absolute top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 text-ink shadow-lift flex items-center justify-center hover:bg-primary hover:text-white transition-colors'

  return (
    <div className="mb-8" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div
        className="relative aspect-[16/10] rounded-[24px] overflow-hidden bg-night select-none"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={onTouchEnd}
        aria-roledescription="carousel"
        aria-label={title}
      >
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setZoomed(i)}
            tabIndex={i === index ? 0 : -1}
            aria-hidden={i !== index}
            aria-label={`${title} — ${i + 1} / ${count}`}
            className={`absolute inset-0 w-full h-full transition-opacity duration-500 cursor-zoom-in ${i === index ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          >
            {p.fit === 'contain' && (
              <img src={assetUrl(p.url)} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60" />
            )}
            <img
              src={assetUrl(p.url)}
              alt={`${title} — ${i + 1}`}
              loading={i === 0 ? 'eager' : 'lazy'}
              draggable={false}
              className={`absolute inset-0 w-full h-full ${p.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
            />
          </button>
        ))}

        <button type="button" aria-label={t('highlights.prev')} onClick={() => go(-1)} className={`${arrow} left-3 sm:left-4`}>
          <PiArrowLeftBold size={18} />
        </button>
        <button type="button" aria-label={t('highlights.next')} onClick={() => go(1)} className={`${arrow} right-3 sm:right-4`}>
          <PiArrowRightBold size={18} />
        </button>
        <span className="absolute top-3 right-3 sm:top-4 sm:right-4 inline-flex items-center gap-1.5 text-[0.8rem] font-bold bg-black/55 text-white rounded-full px-3 py-1 pointer-events-none">
          <PiArrowsOutSimpleBold size={13} /> {index + 1} / {count}
        </span>
        <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5 pointer-events-none">
          {photos.map((p, i) => (
            <span key={p.id} className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-white' : 'w-2 bg-white/50'}`} />
          ))}
        </div>
      </div>

      {/* Kiçik şəkillər */}
      <div ref={thumbs} className="flex gap-2.5 mt-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`${i + 1}`}
            aria-current={i === index}
            className={`shrink-0 w-20 h-14 sm:w-24 sm:h-16 rounded-xl overflow-hidden border-2 transition-all ${
              i === index ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100'
            }`}
          >
            <img src={assetUrl(p.url)} alt="" loading="lazy" className="w-full h-full object-cover" />
          </button>
        ))}
      </div>

      {zoomed !== null && (
        <Lightbox
          photos={photos}
          index={zoomed}
          onIndex={(i) => {
            setZoomed(i)
            setIndex(i)
          }}
          onClose={() => setZoomed(null)}
          title={title}
        />
      )}
    </div>
  )
}

function Lightbox({ photos, index, onIndex, onClose, title }) {
  const { t } = useI18n()
  const count = photos.length
  const go = useCallback((delta) => onIndex((index + delta + count) % count), [index, count, onIndex]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [go, onClose])

  const nav = 'absolute top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center transition-colors'
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4 sm:p-10" onClick={onClose}>
      <img
        src={assetUrl(photos[index].url)}
        alt={`${title} — ${index + 1}`}
        className="max-w-full max-h-full object-contain rounded-xl"
        onClick={(e) => e.stopPropagation()}
      />
      <button type="button" aria-label={t('wheel.close')} onClick={onClose} className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center">
        <PiXBold size={20} />
      </button>
      {count > 1 && (
        <>
          <button type="button" aria-label={t('highlights.prev')} onClick={(e) => (e.stopPropagation(), go(-1))} className={`${nav} left-3 sm:left-6`}>
            <PiArrowLeftBold size={20} />
          </button>
          <button type="button" aria-label={t('highlights.next')} onClick={(e) => (e.stopPropagation(), go(1))} className={`${nav} right-3 sm:right-6`}>
            <PiArrowRightBold size={20} />
          </button>
          <span className="absolute bottom-5 left-1/2 -translate-x-1/2 text-white/80 font-bold text-[0.9rem]">
            {index + 1} / {count}
          </span>
        </>
      )}
    </div>,
    document.body,
  )
}

// Admin slayda link qoyubsa (məs. /#menu, /arena və ya başqa sayt)
function MoreLink({ to, label }) {
  const className =
    'inline-flex items-center gap-2 px-6 py-3 rounded-full font-bold text-[0.92rem] border-2 border-ink/15 hover:border-ink transition-colors'
  const content = (
    <>
      {label} <PiArrowRightBold size={16} />
    </>
  )
  return /^https?:/.test(to) ? (
    <a href={to} target="_blank" rel="noreferrer" className={className}>
      {content}
    </a>
  ) : (
    <Link to={to} className={className}>
      {content}
    </Link>
  )
}
