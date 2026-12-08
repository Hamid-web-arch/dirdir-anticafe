import { useEffect, useState } from 'react'
import { PiCheckCircleFill, PiTextAaBold, PiArrowCounterClockwiseBold } from 'react-icons/pi'
import { FONTS, FONT_CHOICES, DEFAULT_FONTS, fontFamily, loadFonts, applyFonts } from '../../lib/fonts.js'
import { useAdminApi, card, Button, ErrorBox, Spinner } from './ui.jsx'

const ROLES = [
  { role: 'display', title: 'Başlıqlar', sample: 'Süfrəni yığ, hesabdan qorxma!' },
  { role: 'body', title: 'Adi yazılar', sample: 'Bütün günü əyləşsən belə, hər şey limitsizdir.' },
]

// Görünüş → saytın şriftləri: başlıq və mətn üçün ayrıca seçilir, "Yadda saxla" basanda bütün sayta tətbiq olunur
export default function FontPicker() {
  const request = useAdminApi()
  const [saved, setSaved] = useState(null)
  const [fonts, setFonts] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    loadFonts(Object.keys(FONTS)) // nümunələr öz şrifti ilə görünsün
    request('/admin/fonts')
      .then((d) => {
        setSaved(d.fonts)
        setFonts(d.fonts)
      })
      .catch(setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const same = (a, b) => a.display === b.display && a.body === b.body

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const d = await request('/admin/fonts', { method: 'PUT', body: fonts })
      setSaved(d.fonts)
      setFonts(d.fonts)
      applyFonts(d.fonts)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`${card} flex flex-col gap-4`}>
      <div>
        <h2 className="flex items-center gap-2 font-display font-bold text-[1.15rem]">
          <PiTextAaBold size={20} className="text-primary" /> Saytın şriftləri
        </h2>
        <p className="text-[0.85rem] text-inkdim mt-1">Bəyəndiyini seç və yadda saxla — bütün saytda dəyişəcək.</p>
      </div>
      <ErrorBox error={error} />
      {!fonts ? (
        !error && <Spinner />
      ) : (
        <>
          {ROLES.map(({ role, title, sample }) => (
            <fieldset key={role}>
              <legend className="font-bold text-[0.9rem] mb-2">{title}</legend>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {FONT_CHOICES[role].map((key) => (
                  <label
                    key={key}
                    className={`relative rounded-2xl border-2 p-3.5 cursor-pointer transition-colors focus-within:ring-4 focus-within:ring-primary/20 ${
                      fonts[role] === key ? 'border-primary bg-brand-orange-soft' : 'border-ink/10 hover:border-ink/30'
                    }`}
                  >
                    <input type="radio" name={`font-${role}`} checked={fonts[role] === key} onChange={() => setFonts((f) => ({ ...f, [role]: key }))} className="sr-only" />
                    <span
                      className={`block leading-snug ${role === 'display' ? 'text-[1.25rem] font-bold' : 'text-[0.95rem]'}`}
                      style={{ fontFamily: fontFamily(key) }}
                    >
                      {sample}
                    </span>
                    <span className="block text-[0.76rem] text-inkdim mt-1.5">
                      <b>{FONTS[key].name}</b> · {FONTS[key].note}
                    </span>
                    {fonts[role] === key && <PiCheckCircleFill size={20} className="absolute top-2 right-2 text-primary" />}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          <div className="rounded-2xl bg-bg border border-ink/10 p-5">
            <span className="text-[0.72rem] font-bold uppercase text-inkdim">Saytda belə görünəcək</span>
            <p className="text-[1.7rem] font-bold leading-tight mt-2" style={{ fontFamily: fontFamily(fonts.display) }}>
              1 saat 4 manat — limitsiz və çox rahat
            </p>
            <p className="text-inkdim mt-2" style={{ fontFamily: fontFamily(fonts.body) }}>
              Çay, kofe, şirniyyat və stolüstü oyunlar saat haqqına daxildir. Dostlarını götür, gəl!
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={busy} disabled={same(fonts, saved)} onClick={save}>
              Yadda saxla
            </Button>
            {!same(fonts, DEFAULT_FONTS) && (
              <Button variant="ghost" disabled={busy} onClick={() => setFonts(DEFAULT_FONTS)}>
                <PiArrowCounterClockwiseBold size={16} /> Standart şriftlər
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
