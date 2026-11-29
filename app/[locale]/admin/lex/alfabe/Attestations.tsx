'use client'

import { useCallback, useEffect, useState } from 'react'
import { lexDb } from '@/lib/lex'
import {
  fetchAttestations, fieldsForKind, fieldNeedsTradition, signError,
  ATT_FIELD_LABEL, FORM_SCRIPT_LABEL,
  type Attestation, type AttField, type ScriptSign, type Tradition,
} from '@/lib/lexAlphabet'
import { Field, ui } from '../components'
import type { SourceOption } from './SignEditor'

const TRAD_LABEL: Record<Tradition, string> = { west: 'Batı', east: 'Doğu' }
const EMPTY = { field: 'name_latin' as AttField, tradition: 'west' as '' | Tradition, script: '', value: '', source_work_id: '', locus: '', note: '' }

// Kaynaklardaki değerler: her satır bir kaynağın tanıklığı. Aynı alan için birden
// çok kaynak ve yazım türevi durur; "Kullan" denen değer işaretin gösterimine yazılır.
export function Attestations({ sign, sources, canWrite, onApplied }: {
  sign: ScriptSign; sources: SourceOption[]; canWrite: boolean; onApplied: () => Promise<unknown> | void
}) {
  const [rows, setRows] = useState<Attestation[] | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const apply = useCallback((r: { rows: Attestation[]; error: string }) => { if (r.error) setError(r.error); setRows(r.rows) }, [])
  useEffect(() => { fetchAttestations(sign.id).then(apply) }, [sign.id, apply])
  const reload = () => fetchAttestations(sign.id).then(apply)

  const fields = fieldsForKind(sign.kind)
  const srcLabel = new Map(sources.map((s) => [s.id, s.label]))
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function add(preferred: boolean) {
    setError('')
    if (form.field !== 'form' && !form.value.trim()) { setError('Değer girin.'); return }
    if (!form.source_work_id && !form.note.trim()) { setError('Eser seçin ya da notta kaynağı yazın.'); return }
    setBusy(true)
    const { error: e } = await lexDb().from('script_sign_attestation').insert({
      sign_id: sign.id, field: form.field,
      tradition: fieldNeedsTradition(form.field) ? form.tradition || null : null,
      script: form.field === 'form' ? form.script || null : null,
      value: form.value.trim() || null, source_work_id: form.source_work_id || null,
      locus: form.locus.trim() || null, note: form.note.trim() || null,
      is_preferred: preferred && form.field !== 'form',
    })
    setBusy(false)
    if (e) { setError(signError(e)); return }
    setForm((f) => ({ ...EMPTY, field: f.field, tradition: f.tradition, source_work_id: f.source_work_id, locus: '' }))
    await reload()
    if (preferred) await onApplied()
  }

  async function prefer(a: Attestation) {
    setError(''); setBusy(true)
    const { error: e, count } = await lexDb().from('script_sign_attestation')
      .update({ is_preferred: true }, { count: 'exact' }).eq('id', a.id)
    setBusy(false)
    if (e || !count) { setError(e ? signError(e) : 'Değiştirilemedi (yetki yok).'); return }
    await reload()
    await onApplied()
  }

  async function remove(a: Attestation) {
    setError('')
    const { error: e, count } = await lexDb().from('script_sign_attestation').delete({ count: 'exact' }).eq('id', a.id)
    if (e || !count) { setError(e ? signError(e) : 'Silinemedi (yetki yok).'); return }
    reload()
  }

  const groups = fields.map((f) => ({ f, list: (rows ?? []).filter((r) => r.field === f) })).filter((g) => g.list.length)

  return (
    <section className="card" style={ui.card}>
      <h2 style={ui.h2}>Kaynaklardaki değerler</h2>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Her satır bir kaynağın verdiği değerdir; yazım türevleri yan yana durur. ★ işaretli değer ekranda ve derste gösterilir.
        Yeni kaynak geldiğinde değer eklenir, gerekirse tercih değiştirilir; eski tanık silinmez.
      </p>
      {rows === null ? <span>Yükleniyor…</span> : groups.length === 0 ? (
        <p style={{ fontSize: '0.85rem', margin: 0 }}>Henüz kaynak değeri yok.</p>
      ) : groups.map((g) => (
        <div key={g.f} style={{ marginBottom: '0.6rem' }}>
          <strong style={{ fontSize: '0.85rem' }}>{ATT_FIELD_LABEL[g.f]}</strong>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.2rem' }}>
            <tbody>
              {g.list.map((a) => (
                <tr key={a.id}>
                  <td style={{ ...ui.td, width: 22, color: 'var(--color-accent, #b8860b)' }}>{a.is_preferred ? '★' : ''}</td>
                  <td style={{ ...ui.td, fontSize: '0.75rem', color: 'var(--color-text-muted)', width: 70 }}>
                    {a.tradition ? TRAD_LABEL[a.tradition] : a.script ? FORM_SCRIPT_LABEL[a.script] : ''}
                  </td>
                  <td style={ui.td}>
                    {a.field === 'name_syr'
                      ? <span dir="rtl" lang="syr" style={{ fontSize: '1.3rem' }}>{a.value}</span>
                      : <span>{a.value ?? (a.region_id || a.page_id ? 'sayfa görselinde' : '—')}</span>}
                  </td>
                  <td style={{ ...ui.td, fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                    {[a.source_work_id ? srcLabel.get(a.source_work_id) ?? 'eser' : null, a.locus, a.note].filter(Boolean).join(' · ')}
                    {a.origin === 'ai' && <span title="Claude'un aktarımı; denetlenmeli"> · AI aktarımı</span>}
                  </td>
                  <td style={{ ...ui.td, whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {canWrite && !a.is_preferred && a.field !== 'form' && (
                      <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => prefer(a)}>Kullan</button>
                    )}
                    {canWrite && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => remove(a)}>Kaldır</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {canWrite && (
        <div style={{ borderTop: '1px dashed var(--color-border)', marginTop: '0.6rem', paddingTop: '0.6rem' }}>
          <div style={ui.grid}>
            <Field label="Alan">
              <select className="input" value={form.field} onChange={(e) => set('field', e.target.value)}>
                {fields.map((f) => <option key={f} value={f}>{ATT_FIELD_LABEL[f]}</option>)}
              </select>
            </Field>
            {fieldNeedsTradition(form.field) && (
              <Field label="Gelenek">
                <select className="input" value={form.tradition} onChange={(e) => set('tradition', e.target.value)}>
                  <option value="west">Batı</option>
                  <option value="east">Doğu</option>
                </select>
              </Field>
            )}
            {form.field === 'form' && (
              <Field label="Yazı türü">
                <select className="input" value={form.script} onChange={(e) => set('script', e.target.value)}>
                  <option value="">—</option>
                  {Object.entries(FORM_SCRIPT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            )}
            <Field label={form.field === 'form' ? 'Açıklama (ör. el yazmasındaki biçim)' : 'Değer'}>
              <input className="input" dir={form.field === 'name_syr' ? 'rtl' : undefined}
                lang={form.field === 'name_syr' ? 'syr' : undefined}
                style={form.field === 'name_syr' ? ui.syrInput : undefined}
                value={form.value} onChange={(e) => set('value', e.target.value)} />
            </Field>
            <Field label="Eser">
              <select className="input" value={form.source_work_id} onChange={(e) => set('source_work_id', e.target.value)}>
                <option value="">—</option>
                {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Yer (sayfa, §, slayt)">
              <input className="input" value={form.locus} onChange={(e) => set('locus', e.target.value)} />
            </Field>
            <Field label="Not / eser yoksa kaynak">
              <input className="input" placeholder="ör. Kadir Doğru, ders bilgisi" value={form.note} onChange={(e) => set('note', e.target.value)} />
            </Field>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
            <button className="btn btn-secondary" disabled={busy} onClick={() => add(false)}>Tanık ekle</button>
            {form.field !== 'form' && (
              <button className="btn btn-primary" disabled={busy} onClick={() => add(true)}>Ekle ve kullan</button>
            )}
          </div>
        </div>
      )}
      {error && <p style={{ color: 'var(--color-danger)', margin: '0.5rem 0 0' }}>{error}</p>}
    </section>
  )
}
