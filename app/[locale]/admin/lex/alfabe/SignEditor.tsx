'use client'

import { useCallback, useEffect, useState } from 'react'
import { lexDb, type Status } from '@/lib/lex'
import {
  signError, positionForms, displayGlyph, codePoints, unicodeNameOf, fetchPairs, fetchSyllables,
  POSITION_LABEL, SCRIPT_KIND_LABEL, SIGN_KIND_ONE,
  type ScriptSign, type SignPair, type Syllable, type Tradition, type ScriptKind,
} from '@/lib/lexAlphabet'
import { sertoFont, estrangeloFont } from '@/lib/syriacFonts'
import { Field, ui } from '../components'
import { StatusControl } from '../ogren/shared'
import { MediaPanel } from '../Media'
import { Attestations } from './Attestations'
import { StrokePanel } from './StrokePanel'

export type SourceOption = { id: string; label: string }

const TEXT_FIELDS = [
  'name_syr_west', 'name_syr_east', 'name_latin_west', 'name_latin_east',
  'translit_west', 'translit_east', 'sound_west', 'sound_east', 'note', 'locus', 'source_note',
] as const
type TextField = typeof TEXT_FIELDS[number]
type Form = Record<TextField, string> & {
  numeric_value: string; vocalization: '' | Tradition; source_work_id: string
}

function toForm(s: ScriptSign): Form {
  const f = {} as Form
  for (const k of TEXT_FIELDS) f[k] = s[k] ?? ''
  f.numeric_value = s.numeric_value?.toString() ?? ''
  f.vocalization = s.vocalization ?? ''
  f.source_work_id = s.source_work_id ?? ''
  return f
}

const SCRIPTS: { key: ScriptKind; cls: string }[] = [
  { key: 'serto', cls: sertoFont.className },
  { key: 'estrangelo', cls: estrangeloFont.className },
]

