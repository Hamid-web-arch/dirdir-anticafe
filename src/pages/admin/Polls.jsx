import { useCallback, useEffect, useState } from 'react'
import { PiPlusBold, PiTrashBold, PiXBold } from 'react-icons/pi'
import {
  useAdminApi,
  card,
  Button,
  ConfirmButton,
  Label,
  TextInput,
  LocalizedField,
  emptyLocalized,
  fromLocalInput,
  formatDateTime,
  ErrorBox,
  Spinner,
  Empty,
  Checkbox,
} from './ui.jsx'

const MAX_OPTIONS = 8
let nextKey = 0
const newOption = () => ({ key: nextKey++, label: emptyLocalized() })
const emptyForm = () => ({ question: emptyLocalized(), options: [newOption(), newOption()], endsAt: '' })

export default function AdminPolls() {
  const request = useAdminApi()
  const [polls, setPolls] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formKey, setFormKey] = useState(0) // yaradandan sonra forma (dil düymələri də) sıfırlanır
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    request('/admin/polls')
      .then((d) => setPolls(d.polls))
      .catch(setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(load, [load])

  const run = async (action) => {
    setError(null)
    try {
      await action()
      load()
      return true
    } catch (err) {
      setError(err)
      return false
    }
  }

  const create = async (e) => {
    e.preventDefault()
    setSaving(true)
    const ok = await run(() =>
      request('/admin/polls', {
        method: 'POST',
        body: {
          question: form.question,
          options: form.options.map((o) => o.label),
          endsAt: form.endsAt ? fromLocalInput(form.endsAt) : null,
        },
      }),
    )
    setSaving(false)
    if (!ok) return
    setForm(emptyForm())
    setFormKey((k) => k + 1)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-inkdim">
        Aktiv səsvermə saytda pəncərə kimi açılır. Yalnız hesabı olanlar, hər səsvermədə bir dəfə səs verə bilər. Yaradandan sonra sual və variantlar
        dəyişmir.
      </p>

      <form key={formKey} onSubmit={create} className={`${card} flex flex-col gap-4`}>
        <LocalizedField label="Sual" required maxLength={160} value={form.question} onChange={(question) => setForm((f) => ({ ...f, question }))} />
        {form.options.map((o, i) => (
          <div key={o.key} className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <LocalizedField
                label={`Variant ${i + 1}`}
                required
                maxLength={80}
                value={o.label}
                onChange={(label) => setForm((f) => ({ ...f, options: f.options.map((x) => (x.key === o.key ? { ...x, label } : x)) }))}
              />
            </div>
            {form.options.length > 2 && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Variant ${i + 1} — çıxar`}
                className="mb-1.5"
                onClick={() => setForm((f) => ({ ...f, options: f.options.filter((x) => x.key !== o.key) }))}
              >
                <PiXBold size={15} />
              </Button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Button
            size="sm"
            disabled={form.options.length >= MAX_OPTIONS}
            onClick={() => setForm((f) => ({ ...f, options: [...f.options, newOption()] }))}
          >
            <PiPlusBold size={14} /> Variant əlavə et
          </Button>
          <div>
            <Label htmlFor="poll-end" hint="istəyə görə">
              Bitmə vaxtı
            </Label>
            <TextInput id="poll-end" type="datetime-local" value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} />
          </div>
          <Button type="submit" variant="primary" loading={saving}>
            Səsverməni başlat
          </Button>
        </div>
      </form>

      <ErrorBox error={error} />
      {polls === null ? (
        !error && <Spinner />
      ) : polls.length === 0 ? (
        <Empty>Hələ səsvermə yoxdur.</Empty>
      ) : (
        polls.map((p) => (
          <div key={p.id} className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-[1.1rem] break-words">{p.question.az}</h3>
                <p className="text-[0.85rem] text-inkdim">
                  <b className={p.open ? 'text-brand-teal-deep' : ''}>{p.open ? 'Gedir' : p.active ? 'Bitib' : 'Söndürülüb'}</b> · {p.total} səs ·{' '}
                  {formatDateTime(p.createdAt)}
                  {p.endsAt && ` — ${formatDateTime(p.endsAt)}`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Checkbox checked={p.active} onChange={(active) => run(() => request(`/admin/polls/${p.id}`, { method: 'PATCH', body: { active } }))}>
                  Aktiv
                </Checkbox>
                <ConfirmButton
                  question="Səsvermə bütün səsləri ilə birlikdə silinəcək."
                  onConfirm={() => run(() => request(`/admin/polls/${p.id}`, { method: 'DELETE' }))}
                >
                  <PiTrashBold size={15} />
                </ConfirmButton>
              </div>
            </div>
            <ul className="flex flex-col gap-2.5">
              {p.options.map((o) => {
                const percent = p.total ? Math.round((o.votes / p.total) * 100) : 0
                return (
                  <li key={o.id}>
                    <div className="flex justify-between gap-3 text-[0.9rem] font-semibold mb-1">
                      <span className="min-w-0 break-words">{o.label.az}</span>
                      <span className="whitespace-nowrap">
                        {o.votes} səs · {percent}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-ink/5 overflow-hidden">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
    </div>
  )
}
