import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PiArrowCounterClockwiseBold, PiPlusBold } from 'react-icons/pi'
import Reveal from './Reveal.jsx'
import { business } from '../data/business.js'
import { useI18n } from '../i18n/index.jsx'

// Süfrədə eyni anda görünən əşyaların həddi (çekdəki say isə limitsizdir)
// 7 sütun × 4 sıra
const COLS = 7
const TABLE_MAX = COLS * 4
const emptyTable = () => Array(TABLE_MAX).fill(null)
// Bu qədər şey yığılanda çekə "LİMİTSİZ" möhürü vurulur
const STAMP_AT = 8
// Zarafat sətirləri: neçə şeydən sonra növbəti cümlə çıxır (mətnlər: menu.jokes, eyni sıra ilə)
const JOKE_AT = [0, 1, 4, 8, 14, 22, 35]

// Sıra menu.items ilə eynidir
const FOODS = [
  { emojis: ['🍵', '🫖'], tone: 'bg-brand-teal-soft hover:border-brand-teal-deep' },
  { emojis: ['☕'], tone: 'bg-brand-orange-soft hover:border-brand-orange-deep' },
  { emojis: ['🍪', '🍩', '🍬'], tone: 'bg-brand-pink-soft hover:border-brand-pink-deep' },
  { emojis: ['🥤', '🧃'], tone: 'bg-brand-yellow-soft hover:border-brand-yellow-deep' },
]

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const pick = (list) => list[Math.floor(Math.random() * list.length)]

// Əşya ən aşağı boş sıranın təsadüfi yerinə düşür; süfrə doludursa, təsadüfi birini əvəz edir
function freeSlot(table) {
  for (let start = TABLE_MAX - COLS; start >= 0; start -= COLS) {
    const free = Array.from({ length: COLS }, (_, i) => start + i).filter((i) => !table[i])
    if (free.length) return pick(free)
  }
  return Math.floor(Math.random() * TABLE_MAX)
}

