'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { lexDb, myLexRole, POS_LABEL } from '@/lib/lex'
import { fetchTopics, flattenTopics, slugify, topicError, TOPIC_SLUG_RE, type TopicRow } from '@/lib/lexGrammar'
import { LexNav, NoRole, StatusBadge, Field, ui } from '../components'

const NBSP = String.fromCharCode(160)

export default function GrammarTopicsPage() {
  const locale = useLocale()
  const router = useRouter()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [rows, setRows] = useState<TopicRow[] | null>(null)
  const [pos, setPos] = useState('')
  const [form, setForm] = useState({ title: '', slug: '', slugTouched: false, parent_id: '', pos: '', level: 'A1' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    myLexRole().then(setRole)
    fetchTopics().then((r) => { if (r.error) setError(r.error); setRows(r.rows) })
  }, [])

  const tree = useMemo(() => flattenTopics(rows ?? []), [rows])
  const shown = useMemo(() => tree.filter((t) => !pos || (pos === '-' ? !t.pos : t.pos === pos)), [tree, pos])
  const slug = form.slugTouched ? form.slug : slugify(form.title)

  async function create() {
    setError('')
    if (!form.title.trim()) { setError('Türkçe başlık gerekli.'); return }
    if (!TOPIC_SLUG_RE.test(slug)) { setError('Kısa ad küçük harf ya da rakamla başlamalı; yalnız a–z, 0–9 ve - içerebilir.'); return }
    setBusy(true)
    const db = lexDb()
    const { data, error: e } = await db.from('grammar_topic').insert({
      slug, parent_id: form.parent_id || null, pos: form.pos || null, level: form.level.trim() || null, origin: 'human',
    }).select('id').single()
    if (e) { setBusy(false); setError(topicError(e)); return }
    const id = (data as { id: string }).id
    const { error: e2 } = await db.from('grammar_topic_text').insert({ topic_id: id, lang: 'tr', title: form.title.trim() })
    setBusy(false)
    if (e2) { setError('Konu açıldı, başlık yazılamadı: ' + topicError(e2)); return }
    router.push(`/${locale}/admin/lex/dilbilgisi/${id}`)
  }

  const posUsed = useMemo(() => [...new Set((rows ?? []).map((r) => r.pos).filter(Boolean) as string[])], [rows])

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 960 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.5rem' }}>Dilbilgisi konuları</h1>
      <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Sözcük türleri ve kurallar konu ağacı olarak tutulur (ör. Zamirler › Bitişik zamirler). Her konunun Türkçe ve İngilizce
        açıklaması olur; metin Kadir&apos;in ya da basılı kaynaktandır, kaynağı ve yeri yazılır. Konu çekim sınıfına, örnek cümleye,
        maddeye, işarete ve form özelliğine bağlanır; kelime sayfası bu bağlantılarla ilgili konuları gösterir.
      </p>
      {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}

      {posUsed.length > 0 && (
        <div style={{ display: 'flex', gap: '0.3rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
          {[['', 'Hepsi'], ...posUsed.map((p) => [p, POS_LABEL[p] ?? p]), ['-', 'Türsüz']].map(([k, label]) => (
            <button key={k} className={`btn btn-sm ${pos === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setPos(k)}>{label}</button>
          ))}
        </div>
      )}

      <section className="card" style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {rows === null ? <p style={{ padding: '1rem' }}>Yükleniyor…</p> : shown.length === 0 ? (
          <p style={{ padding: '1rem', margin: 0, color: 'var(--color-text-muted)' }}>Henüz konu yok.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr>
                <th style={ui.th}>Konu</th><th style={ui.th}>Tür</th><th style={ui.th}>Düzey</th>
                <th style={ui.th}>Dil</th><th style={ui.th}>Bağlantı</th><th style={ui.th}>Durum</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const langs = t.grammar_topic_text.filter((x) => x.body?.trim()).map((x) => x.lang.toUpperCase())
                return (
                  <tr key={t.id}>
                    <td style={ui.td}>
                      {!pos && NBSP.repeat(t.depth * 4)}{!pos && t.depth > 0 && '└ '}
                      <Link href={`/${locale}/admin/lex/dilbilgisi/${t.id}`} style={{ fontWeight: 600 }}>{t.title}</Link>
                      <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}> · {t.slug}</span>
                    </td>
                    <td style={{ ...ui.td, fontSize: '0.82rem' }}>{t.pos ? POS_LABEL[t.pos] ?? t.pos : '—'}</td>
                    <td style={{ ...ui.td, fontSize: '0.82rem' }}>{t.level ?? '—'}</td>
                    <td style={{ ...ui.td, fontSize: '0.78rem' }} title="Açıklama metni olan diller">{langs.join(' ') || '—'}</td>
                    <td style={{ ...ui.td, fontSize: '0.82rem' }}>{t.grammar_topic_link?.[0]?.count ?? 0}</td>
                    <td style={ui.td}><StatusBadge status={t.status} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>

      {role && (
        <section className="card" style={ui.card}>
          <h2 style={ui.h2}>Yeni konu</h2>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 220px' }}>
              <Field label="Başlık (TR)">
                <input className="input" value={form.title} placeholder="Bitişik zamirler"
                  onChange={(e) => setForm({ ...form, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') create() }} />
              </Field>
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <Field label="Kısa ad (adres)">
                <input className="input" value={slug} onChange={(e) => setForm({ ...form, slug: e.target.value, slugTouched: true })} />
              </Field>
            </div>
            <div style={{ flex: '1 1 180px' }}>
              <Field label="Üst konu">
                <select className="input" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
                  <option value="">— (kök)</option>
                  {tree.map((t) => <option key={t.id} value={t.id}>{NBSP.repeat(t.depth * 2)}{t.title}</option>)}
                </select>
              </Field>
            </div>
            <div style={{ width: 150 }}>
              <Field label="Sözcük türü">
                <select className="input" value={form.pos} onChange={(e) => setForm({ ...form, pos: e.target.value })}>
                  <option value="">—</option>
                  {Object.entries(POS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            </div>
            <div style={{ width: 80 }}>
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
