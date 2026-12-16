import { useCallback, useEffect, useRef, useState } from 'react'
import {
  PiPlusBold,
  PiPencilSimpleBold,
  PiTrashBold,
  PiArrowUpBold,
  PiArrowDownBold,
  PiArrowLeftBold,
  PiEyeBold,
  PiEyeSlashBold,
  PiUploadSimpleBold,
  PiLinkBold,
  PiImagesBold,
  PiCalculatorBold,
  PiXBold,
} from 'react-icons/pi'
import { assetUrl } from '../../lib/api.js'
import {
  useAdminApi,
  card,
  Button,
  ConfirmButton,
  Label,
  TextInput,
  Select,
  Checkbox,
  ErrorBox,
  LocalizedField,
  emptyLocalized,
  Spinner,
  Empty,
} from './ui.jsx'

const MAX_UPLOAD = 10 * 1024 * 1024

export default function AdminSlides() {
  const request = useAdminApi()
  const [slides, setSlides] = useState(null)
  const [seconds, setSeconds] = useState(null)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(null) // null | 'new' | slayd
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    request('/admin/slides')
      .then((d) => {
        setSlides(d.slides)
        setSeconds(d.seconds)
      })
      .catch(setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(load, [load])

  if (editing)
    return (
      <SlideForm
        slide={editing === 'new' ? null : editing}
        onDone={() => {
          setEditing(null)
          load()
        }}
      />
    )

  // Bir slaydı yuxarı/aşağı aparır: bütün sıranı serverə göndəririk.
  const move = async (index, delta) => {
    const ids = slides.map((s) => s.id)
    const target = index + delta
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setBusy(true)
    try {
      setSlides((await request('/admin/slides/order', { method: 'PUT', body: { ids } })).slides)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (slide) => {
    try {
      await request(`/admin/slides/${slide.id}`, { method: 'PATCH', body: { active: !slide.active } })
      load()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-inkdim">Ana səhifədəki "Nələr var?" slayderi. Sıra buradakı kimidir; gizlədilən slayd saytda görünmür.</p>
        <Button variant="primary" onClick={() => setEditing('new')} className="shrink-0">
          <PiPlusBold size={16} /> Yeni slayd
        </Button>
      </div>
      {seconds !== null && <SlideSpeed seconds={seconds} onSaved={setSeconds} />}
      <ErrorBox error={error} />
      {slides === null ? (
        <Spinner />
      ) : slides.length === 0 ? (
        <Empty>Slayd yoxdur — slayder saytda gizlənir. "Yeni slayd" ilə əlavə et.</Empty>
      ) : (
        slides.map((s, i) => (
          <div key={s.id} className={`${card} flex flex-col sm:flex-row sm:items-center gap-4 ${s.active ? '' : 'opacity-60'}`}>
            <div className="flex items-center gap-4 flex-1 min-w-0">
              <span className="w-7 text-center font-display font-bold text-inkdim">{i + 1}</span>
              <img
                src={assetUrl(s.imageUrl)}
                alt=""
                className={`w-20 h-24 shrink-0 rounded-xl bg-night ${s.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
              />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-[1.1rem] truncate">{s.title.az}</h3>
                <p className="text-[0.85rem] text-inkdim line-clamp-2">{s.desc.az}</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5 text-[0.75rem] font-bold">
                  {['en', 'ru'].map((l) => (
                    <span key={l} className={`px-2 py-0.5 rounded-full ${s.title[l] ? 'bg-brand-teal-soft text-brand-teal-deep' : 'bg-ink/5 text-inkdim'}`}>
                      {l.toUpperCase()} {s.title[l] ? '✓' : '—'}
                    </span>
                  ))}
                  {s.hasDetails && (
                    <span className="px-2 py-0.5 rounded-full bg-brand-orange-soft text-brand-orange-deep">ətraflı səhifə ✓</span>
                  )}
                  {s.photos?.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-teal-soft text-brand-teal-deep">
                      <PiImagesBold size={12} /> +{s.photos.length} şəkil
                    </span>
                  )}
                  {s.calculator && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-yellow-soft text-ink">
                      <PiCalculatorBold size={12} /> hesablayıcı
                    </span>
                  )}
                  {s.link && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-purple-soft text-brand-purple-deep">
                      <PiLinkBold size={12} /> {s.link}
                    </span>
                  )}
                  {!s.active && <span className="px-2 py-0.5 rounded-full bg-ink text-bg">gizli</span>}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Yuxarı">
                <PiArrowUpBold size={16} />
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || i === slides.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı">
                <PiArrowDownBold size={16} />
              </Button>
              <Button size="sm" onClick={() => toggleActive(s)}>
                {s.active ? <PiEyeSlashBold size={15} /> : <PiEyeBold size={15} />} {s.active ? 'Gizlət' : 'Göstər'}
              </Button>
              <Button size="sm" onClick={() => setEditing(s)}>
                <PiPencilSimpleBold size={15} /> Redaktə
              </Button>
              <ConfirmButton
                question="Slayd silinəcək."
                onConfirm={async () => {
                  try {
                    await request(`/admin/slides/${s.id}`, { method: 'DELETE' })
                    load()
                  } catch (err) {
                    setError(err)
                  }
                }}
              >
                <PiTrashBold size={15} /> Sil
              </ConfirmButton>
            </div>
          </div>
        ))
      )}
    </div>
  )
}

function SlideForm({ slide, onDone }) {
  const request = useAdminApi()
  const fileInput = useRef(null)
  const [form, setForm] = useState(() => ({
    imageId: null, // yalnız yeni şəkil yüklənəndə dolur (redaktədə köhnə şəkil qalır)
    fit: slide?.fit ?? 'cover',
    title: { ...emptyLocalized(), ...slide?.title },
    desc: { ...emptyLocalized(), ...slide?.desc },
    body: { ...emptyLocalized(), ...slide?.body },
    link: slide?.link ?? '',
    calculator: slide?.calculator ?? false,
    photos: slide?.photos ?? [], // [{ id, url }] — "Ətraflı" səhifəsinin əlavə şəkilləri
    active: slide?.active ?? true,
  }))
  const [preview, setPreview] = useState(slide ? assetUrl(slide.imageUrl) : null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))

  const upload = async (file) => {
    if (!file) return
    setError(null)
    if (file.size > MAX_UPLOAD) return setError({ code: 'IMAGE_TOO_LARGE', message: 'Fayl çox böyükdür (ən çox 10 MB).' })
    setUploading(true)
    try {
      const { image } = await request('/admin/images', { method: 'POST', body: file })
      setForm((f) => ({ ...f, imageId: image.id }))
      setPreview(assetUrl(image.url))
    } catch (err) {
      setError(err)
    } finally {
      setUploading(false)
      fileInput.current.value = ''
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!slide && !form.imageId) return setError({ code: 'VALIDATION', message: 'Şəkil yüklə.' })
    setSaving(true)
    setError(null)
    try {
      const { imageId, photos, ...rest } = form
      const body = {
        ...rest,
        link: form.link.trim() || null,
        photoIds: photos.map((p) => p.id),
        ...(imageId ? { imageId } : {}),
      }
      await request(slide ? `/admin/slides/${slide.id}` : '/admin/slides', { method: slide ? 'PATCH' : 'POST', body })
      onDone()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className={`${card} flex flex-col gap-5 max-w-[860px]`}>
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onDone}>
          <PiArrowLeftBold size={15} /> Geri
        </Button>
        <h2 className="font-display font-bold text-[1.3rem]">{slide ? 'Slaydı redaktə et' : 'Yeni slayd'}</h2>
      </div>

      <div className="grid md:grid-cols-[220px_1fr] gap-6">
        <div className="flex flex-col gap-3">
          <div className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-night flex items-center justify-center">
            {preview ? (
              <img src={preview} alt="" className={`w-full h-full ${form.fit === 'contain' ? 'object-contain' : 'object-cover'}`} />
            ) : (
              <span className="text-white/60 text-[0.85rem] font-semibold px-4 text-center">Şəkil seçilməyib</span>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files[0])} />
          <Button loading={uploading} onClick={() => fileInput.current.click()}>
            <PiUploadSimpleBold size={16} /> {preview ? 'Şəkli əvəz et' : 'Şəkil yüklə'}
          </Button>
          <p className="text-[0.78rem] text-inkdim">
            İstənilən şəkil olar (10 MB-a qədər) — avtomatik kiçildilir. Şaquli şəkillər daha yaxşı görünür.
          </p>
          <div>
            <Label htmlFor="s-fit">Şəkil necə yerləşsin</Label>
            <Select id="s-fit" value={form.fit} onChange={(e) => set('fit')(e.target.value)}>
              <option value="cover">Doldur (kənarları kəsilə bilər)</option>
              <option value="contain">Tam göstər (yazılı posterlər üçün)</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <LocalizedField label="Başlıq" required maxLength={80} value={form.title} onChange={set('title')} error={error?.fields?.['title.az']} />
          <LocalizedField label="Mətn" multiline maxLength={300} value={form.desc} onChange={set('desc')} />
          <div>
            <LocalizedField
              label='"Ətraflı" səhifəsinin mətni'
              multiline
              maxLength={5000}
              value={form.body}
              onChange={set('body')}
            />
            <p className="text-[0.78rem] text-inkdim mt-1">
              "Ətraflı bax" düyməsi hər slaydda var və bu slaydın öz səhifəsini açır (şəkil, başlıq, mətn və bu yazı). Abzasları boş sətirlə ayır.
            </p>
          </div>
          <div>
            <Label htmlFor="s-link" hint="istəyə görə">
              Əlavə link
            </Label>
            <TextInput
              id="s-link"
              value={form.link}
              onChange={(e) => set('link')(e.target.value)}
              placeholder="/arena, /#menu və ya https://…"
              error={error?.fields?.link}
            />
            <p className="text-[0.78rem] text-inkdim mt-1">Slaydın ətraflı səhifəsində əlavə düymə kimi görünür.</p>
          </div>
          <div>
            <Checkbox checked={form.calculator} onChange={set('calculator')}>
              "Ətraflı" səhifəsinin altında Leaf Room hesablayıcısını göstər
            </Checkbox>
            <p className="text-[0.78rem] text-inkdim mt-1 pl-8">Qiymətlər "Qiymətlər" bölməsindəki kino otağı qiymətlərindən götürülür.</p>
          </div>
          <Checkbox checked={form.active} onChange={set('active')}>
            Saytda göstər
          </Checkbox>
        </div>
      </div>

      <PhotoGallery photos={form.photos} onChange={set('photos')} onError={setError} />

      <ErrorBox error={error} />
      <div className="flex gap-2.5">
        <Button type="submit" variant="primary" loading={saving} disabled={uploading}>
          Yadda saxla
        </Button>
        <Button onClick={onDone}>Ləğv et</Button>
      </div>
    </form>
  )
}

// "Ətraflı" səhifəsinin əlavə şəkilləri: bir neçəsini birdən yükləmək, sıranı dəyişmək, çıxarmaq.
// Dəyişikliklər "Yadda saxla" basılanda serverə gedir.
function PhotoGallery({ photos, onChange, onError }) {
  const request = useAdminApi()
  const input = useRef(null)
  const [uploading, setUploading] = useState(0)

  const upload = async (files) => {
    const list = [...files]
    input.current.value = ''
    if (!list.length) return
    onError(null)
    const tooLarge = list.filter((f) => f.size > MAX_UPLOAD)
    if (tooLarge.length) onError({ code: 'IMAGE_TOO_LARGE', message: `${tooLarge.length} fayl çox böyükdür (ən çox 10 MB) — onlar yüklənmədi.` })
    const ok = list.filter((f) => f.size <= MAX_UPLOAD)
    setUploading(ok.length)
    const added = []
    for (const file of ok) {
      try {
        const { image } = await request('/admin/images', { method: 'POST', body: file })
        added.push({ id: image.id, url: image.url })
      } catch (err) {
        onError(err)
      }
      setUploading((n) => n - 1)
    }
    onChange([...photos, ...added])
  }

  const move = (index, delta) => {
    const next = [...photos]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    onChange(next)
  }

  return (
    <div className="flex flex-col gap-3 border-t border-ink/10 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-[1.05rem] flex items-center gap-2">
            <PiImagesBold size={18} className="text-primary" /> Əlavə şəkillər
          </h3>
          <p className="text-[0.82rem] text-inkdim">"Ətraflı bax" səhifəsinin yuxarısında əsas şəkillə birlikdə slayder kimi görünür (əsas şəkil birinci). Ana səhifədəki slayderdə görünmür.</p>
        </div>
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
        <Button loading={uploading > 0} onClick={() => input.current.click()} disabled={photos.length >= 30}>
          <PiUploadSimpleBold size={16} /> Şəkil əlavə et
        </Button>
      </div>
      {photos.length === 0 && !uploading ? (
        <p className="text-[0.85rem] text-inkdim bg-ink/[0.03] rounded-xl px-4 py-3">Hələ əlavə şəkil yoxdur. Bir neçəsini birdən seçə bilərsən.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {photos.map((p, i) => (
            <div key={p.id} className="relative group aspect-[4/3] rounded-xl overflow-hidden bg-night">
              <img src={assetUrl(p.url)} alt="" className="w-full h-full object-cover" />
              <span className="absolute top-1.5 left-1.5 text-[0.72rem] font-bold bg-black/60 text-white rounded-full px-2 py-0.5">{i + 1}</span>
              <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 p-1.5 bg-gradient-to-t from-black/70 to-transparent">
                <span className="flex gap-1">
                  <IconBtn label="Sola" disabled={i === 0} onClick={() => move(i, -1)}>
                    <PiArrowLeftBold size={13} />
                  </IconBtn>
                  <IconBtn label="Sağa" disabled={i === photos.length - 1} onClick={() => move(i, 1)}>
                    <PiArrowLeftBold size={13} className="rotate-180" />
                  </IconBtn>
                </span>
                <IconBtn label="Çıxar" danger onClick={() => onChange(photos.filter((x) => x.id !== p.id))}>
                  <PiXBold size={13} />
                </IconBtn>
              </div>
            </div>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <div key={`u${i}`} className="aspect-[4/3] rounded-xl bg-ink/5 animate-pulse" />
          ))}
        </div>
      )}
    </div>
  )
}

function IconBtn({ label, danger, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`w-7 h-7 rounded-full flex items-center justify-center bg-white/90 text-ink disabled:opacity-30 transition-colors ${
        danger ? 'hover:bg-brand-pink hover:text-white' : 'hover:bg-primary hover:text-white'
      }`}
      {...props}
    >
      {children}
    </button>
  )
}

// Slaydlar neçə saniyədən bir dəyişsin
function SlideSpeed({ seconds, onSaved }) {
  const request = useAdminApi()
  const [value, setValue] = useState(String(seconds))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const number = Number(value)
  const valid = number >= 1 && number <= 60

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onSaved((await request('/admin/slides/settings', { method: 'PUT', body: { seconds: number } })).seconds)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className={`${card} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-[260px]">
          <Label htmlFor="slide-seconds" hint="1–60 saniyə">
            Slayd neçə saniyədən bir dəyişsin?
          </Label>
          <TextInput id="slide-seconds" type="number" min={1} max={60} step={0.5} value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <Button type="submit" variant="dark" loading={busy} disabled={!valid || number === seconds}>
          {number === seconds ? 'Yadda saxlanıb' : 'Yadda saxla'}
        </Button>
      </div>
      <ErrorBox error={error} />
    </form>
  )
}