function shake(el, px) {
  if (!el || reducedMotion()) return
  el.animate([{ translate: '0 0' }, { translate: `0 ${px}px` }, { translate: `0 ${-px / 2}px` }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' })
}

const CONFETTI = ['🎉', '✨', '🍪', '☕', '🥤', '🍵', '⭐']
const makeConfetti = () =>
  Array.from({ length: 26 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2
    const far = 90 + Math.random() * 170
    return { id: i, emoji: pick(CONFETTI), x: Math.cos(angle) * far, y: Math.sin(angle) * far - 60, turn: Math.random() * 720 - 360 }
  })

// Menyu oyun kimi: ziyarətçi basıb öz süfrəsini yığır, çek çap olunur — cəmi həmişə 0₼ (hər şey saat haqqına daxildir)
export default function Menu() {
  const { t } = useI18n()
  const items = t('menu.items')
  const jokes = t('menu.jokes')
  const [counts, setCounts] = useState(() => FOODS.map(() => 0))
  const [table, setTable] = useState(emptyTable)
  const [confetti, setConfetti] = useState(null)
  const [printed, setPrinted] = useState(false) // bölmə görünəndə çek printerdən çıxır
  const tableRef = useRef(null)
  const receiptRef = useRef(null)
  const nextId = useRef(0)

  const total = counts.reduce((a, b) => a + b, 0)
  const joke = jokes[JOKE_AT.filter((n) => total >= n).length - 1]
  const zero = `0${business.currency}`

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setPrinted(true)
        observer.disconnect()
      },
      { threshold: 0.2 },
    )
    observer.observe(receiptRef.current)
    return () => observer.disconnect()
  }, [])

  // Möhür vurulanda və axırıncı zarafatda — konfeti
  useEffect(() => {
    if (total !== STAMP_AT && total !== JOKE_AT[JOKE_AT.length - 1]) return
    shake(receiptRef.current, 10)
    if (reducedMotion()) return
    setConfetti(makeConfetti())
    const id = setTimeout(() => setConfetti(null), 1500)
    return () => {
      clearTimeout(id)
      setConfetti(null)
    }
  }, [total])

  const add = (i, button) => {
    const { emojis } = FOODS[i]
    const id = nextId.current++
    const thing = { id, emoji: pick(emojis), tilt: Math.round(Math.random() * 30 - 15), from: button.getBoundingClientRect() }
    setCounts((c) => c.map((n, j) => (j === i ? n + 1 : n)))
    const slot = freeSlot(table)
    setTable((list) => list.map((x, j) => (j === slot ? thing : x)))
    shake(receiptRef.current, 5)
  }
  const eat = (slot, id) => setTable((list) => list.map((x, j) => (j === slot && x?.id === id ? null : x)))
  const reset = () => {
    setCounts(FOODS.map(() => 0))
    setTable(emptyTable())
    setConfetti(null)
  }

  return (
    <section id="menu" className="bg-card border-y border-ink/10 overflow-x-clip py-14 sm:py-20">
      <div className="max-w-[1120px] mx-auto px-5 sm:px-7">
        <Reveal className="max-w-[640px] mb-8 sm:mb-10">
          <span className="inline-block text-[0.8rem] tracking-wide uppercase text-brand-teal-deep font-bold mb-3 bg-brand-teal-soft px-3 py-1.5 rounded-full">
            {t('menu.chip')}
          </span>
          <h2 className="font-display font-bold text-[1.9rem] md:text-[2.5rem] mb-3">{t('menu.title')}</h2>
          <p className="text-inkdim text-[1.03rem]">{t('menu.text')}</p>
        </Reveal>

        <Reveal>
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-6 lg:gap-8 items-stretch">
            <div className="flex flex-col gap-4 min-w-0">
              {/* Nə götürürsən? */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {items.map((item, i) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={(e) => add(i, e.currentTarget)}
                    className={`group relative rounded-[22px] border-2 border-transparent px-3 py-4 flex flex-col items-center text-center gap-1 select-none touch-manipulation hover:-translate-y-1 active:translate-y-0 active:scale-95 transition-all ${FOODS[i].tone}`}
                  >
                    <span aria-hidden="true" className="relative transition-transform group-hover:-rotate-12 group-hover:scale-125">
                      <span className="block text-[2.6rem] leading-none animate-wiggle motion-reduce:animate-none" style={{ animationDelay: `${i * 0.45}s` }}>
                        {FOODS[i].emojis[0]}
                      </span>
                      {/* İsti içkilərin buğu */}
                      {i < 2 &&
                        [0, 1, 2].map((n) => (
                          <span
                            key={n}
                            className="absolute -top-1 w-1 h-3.5 rounded-full bg-ink/25 blur-[1.5px] opacity-0 animate-steam motion-reduce:hidden"
                            style={{ left: `${32 + n * 16}%`, animationDelay: `${n * 0.5}s` }}
                          />
                        ))}
                    </span>
                    {counts[i] > 0 && (
                      <span key={`float-${counts[i]}`} aria-hidden="true" className="absolute top-2 left-3 font-display font-bold text-primary opacity-0 pointer-events-none animate-float-up motion-reduce:hidden">
                        +{zero}
                      </span>
                    )}
                    <span className="font-display font-bold text-[1.02rem] leading-tight mt-1.5">{item.title}</span>
                    <span className="text-[0.78rem] text-inkdim leading-snug">{item.note}</span>
                    <span
                      key={`badge-${counts[i]}`}
                      aria-hidden="true"
                      className={`absolute -top-2 -right-1.5 min-w-[30px] h-[30px] px-1.5 rounded-full bg-primary text-white font-bold text-[0.85rem] flex items-center justify-center ${counts[i] ? 'animate-pop motion-reduce:animate-none' : ''}`}
                    >
                      {counts[i] ? `×${counts[i]}` : <PiPlusBold size={14} />}
                    </span>
                  </button>
                ))}
              </div>

              {/* Süfrə: əşyalar düymədən uçub gəlir, üstünə basanda yeyilir */}
              <div ref={tableRef} className="relative z-10 flex-1 min-h-[260px] rounded-[28px] bg-gradient-to-br from-brand-purple to-brand-pink">
                <div className="absolute inset-0 rounded-[28px] overflow-hidden pointer-events-none">
                  <div className="absolute w-[220px] h-[220px] bg-white/10 rounded-full -top-20 -right-10 animate-blob motion-reduce:animate-none" />
                  <div className="absolute w-[150px] h-[150px] bg-white/10 rounded-full -bottom-12 -left-8 animate-blob motion-reduce:animate-none" style={{ animationDelay: '-5s' }} />
                  <div className="absolute inset-x-0 bottom-0 h-5 bg-night/30" />
                </div>
                {table.every((x) => !x) && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white px-5 pointer-events-none">
                    <div aria-hidden="true" className="text-[2.6rem] animate-bounce motion-reduce:animate-none">
                      👆
                    </div>
                    <p className="font-display font-bold text-[1.15rem]">{t('menu.empty')}</p>
                  </div>
                )}
                <div aria-hidden="true" className="absolute inset-x-2 sm:inset-x-5 top-3 bottom-4 grid grid-cols-7 grid-rows-4">
                  {table.map(
                    (x, slot) =>
                      x && (
                        <Thing key={x.id} thing={x} slot={slot} onLand={() => shake(tableRef.current, 3)} onEat={() => eat(slot, x.id)} nom={t('menu.nom')} />
                      ),
                  )}
                </div>
              </div>
            </div>

            {/* Çek: kağız həmişə ağdır (tünd rejimdə də) */}
            <div ref={receiptRef} className="relative w-full max-w-[330px] mx-auto flex flex-col">
              {/* Printer */}
              <div className="relative z-10 -mx-2 h-9 rounded-xl bg-night flex items-center gap-2 px-4">
                <span className="w-2 h-2 rounded-full bg-brand-teal animate-pulse motion-reduce:animate-none" />
                <span className="flex-1 h-1.5 rounded-full bg-white/15" />
              </div>
              <div className="flex-1 -mt-3 -mx-5 px-5 pb-5 overflow-hidden">
              <div className={`h-full drop-shadow-soft ${printed ? 'animate-print motion-reduce:animate-none' : 'opacity-0'}`}>
              <div className="receipt relative h-full min-h-[390px] bg-white text-neutral-800 font-mono text-[0.88rem] px-6 pt-9 pb-9 flex flex-col">
                <div className="text-center border-b-2 border-dashed border-neutral-300 pb-3 mb-3">
                  <div className="font-display font-bold text-[1.25rem]">{business.name}</div>
                  <div className="text-neutral-500 text-[0.78rem]">{t('menu.receipt')}</div>
                </div>
                <ul className="flex flex-col gap-2">
                  {items.map((item, i) => (
                    <li key={item.title} className={`flex justify-between gap-3 transition-opacity ${counts[i] ? '' : 'opacity-35'}`}>
                      <span>
                        <b key={counts[i]} className={counts[i] ? 'inline-block animate-pop motion-reduce:animate-none' : ''}>{counts[i]}</b> × {item.title}
                      </span>
                      <span>{zero}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-baseline justify-between border-t-2 border-dashed border-neutral-300 mt-4 pt-3 font-bold">
                  <span>{t('menu.total')}</span>
                  <span key={total} className={`inline-block text-[1.7rem] leading-none ${total ? 'animate-pop motion-reduce:animate-none' : ''}`}>
                    {zero}
                  </span>
                </div>
                <p className="text-neutral-500 text-[0.76rem] mt-2">{t('menu.allIncluded')}</p>
                <p aria-live="polite" className="mt-auto pt-5 text-center font-body font-semibold text-[0.92rem] min-h-[4.6rem]">
                  <span key={joke} className="inline-block animate-pop motion-reduce:animate-none">
                    {joke}
                  </span>
                </p>
                {total > 0 && (
                  <button
                    type="button"
                    onClick={reset}
                    className="self-center inline-flex items-center gap-1.5 mt-1 font-body font-bold text-[0.8rem] text-neutral-500 hover:text-neutral-900"
                  >
                    <PiArrowCounterClockwiseBold size={14} /> {t('menu.reset')}
                  </button>
                )}
                {total >= STAMP_AT && (
                  <div className="absolute inset-x-0 top-[33%] flex justify-center pointer-events-none">
                    <span className="animate-stamp motion-reduce:animate-none -rotate-12 border-4 border-red-600 text-red-600 rounded-lg px-3 py-1 font-body font-black text-[1.45rem] tracking-widest opacity-80">
                      {t('menu.stamp')}
                    </span>
                  </div>
                )}
              </div>
              </div>
              </div>
              {confetti && (
                <div aria-hidden="true" className="absolute left-1/2 top-[42%] z-20 pointer-events-none">
                  {confetti.map((c) => (
                    <span
                      key={c.id}
                      className="absolute text-[1.5rem] animate-burst"
                      style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--turn': `${c.turn}deg` }}
                    >
                      {c.emoji}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

// Süfrədəki əşya: düymədən qövslə uçur, düşəndə sıxılıb-açılır; basanda yeyilir
function Thing({ thing, slot, onLand, onEat, nom }) {
  const ref = useRef(null)
  const landed = useRef(onLand)
  const [eaten, setEaten] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    const to = el.getBoundingClientRect()
    const dx = thing.from.left + thing.from.width / 2 - (to.left + to.width / 2)
    const dy = thing.from.top + thing.from.height / 3 - (to.top + to.height / 2)
    const flight = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(1.2)`, easing: 'ease-out' },
        { transform: `translate(${dx * 0.6}px, ${dy - 55}px) scale(1.5) rotate(160deg)`, offset: 0.35, easing: 'ease-in' },
        { transform: 'translate(0, 0) rotate(360deg)', offset: 0.75 },
        { transform: 'translate(0, 8px) scale(1.3, 0.65) rotate(360deg)', offset: 0.83 },
        { transform: 'translate(0, -10px) scale(0.92, 1.1) rotate(360deg)', offset: 0.92 },
        { transform: 'translate(0, 0) rotate(360deg)' },
      ],
      { duration: 750 },
    )
    const id = setTimeout(() => landed.current(), 590)
    return () => {
      clearTimeout(id)
      flight.cancel()
    }
  }, [thing])

  useEffect(() => {
    if (!eaten) return
    const id = setTimeout(onEat, 550)
    return () => clearTimeout(id)
    // yalnız yeyiləndə bir dəfə işləyir
  }, [eaten]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span
      ref={ref}
      onClick={() => setEaten(true)}
      className="relative flex items-center justify-center cursor-pointer select-none"
      style={{ gridColumn: (slot % COLS) + 1, gridRow: Math.floor(slot / COLS) + 1 }}
    >
      <span className={eaten ? 'animate-eat' : 'transition-transform hover:scale-125'}>
        <span className="block animate-bob motion-reduce:animate-none" style={{ animationDelay: `-${(thing.id % 7) * 0.4}s` }}>
          <span className="block text-[2.1rem] sm:text-[2.8rem] leading-none drop-shadow-soft" style={{ transform: `rotate(${thing.tilt}deg)` }}>
            {thing.emoji}
          </span>
        </span>
      </span>
      {eaten && <span className="absolute top-0 font-display font-bold text-white text-[1rem] whitespace-nowrap pointer-events-none animate-float-up">{nom}</span>}
    </span>
  )
}
