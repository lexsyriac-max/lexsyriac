'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { lexDb, myLexRole } from '@/lib/lex'
import { fetchPassages, passageError, PASSAGE_KIND_LABEL, type Passage, type PassageKind } from '@/lib/lexPassage'
import { LexNav, NoRole, StatusBadge, Field, ui } from '../components'

type Row = Passage & { passage_line: { count: number }[] }

export default function PassagesPage() {
  const locale = useLocale()
  const router = useRouter()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [filter, setFilter] = useState<'' | PassageKind>('')
  const [form, setForm] = useState<{ kind: PassageKind; title_tr: string; level: string }>({ kind: 'dialogue', title_tr: '', level: 'A1' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const apply = useCallback((r: { rows: Row[]; error: string }) => {
    if (r.error) setError(r.error)
    setRows(r.rows)
  }, [])

  useEffect(() => {
    myLexRole().then(setRole)
    fetchPassages().then(apply)
  }, [apply])

  const shown = useMemo(() => (rows ?? []).filter((r) => !filter || r.kind === filter), [rows, filter])

  async function create() {
    setError('')
    if (!form.title_tr.trim()) { setError('Türkçe başlık gerekli.'); return }
    setBusy(true)
    const { data, error: e } = await lexDb().from('passage').insert({
      kind: form.kind, title_tr: form.title_tr.trim(), level: form.level.trim() || null, origin: 'human',
    }).select('id').single()
    setBusy(false)
    if (e) { setError(passageError(e)); return }
    router.push(`/${locale}/admin/lex/metin/${(data as { id: string }).id}`)
  }

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 960 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.5rem' }}>Metinler</h1>
      <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Diyaloglar (konuşma ekseni) ve okuma metinleri (Peşitta pasajı, ayin metni). Metin satır satır girilir:
        harekeli yazım, çeviri, ses. Her kelime sözlükteki maddeye bağlanır; öğrenci derste kelimeye dokununca o maddeye gider.
        Okuma metni kaynak eser ister; kaynaksız kurulan diyalogda kimin kurduğu yazılır.
      </p>
      {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}

      <div style={{ display: 'flex', gap: '0.3rem', marginBottom: '0.75rem' }}>
        {([['', 'Hepsi'], ['dialogue', 'Diyaloglar'], ['reading', 'Okuma metinleri']] as ['' | PassageKind, string][]).map(([k, label]) => (
          <button key={k} className={`btn btn-sm ${filter === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>

      <section className="card" style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {rows === null ? <p style={{ padding: '1rem' }}>Yükleniyor…</p> : shown.length === 0 ? (
          <p style={{ padding: '1rem', margin: 0, color: 'var(--color-text-muted)' }}>Henüz metin yok.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr>
                <th style={ui.th}>Başlık</th><th style={ui.th}>Tür</th><th style={ui.th}>Düzey</th>
                <th style={ui.th}>Satır</th><th style={ui.th}>Durum</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td style={ui.td}>
                    <Link href={`/${locale}/admin/lex/metin/${r.id}`} style={{ fontWeight: 600 }}>{r.title_tr}</Link>
                    {r.locus && <span style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}> · {r.locus}</span>}
                  </td>
                  <td style={{ ...ui.td, fontSize: '0.82rem' }}>{PASSAGE_KIND_LABEL[r.kind]}</td>
                  <td style={{ ...ui.td, fontSize: '0.82rem' }}>{r.level ?? '—'}</td>
                  <td style={{ ...ui.td, fontSize: '0.82rem' }}>{r.passage_line?.[0]?.count ?? 0}</td>
                  <td style={ui.td}><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {role && (
        <section className="card" style={ui.card}>
          <h2 style={ui.h2}>Yeni metin</h2>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ width: 170 }}>
              <Field label="Tür">
                <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PassageKind })}>
                  <option value="dialogue">Diyalog</option>
                  <option value="reading">Okuma metni</option>
                </select>
              </Field>
            </div>
            <div style={{ flex: '2 1 240px' }}>
              <Field label="Başlık (TR)">
                <input className="input" value={form.title_tr} placeholder={form.kind === 'dialogue' ? 'Selamlaşma' : 'Abun d-bašmayo (Mt 6:9–13)'}
                  onChange={(e) => setForm({ ...form, title_tr: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') create() }} />
              </Field>
            </div>
            <div style={{ width: 90 }}>
              <Field label="Düzey">
                <input className="input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} />
              </Field>
            </div>
            <button className="btn btn-primary" onClick={create} disabled={busy}>{busy ? 'Açılıyor…' : 'Oluştur'}</button>
          </div>
        </section>
      )}
    </main>
  )
}
