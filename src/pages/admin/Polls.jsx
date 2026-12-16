import { useCallback, useEffect, useState } from 'react'
import { PiPlusBold, PiTrashBold, PiXBold, PiClockBold } from 'react-icons/pi'
import {
  useAdminApi,
  card,
  Button,
  ConfirmButton,
  Label,
  TextInput,
  LocalizedField,
  emptyLocalized,
  toLocalInput,
  fromLocalInput,
  formatDateTime,
  ErrorBox,
  Spinner,
  Empty,
  Checkbox,
} from './ui.jsx'

const MAX_OPTIONS = 8
const DAY = 24 * 60 * 60 * 1000
// Müddət üçün hazır düymələr; "custom" — tarixi özü seçir, null — müddətsiz
const DURATIONS = [
  { key: '1d', label: '1 gün', ms: DAY },
  { key: '3d', label: '3 gün', ms: 3 * DAY },
  { key: '7d', label: '1 həftə', ms: 7 * DAY },
  { key: '30d', label: '1 ay', ms: 30 * DAY },
  { key: 'custom', label: 'Tarix seç' },
  { key: 'none', label: 'Müddətsiz' },
]

let nextKey = 0
const newOption = () => ({ key: nextKey++, label: emptyLocalized() })
const emptyForm = () => ({
  question: emptyLocalized(),
  options: [newOption(), newOption()],
  duration: '7d',
  endsAt: toLocalInput(new Date(Date.now() + 7 * DAY).toISOString()),
  multiple: false,
  maxChoices: 2,
  allowChange: false,
})

// Seçilmiş müddət → ISO tarix və ya null
function endDate(duration, custom) {
  if (duration === 'none') return null
  if (duration === 'custom') return custom ? fromLocalInput(custom) : null
  return new Date(Date.now() + DURATIONS.find((d) => d.key === duration).ms).toISOString()
}

