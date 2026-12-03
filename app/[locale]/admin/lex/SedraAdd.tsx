'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { POS_LABEL } from '@/lib/lex'
import {
  searchSedraIn, promoteSedra, promoteSedraMany, sedraLexemeUrl, SEDRA_SEARCH_LANGS,
  type SedraCandidate, type SedraSearchLang,
} from '@/lib/lexSedra'
import { Syr, ui } from './components'

// Sözlük → Maddeler: SEDRA aday havuzundan arayıp taslak maddeye geçirme (013b)
export function SedraAdd({ locale, canWrite }: { locale: string; canWrite: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [lang, setLang] = useState<SedraSearchLang>('auto')
  const [terms, setTerms] = useState<string[]>([])
  const [rows, setRows] = useState<SedraCandidate[]>([])
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<number | 'many' | null>(null)
  const [pos, setPos] = useState<Record<number, string>>({})
  const [picked, setPicked] = useState<number[]>([])
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  async function search(e?: React.FormEvent) {
    e?.preventDefault()
    if (!q.trim()) return
    setLoading(true); setError(''); setMsg('')
    const r = await searchSedraIn(q, lang, 50)
    setLoading(false)
    setSearched(true)
    setRows(r.rows)
    setTerms(r.terms)
    setPicked([])
    if (r.error) setError(r.error)
  }

  async function promote(c: SedraCandidate) {
    setBusy(c.sedra_id); setError(''); setMsg('')
    const r = await promoteSedra(c.sedra_id, c.pos ? null : pos[c.sedra_id])
    setBusy(null)
    if (r.error || !r.id) { setError(r.error || 'Madde açılamadı.'); return }
    router.push(`/${locale}/admin/lex/madde/${r.id}`)
  }

  async function promoteMany() {
    const ids = picked.slice(0, 200)
    if (!ids.length) return
    setBusy('many'); setError(''); setMsg('')
    const r = await promoteSedraMany(ids)
    setBusy(null)
    if (r.error) { setError(r.error); return }
    const made = r.rows.filter((x) => x.created).length
    const had = r.rows.filter((x) => !x.created && x.lexeme_id).length
    const failed = r.rows.filter((x) => x.error)
    setMsg(`${made} madde açıldı${had ? `, ${had} zaten açıktı` : ''}${failed.length ? `, ${failed.length} hata` : ''}.`)
    if (failed.length) setError(failed.map((x) => `${x.sedra_id}: ${x.error}`).join(' · '))
    const byId = new Map(r.rows.map((x) => [x.sedra_id, x.lexeme_id]))
    setRows((rs) => rs.map((c) => (byId.get(c.sedra_id) ? { ...c, lexeme_id: byId.get(c.sedra_id) ?? null } : c)))
    setPicked([])
  }

  const selectable = rows.filter((c) => !c.lexeme_id && c.pos)
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return (
    <section className="card" style={{ ...ui.card, borderColor: open ? 'var(--color-accent)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h2 style={{ ...ui.h2, margin: 0 }}>SEDRA&apos;dan ekle</h2>
        <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
          Aday havuzundan seçilen kelime taslak madde olur (kök, İngilizce anlamlar, biçimler). Türkçe anlam, ses ve denetim ekipte.
        </span>
        <button type="button" className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }} onClick={() => setOpen((o) => !o)}>
          {open ? 'Kapat' : 'Aç'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: '1rem' }}>
          <form onSubmit={search} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <select className="input" style={{ flex: '0 0 auto', minWidth: 170 }} value={lang}
              aria-label="Arama dili" onChange={(e) => { setLang(e.target.value as SedraSearchLang); setTerms([]) }}>
              {SEDRA_SEARCH_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
            <input
              className="input"
              style={{ flex: '1 1 320px' }}
              placeholder={lang === 'auto' ? 'Süryanice (harekeli/harekesiz, baştan eşleşir) ya da İngilizce anlam'
                : lang === 'fr' ? 'Fransızca anlam (SEDRA: Costaz)' : lang === 'tr' ? 'Türkçe kelime' : 'Almanca kelime'}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button className="btn btn-primary" type="submit" disabled={loading || !q.trim()}>{loading ? 'Aranıyor…' : 'Ara'}</button>
          </form>

          {(lang === 'tr' || lang === 'de') && (
            <p style={{ ...note, marginTop: '0.5rem' }}>
              {terms.length
                ? <>Yapay zekânın önerdiği İngilizce karşılıklarla arandı: <strong>{terms.join(', ')}</strong>. Doğru adayı SEDRA anlamlarına bakarak seçin; çeviri kaydedilmez.</>
                : 'Kelime yapay zekâyla İngilizce karşılıklara çevrilir, arama onlarla yapılır. Çeviri kaynak değildir, kaydedilmez.'}
            </p>
          )}
          {error && <p style={{ color: 'var(--color-danger)', fontSize: '0.85rem' }}>{error}</p>}
          {msg && <p style={{ color: 'var(--color-success)', fontSize: '0.85rem' }}>{msg}</p>}

          {rows.length > 0 && (
            <>
              {canWrite && selectable.length > 0 && (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', margin: '0.75rem 0', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm btn-ghost"
                    onClick={() => setPicked(picked.length === selectable.length ? [] : selectable.map((c) => c.sedra_id))}>
                    {picked.length === selectable.length ? 'Seçimi kaldır' : 'Türü belli olanları seç'}
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" disabled={!picked.length || busy !== null} onClick={promoteMany}>
                    {busy === 'many' ? 'Geçiriliyor…' : `Seçilen ${picked.length} adayı maddeye geçir`}
                  </button>
                </div>
              )}
              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr>
                      <th style={ui.th}></th>
                      <th style={ui.th}>Aday</th>
                      <th style={ui.th}>Tür</th>
                      <th style={ui.th}>Kök</th>
                      <th style={ui.th}>İngilizce anlamlar</th>
                      <th style={ui.th}>Biçim</th>
                      <th style={ui.th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.sedra_id}>
                        <td style={ui.td}>
                          {canWrite && !c.lexeme_id && c.pos && (
                            <input type="checkbox" checked={picked.includes(c.sedra_id)} onChange={() => toggle(c.sedra_id)} />
                          )}
                        </td>
                        <td style={ui.td}>
                          <Syr>{c.syriac_vocalized || c.syriac}</Syr>
                          {!c.syriac_vocalized && <div style={note}>harekesiz</div>}
                          <div style={note}>
                            <a href={sedraLexemeUrl(c.sedra_id)} target="_blank" rel="noreferrer">SEDRA {c.sedra_id}</a>
                            {c.is_kthobonoyo && ' · kthobonoyo'}
                          </div>
                        </td>
                        <td style={ui.td}>
                          {c.pos ? POS_LABEL[c.pos] ?? c.pos : (
                            canWrite && !c.lexeme_id ? (
                              <select className="input" style={{ minWidth: 120 }} value={pos[c.sedra_id] ?? ''}
                                onChange={(e) => setPos((p) => ({ ...p, [c.sedra_id]: e.target.value }))}>
                                <option value="">Tür seçin</option>
                                {Object.entries(POS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            ) : '—'
                          )}
                          {(c.category && (!c.pos || c.category !== c.pos)) && <div style={note}>SEDRA: {c.category}</div>}
                        </td>
                        <td style={ui.td}>{c.root ? <Syr size="1rem">{c.root}</Syr> : '—'}</td>
                        <td style={{ ...ui.td, maxWidth: 320 }}>
                          {c.glosses.length ? c.glosses.slice(0, 4).join('; ') + (c.glosses.length > 4 ? ` (+${c.glosses.length - 4})` : '') : <span style={note}>İngilizce anlam yok</span>}
                          {c.other_glosses && c.other_glosses.length > 0 && (
                            <div style={note}>FR: {c.other_glosses.slice(0, 4).join('; ')}{c.other_glosses.length > 4 ? ` (+${c.other_glosses.length - 4})` : ''}</div>
                          )}
                          {c.via && <div style={note}>↳ “{c.via}” ile bulundu</div>}
                        </td>
                        <td style={ui.td}>
                          {c.word_count}
                          {c.east_count > 0 && <div style={note}>Doğu harekeli {c.east_count}</div>}
                        </td>
                        <td style={ui.td}>
                          {c.lexeme_id ? (
                            <Link href={`/${locale}/admin/lex/madde/${c.lexeme_id}`} className="btn btn-sm btn-ghost">Madde açık →</Link>
                          ) : canWrite ? (
                            <button type="button" className="btn btn-sm btn-primary"
                              disabled={busy !== null || (!c.pos && !pos[c.sedra_id])}
                              onClick={() => promote(c)}>
                              {busy === c.sedra_id ? 'Geçiriliyor…' : 'Maddeye geçir'}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p style={{ ...note, marginTop: '0.5rem' }}>
                Kaynak: Sedra, ed. George A. Kiraz ve James Bennett, Beth Mardutho (CC BY-NC 4.0). Geçirilen kayıt taslaktır; denetlenmeden yayımlanamaz.
              </p>
            </>
          )}
          {searched && !loading && rows.length === 0 && !error && (
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Aday bulunamadı.</p>
          )}
        </div>
      )}
    </section>
  )
}

const note: React.CSSProperties = { fontSize: '0.72rem', color: 'var(--color-text-muted)' }