export function SignEditor({ sign, role, canPublish, sources, allSigns, onChanged }: {
  sign: ScriptSign
  role: string | null
  canPublish: boolean
  sources: SourceOption[]
  allSigns: ScriptSign[]
  onChanged: () => Promise<unknown> | void
}) {
  const [form, setForm] = useState<Form>(() => toForm(sign))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const canWrite = !!role
  const locked = !canPublish && (sign.status === 'reviewed' || sign.status === 'published')
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const isLetterish = sign.kind === 'letter' || sign.kind === 'ligature'

  async function save() {
    setError(''); setMsg('')
    const num = form.numeric_value.trim()
    if (num && !/^[0-9]+$/.test(num)) { setError('Sayı değeri tam sayı olmalı.'); return }
    const row: Record<string, unknown> = {}
    for (const k of TEXT_FIELDS) row[k] = form[k].trim() || null
    row.source_work_id = form.source_work_id || null
    if (sign.kind === 'letter') row.numeric_value = num ? Number(num) : null
    if (sign.kind === 'vowel') row.vocalization = form.vocalization || null
    setBusy(true)
    const { error: e, count } = await lexDb().from('script_sign').update(row, { count: 'exact' }).eq('id', sign.id)
    setBusy(false)
    if (e || !count) { setError(e ? signError(e) : 'Kaydedilemedi (yetki yok).'); return }
    setMsg('Kaydedildi.')
    await onChanged()
  }

  async function changeStatus(status: Status) {
    setError(''); setMsg(''); setBusy(true)
    const { error: e, count } = await lexDb().from('script_sign').update({ status }, { count: 'exact' }).eq('id', sign.id)
    setBusy(false)
    if (e || !count) { setError(e ? signError(e) : 'Durum değiştirilemedi (yetki yok).'); return }
    await onChanged()
  }

  const noSource = !sign.source_work_id && !sign.source_note
  const uname = unicodeNameOf(sign.glyph)

  return (
    <>
      <section className="card" style={ui.card}>
        <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {SCRIPTS.map((s) => (
            <div key={s.key} style={{ textAlign: 'center' }}>
              <div dir="rtl" lang="syr" className={s.cls} style={{ fontSize: '3.6rem', lineHeight: 1.3 }}>{displayGlyph(sign)}</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{SCRIPT_KIND_LABEL[s.key]}</div>
            </div>
          ))}
          <div style={{ fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            <strong style={{ textTransform: 'capitalize' }}>{SIGN_KIND_ONE[sign.kind]} · {sign.seq}. sırada</strong>
            <span style={{ color: 'var(--color-text-muted)' }}>{codePoints(sign.glyph)}{uname ? ` · ${uname}` : ''}</span>
            {sign.kind === 'letter' && (
              <span style={{ color: 'var(--color-text-muted)' }}>
                {sign.joining === 'right' ? 'Yalnız sağa bağlanır (tek + sonda biçimi)' : 'İki yana bağlanır (dört biçim)'}
              </span>
            )}
            <span style={{ color: 'var(--color-text-muted)' }}>Giren: {sign.origin === 'ai' ? 'AI (taslak aktarım)' : sign.origin === 'import' ? 'aktarım' : 'insan'}</span>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <StatusControl status={sign.status} canEdit={canPublish} busy={busy} onChange={changeStatus} />
          </div>
        </div>
        {noSource && (
          <p style={{ margin: '0.6rem 0 0', fontSize: '0.8rem', color: 'var(--color-warning, #b45309)' }}>
            Kaynak yok: eser ya da kaynak notu girilmeden yayımlanmamalı.
          </p>
        )}

        {isLetterish && (
          <table style={{ borderCollapse: 'collapse', marginTop: '0.75rem' }}>
            <thead>
              <tr>
                <th style={ui.th}></th>
                {positionForms(sign.glyph, sign.kind === 'letter' ? sign.joining : 'dual').map((p) => (
                  <th key={p.pos} style={{ ...ui.th, textAlign: 'center' }}>{POSITION_LABEL[p.pos]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SCRIPTS.map((s) => (
                <tr key={s.key}>
                  <td style={{ ...ui.td, fontSize: '0.8rem' }}>{SCRIPT_KIND_LABEL[s.key]}</td>
                  {positionForms(sign.glyph, sign.kind === 'letter' ? sign.joining : 'dual').map((p) => (
                    <td key={p.pos} style={{ ...ui.td, textAlign: 'center', minWidth: 64 }}>
                      <span dir="rtl" lang="syr" className={s.cls} style={{ fontSize: '2.2rem', lineHeight: 1.4 }}>{p.text}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card" style={ui.card}>
        <h2 style={ui.h2}>Gösterilen ad, okunuş ve ses</h2>
        <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
          Ekranda ve derste görünen değerler. Kaynaklı değer için aşağıdaki &quot;Kaynaklardaki değerler&quot; bölümünü kullanın;
          orada &quot;Kullan&quot; denen değer buraya kendiliğinden yazılır.
        </p>
        {locked && <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 0 }}>İncelenmiş/yayımlanmış kaydı yalnız editör değiştirir.</p>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          {(['west', 'east'] as Tradition[]).map((t) => (
            <div key={t} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <strong style={{ fontSize: '0.85rem' }}>{t === 'west' ? 'Batı (Serto)' : 'Doğu'}</strong>
              <Field label="Ad (Süryanice)">
                <input className="input" dir="rtl" lang="syr" style={ui.syrInput} disabled={!canWrite || locked}
                  value={form[`name_syr_${t}`]} onChange={(e) => set(`name_syr_${t}`, e.target.value)} />
              </Field>
              <Field label={t === 'west' ? 'Ad (okunuş, ör. Olaf)' : 'Ad (okunuş, ör. Ālap)'}>
                <input className="input" disabled={!canWrite || locked}
                  value={form[`name_latin_${t}`]} onChange={(e) => set(`name_latin_${t}`, e.target.value)} />
              </Field>
              {sign.kind !== 'point' && sign.kind !== 'ligature' && (
                <Field label="Hece işareti (tek işaret, ör. b / a)">
                  <input className="input" disabled={!canWrite || locked}
                    value={form[`translit_${t}`]} onChange={(e) => set(`translit_${t}`, e.target.value)} />
                </Field>
              )}
              <Field label="Ses değeri (IPA ya da kısa açıklama)">
                <input className="input" disabled={!canWrite || locked}
                  value={form[`sound_${t}`]} onChange={(e) => set(`sound_${t}`, e.target.value)} />
              </Field>
            </div>
          ))}
        </div>
        <div style={{ ...ui.grid, marginTop: '0.75rem' }}>
          {sign.kind === 'letter' && (
            <Field label="Sayı değeri">
              <input className="input" inputMode="numeric" disabled={!canWrite || locked}
                value={form.numeric_value} onChange={(e) => set('numeric_value', e.target.value)} />
            </Field>
          )}
          {sign.kind === 'vowel' && (
            <Field label="Gelenek">
              <select className="input" disabled={!canWrite || locked} value={form.vocalization}
                onChange={(e) => set('vocalization', e.target.value)}>
                <option value="">İkisinde de</option>
                <option value="west">Batı</option>
                <option value="east">Doğu</option>
              </select>
            </Field>
          )}
        </div>
        <div style={{ marginTop: '0.75rem' }}>
          <Field label="Öğrenciye kısa not">
            <textarea className="input" rows={2} disabled={!canWrite || locked}
              value={form.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
        </div>

        <h3 style={{ fontSize: '0.95rem', margin: '1rem 0 0.5rem' }}>Kaynak</h3>
        <div style={ui.grid}>
          <Field label="Eser">
            <select className="input" disabled={!canWrite || locked} value={form.source_work_id}
              onChange={(e) => set('source_work_id', e.target.value)}>
              <option value="">—</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Yer (sayfa, §, slayt)">
            <input className="input" disabled={!canWrite || locked} placeholder="ör. s. 12 · §3"
              value={form.locus} onChange={(e) => set('locus', e.target.value)} />
          </Field>
        </div>
        <div style={{ marginTop: '0.5rem' }}>
          <Field label="Kaynak notu (hangi değer nereden; ör. ad: …, sayı: …)">
            <textarea className="input" rows={2} disabled={!canWrite || locked}
              value={form.source_note} onChange={(e) => set('source_note', e.target.value)} />
          </Field>
        </div>

        {error && <p style={{ color: 'var(--color-danger)', margin: '0.6rem 0 0' }}>{error}</p>}
        {msg && <p style={{ color: 'var(--color-success)', margin: '0.6rem 0 0' }}>{msg}</p>}
        {canWrite && !locked && (
          <div style={{ marginTop: '0.75rem' }}>
            <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
          </div>
        )}
      </section>

      <Attestations sign={sign} sources={sources} canWrite={canWrite && !locked} onApplied={onChanged} />

      {isLetterish && <StrokePanel sign={sign} role={role} canPublish={canPublish} />}

      <section className="card" style={ui.card}>
        <MediaPanel target={{ field: 'script_sign_id', id: sign.id }} role={role} title="Ses (Batı/Doğu ayrı kayıt)" />
      </section>

      <Pairs sign={sign} allSigns={allSigns} canWrite={canWrite && !locked} />

      {(sign.kind === 'letter' || sign.kind === 'vowel') && <Syllables sign={sign} />}
    </>
  )
}

function Pairs({ sign, allSigns, canWrite }: { sign: ScriptSign; allSigns: ScriptSign[]; canWrite: boolean }) {
  const [rows, setRows] = useState<SignPair[] | null>(null)
  const [other, setOther] = useState('')
  const [script, setScript] = useState<'' | ScriptKind>('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const apply = useCallback((r: { rows: SignPair[]; error: string }) => { if (r.error) setError(r.error); setRows(r.rows) }, [])
  useEffect(() => { fetchPairs(sign.id).then(apply) }, [sign.id, apply])
  const reload = () => fetchPairs(sign.id).then(apply)

  const byId = new Map(allSigns.map((s) => [s.id, s]))
  const otherOf = (p: SignPair) => byId.get(p.sign_a === sign.id ? p.sign_b : p.sign_a)
  const taken = new Set((rows ?? []).map((p) => (p.sign_a === sign.id ? p.sign_b : p.sign_a)))
  const candidates = allSigns.filter((s) => s.kind === sign.kind && s.id !== sign.id && !taken.has(s.id))

  async function add() {
    setError('')
    if (!other) { setError('Eş işareti seçin.'); return }
    const { error: e } = await lexDb().from('script_sign_pair').insert({
      sign_a: sign.id, sign_b: other, script: script || null, note: note.trim() || null,
    })
    if (e) { setError(signError(e)); return }
    setOther(''); setNote(''); setScript('')
    reload()
  }
  async function remove(p: SignPair) {
    setError('')
    const { error: e, count } = await lexDb().from('script_sign_pair').delete({ count: 'exact' })
      .eq('sign_a', p.sign_a).eq('sign_b', p.sign_b)
    if (e || !count) { setError(e ? signError(e) : 'Silinemedi (yetki yok).'); return }
    reload()
  }

  return (
    <section className="card" style={ui.card}>
      <h2 style={ui.h2}>Benzer işaretler</h2>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Alıştırmalarda yanlış şıklar önce bu eşlerden seçilir (ör. ܕ / ܪ).
      </p>
      {rows === null ? <span>Yükleniyor…</span> : rows.length === 0 ? (
        <p style={{ fontSize: '0.85rem', margin: 0 }}>Eş yok.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          {rows.map((p) => {
            const o = otherOf(p)
            return (
              <div key={p.sign_a + p.sign_b} style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                <span dir="rtl" lang="syr" className={sertoFont.className} style={{ fontSize: '1.8rem' }}>{o ? displayGlyph(o) : '?'}</span>
                <span style={{ fontSize: '0.85rem' }}>{o?.name_latin_west ?? o?.name_latin_east ?? ''}</span>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                  {p.script ? SCRIPT_KIND_LABEL[p.script] : 'iki yazıda'}{p.note ? ` · ${p.note}` : ''}
                </span>
                {canWrite && <button className="btn btn-sm btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => remove(p)}>Kaldır</button>}
              </div>
            )
          })}
        </div>
      )}
      {canWrite && (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end', marginTop: '0.75rem' }}>
          <Field label="Eş">
            <select className={`input ${sertoFont.className}`} value={other} onChange={(e) => setOther(e.target.value)} style={{ minWidth: 120 }}>
              <option value="">—</option>
              {candidates.map((s) => <option key={s.id} value={s.id}>{displayGlyph(s)} {s.name_latin_west ?? s.name_latin_east ?? `#${s.seq}`}</option>)}
            </select>
          </Field>
          <Field label="Yazı">
            <select className="input" value={script} onChange={(e) => setScript(e.target.value as '' | ScriptKind)}>
              <option value="">İkisinde de</option>
              <option value="serto">Serto</option>
              <option value="estrangelo">Estrangelo</option>
            </select>
          </Field>
          <Field label="Not (ör. nokta üstte / altta)">
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button className="btn btn-secondary" onClick={add}>Eşle</button>
        </div>
      )}
      {error && <p style={{ color: 'var(--color-danger)', margin: '0.5rem 0 0' }}>{error}</p>}
    </section>
  )
}

function Syllables({ sign }: { sign: ScriptSign }) {
  const [voc, setVoc] = useState<Tradition>(sign.vocalization ?? 'west')
  const [rows, setRows] = useState<Syllable[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    fetchSyllables(voc, sign.kind === 'letter' ? [sign.id] : null).then((r) => {
      setError(r.error)
      setRows(sign.kind === 'vowel' ? r.rows.filter((x) => x.vowel_id === sign.id) : r.rows)
    })
  }, [voc, sign.id, sign.kind])

  return (
    <section className="card" style={ui.card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <h2 style={{ ...ui.h2, margin: 0 }}>Hece tablosu önizlemesi</h2>
        <select className="input" style={{ width: 'auto', marginLeft: 'auto' }} value={voc} onChange={(e) => setVoc(e.target.value as Tradition)}>
          <option value="west">Batı</option>
          <option value="east">Doğu</option>
        </select>
      </div>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
        Harf × hareke birleşimi (lex.syllables). Soluk olanlar yayımlanmamış işaretlerden; ziyaretçi görmez.
      </p>
      {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}
      {rows === null ? <span>Yükleniyor…</span> : rows.length === 0 ? (
        <p style={{ fontSize: '0.85rem', margin: 0 }}>
          {sign.kind === 'letter' ? 'Bu gelenekte hareke yok. Önce hareke ekleyin.' : 'Bu harekeyle birleşecek harf yok ya da hareke bu gelenekte değil.'}
        </p>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {rows.map((r) => (
            <div key={r.letter_id + r.vowel_id} style={{ textAlign: 'center', opacity: r.published ? 1 : 0.5, minWidth: 48 }}>
              <div dir="rtl" lang="syr" className={sertoFont.className} style={{ fontSize: '1.9rem', lineHeight: 1.5 }}>{r.glyph}</div>
              <div style={{ fontSize: '0.75rem' }}>{r.translit ?? '—'}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