export default function AdminPolls() {
  const request = useAdminApi()
  const [polls, setPolls] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formKey, setFormKey] = useState(0) // yaradandan sonra forma (dil düymələri də) sıfırlanır
  const [saving, setSaving] = useState(false)
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))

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

  const maxChoices = form.multiple ? Math.min(Number(form.maxChoices) || 2, form.options.length) : 1

  const create = async (e) => {
    e.preventDefault()
    setSaving(true)
    const ok = await run(() =>
      request('/admin/polls', {
        method: 'POST',
        body: {
          question: form.question,
          options: form.options.map((o) => o.label),
          endsAt: endDate(form.duration, form.endsAt),
          maxChoices,
          allowChange: form.allowChange,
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
        Aktiv səsvermə saytda pəncərə kimi açılır. Yalnız hesabı olanlar səs verə bilər. Yaradandan sonra sual, variantlar və seçim növü dəyişmir;
        müddəti və səsi dəyişmək icazəsini isə istənilən vaxt dəyişmək olar.
      </p>

      <form key={formKey} onSubmit={create} className={`${card} flex flex-col gap-5`}>
        <LocalizedField label="Sual" required maxLength={160} value={form.question} onChange={set('question')} />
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
        <div>
          <Button size="sm" disabled={form.options.length >= MAX_OPTIONS} onClick={() => setForm((f) => ({ ...f, options: [...f.options, newOption()] }))}>
            <PiPlusBold size={14} /> Variant əlavə et
          </Button>
        </div>

        {/* Seçim növü */}
        <fieldset className="flex flex-col gap-2.5">
          <legend className="text-[0.85rem] font-bold mb-1.5">Seçim növü</legend>
          <Segmented
            value={form.multiple ? 'multi' : 'single'}
            onChange={(v) => set('multiple')(v === 'multi')}
            options={[
              { value: 'single', label: 'Tək seçim — 1 cavab' },
              { value: 'multi', label: 'Çox seçim — bir neçə cavab' },
            ]}
          />
          {form.multiple && (
            <div className="flex flex-wrap items-center gap-2 text-[0.9rem] font-semibold">
              Ən çox
              <input
                type="number"
                min={2}
                max={form.options.length}
                value={form.maxChoices}
                onChange={(e) => set('maxChoices')(e.target.value)}
                aria-label="Ən çox neçə cavab seçilə bilər"
                className="w-20 bg-bg border-2 border-ink/10 rounded-xl px-3 py-1.5 outline-none focus:border-primary"
              />
              cavab seçmək olar <span className="text-inkdim font-medium">({form.options.length} variantdan)</span>
            </div>
          )}
        </fieldset>

        {/* Müddət */}
        <fieldset className="flex flex-col gap-2.5">
          <legend className="text-[0.85rem] font-bold mb-1.5">Səsvermə nə qədər davam etsin?</legend>
          <Segmented value={form.duration} onChange={set('duration')} options={DURATIONS.map((d) => ({ value: d.key, label: d.label }))} />
          {form.duration === 'custom' && (
            <div className="max-w-[260px]">
              <Label htmlFor="poll-end">Bitmə vaxtı</Label>
              <TextInput id="poll-end" type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt')(e.target.value)} required />
            </div>
          )}
        </fieldset>

        <Checkbox checked={form.allowChange} onChange={set('allowChange')}>
          Səs verən sonra səsini dəyişə bilsin
        </Checkbox>

        <div>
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
        polls.map((p) => <PollCard key={p.id} poll={p} run={run} request={request} />)
      )}
    </div>
  )
}

function PollCard({ poll: p, run, request }) {
  const [editingEnd, setEditingEnd] = useState(false)
  const [end, setEnd] = useState(() => toLocalInput(p.endsAt ?? new Date(Date.now() + 7 * DAY).toISOString()))
  const patch = (body) => run(() => request(`/admin/polls/${p.id}`, { method: 'PATCH', body }))

  return (
    <div className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-[1.1rem] break-words">{p.question.az}</h3>
          <p className="text-[0.85rem] text-inkdim">
            <b className={p.open ? 'text-brand-teal-deep' : ''}>{p.open ? 'Gedir' : p.active ? 'Bitib' : 'Söndürülüb'}</b> · {p.voters} nəfər səs verib ·{' '}
            {p.maxChoices > 1 ? `çox seçim (ən çox ${p.maxChoices})` : 'tək seçim'}
          </p>
          <p className="text-[0.85rem] text-inkdim">
            {formatDateTime(p.createdAt)} — {p.endsAt ? formatDateTime(p.endsAt) : 'müddətsiz'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Checkbox checked={p.active} onChange={(active) => patch({ active })}>
            Aktiv
          </Checkbox>
          <ConfirmButton question="Səsvermə bütün səsləri ilə birlikdə silinəcək." onConfirm={() => run(() => request(`/admin/polls/${p.id}`, { method: 'DELETE' }))}>
            <PiTrashBold size={15} />
          </ConfirmButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 pb-4 border-b border-ink/5">
        <Checkbox checked={p.allowChange} onChange={(allowChange) => patch({ allowChange })}>
          Səsini dəyişə bilsin
        </Checkbox>
        {editingEnd ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              aria-label="Yeni bitmə vaxtı"
              className="bg-bg border-2 border-ink/10 rounded-xl px-3 py-1.5 outline-none focus:border-primary"
            />
            <Button
              size="sm"
              variant="dark"
              disabled={!end}
              onClick={async () => (await patch({ endsAt: fromLocalInput(end) })) && setEditingEnd(false)}
            >
              Saxla
            </Button>
            <Button size="sm" variant="ghost" onClick={async () => (await patch({ endsAt: null })) && setEditingEnd(false)}>
              Müddətsiz et
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditingEnd(false)}>
              Ləğv et
            </Button>
          </span>
        ) : (
          <Button size="sm" onClick={() => setEditingEnd(true)}>
            <PiClockBold size={14} /> Müddəti dəyiş
          </Button>
        )}
      </div>

      <ul className="flex flex-col gap-2.5">
        {p.options.map((o) => {
          const percent = p.voters ? Math.round((o.votes / p.voters) * 100) : 0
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
  )
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`px-3.5 py-2 rounded-full text-[0.85rem] font-bold border-2 transition-colors ${
            value === o.value ? 'bg-ink text-bg border-ink' : 'border-ink/10 text-inkdim hover:border-ink/30 hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
