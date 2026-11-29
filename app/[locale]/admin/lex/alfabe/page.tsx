'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import { lexDb, myLexRole, reorder, moved, sourceLabel } from '@/lib/lex'
import {
  fetchSigns, signError, displayGlyph, UNICODE_MARKS, SIGN_KINDS, SIGN_KIND_LABEL, SIGN_KIND_ONE,
  type ScriptSign, type SignKind, type Tradition,
} from '@/lib/lexAlphabet'
import { sertoFont } from '@/lib/syriacFonts'
import { LexNav, NoRole, Field, StatusBadge, ui } from '../components'
import { MoveButtons, isEditor } from '../ogren/shared'
import { SignEditor, type SourceOption } from './SignEditor'

export default function AlphabetPage() {
  const locale = useLocale()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [signs, setSigns] = useState<ScriptSign[] | null>(null)
  const [sources, setSources] = useState<SourceOption[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [addKind, setAddKind] = useState<SignKind>('vowel')
  const [addGlyph, setAddGlyph] = useState('')
  const [addVoc, setAddVoc] = useState<'' | Tradition>('')

  const apply = useCallback((r: { rows: ScriptSign[]; error: string }) => {
    if (r.error) setError(r.error)
    setSigns(r.rows)
  }, [])

  useEffect(() => {
    myLexRole().then(setRole)
    fetchSigns().then((r) => {
      apply(r)
      // ?id=<işaret> ile açılınca (ör. dilbilgisi bağlantısından) o işaret seçili gelir
      const q = new URLSearchParams(window.location.search).get('id')
      if (q) setSelected(q)
    })
    lexDb().from('source_work').select('id,siglum,title').order('title')
      .then(({ data }) => setSources(((data ?? []) as { id: string; siglum: string | null; title: string }[])
        .map((s) => ({ id: s.id, label: sourceLabel(s) }))))
  }, [apply])

  const reload = () => fetchSigns().then(apply)

  const byKind = useMemo(() => {
    const m: Record<SignKind, ScriptSign[]> = { letter: [], vowel: [], point: [], ligature: [] }
    for (const s of signs ?? []) m[s.kind].push(s)
    for (const k of SIGN_KINDS) m[k].sort((a, b) => a.seq - b.seq)
    return m
  }, [signs])
  const used = useMemo(() => new Set((signs ?? []).map((s) => s.glyph)), [signs])
  const current = (signs ?? []).find((s) => s.id === selected) ?? null

  async function move(kind: SignKind, i: number, d: -1 | 1) {
    setError(''); setMsg(''); setBusy(true)
    const err = await reorder('script_sign', moved(byKind[kind], i, d).map((s) => s.id))
    setBusy(false)
    if (err) setError(err)
    reload()
  }

  async function add() {
    setError(''); setMsg('')
    const glyph = addGlyph.normalize('NFC').trim()
    if (!glyph) { setError('Karakter seçin ya da yazın.'); return }
    setBusy(true)
    const { data, error: e } = await lexDb().from('script_sign').insert({
      kind: addKind, glyph,
      vocalization: addKind === 'vowel' ? addVoc || null : null,
      origin: 'human',
      source_note: addKind === 'ligature' ? null : 'Karakter: Unicode 15.1',
    }).select('id').single()
    setBusy(false)
    if (e) { setError(signError(e)); return }
    setMsg('Eklendi.'); setAddGlyph('')
    await reload()
    setSelected((data as { id: string }).id)
  }

  const canWrite = !!role
  const freeMarks = UNICODE_MARKS.filter((m) => !used.has(m.glyph))

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 1200 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.5rem' }}>Alfabe</h1>
      <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Harf, hareke, nokta ve bitişik yazımlar. Sıra alfabe sırasıdır (tür içinde). Ad, okunuş, ses ve sayı değeri
        kaynağıyla girilir; kaynaksız değer yayımlanmamalı. Konum biçimlerini yazı tipi üretir.
      </p>
      {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}
      {msg && <p style={{ color: 'var(--color-success)' }}>{msg}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 420px) 1fr', gap: '1rem', alignItems: 'start' }}>
        <div>
          {signs === null ? <p>Yükleniyor…</p> : SIGN_KINDS.map((k) => (
            <section key={k} className="card" style={{ padding: 0, marginBottom: '0.75rem', overflow: 'hidden' }}>
              <h2 style={{ ...ui.h2, fontSize: '0.95rem', padding: '0.6rem 0.75rem', margin: 0, borderBottom: '1px solid var(--color-border)' }}>
                {SIGN_KIND_LABEL[k]} <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>({byKind[k].length})</span>
              </h2>
              {byKind[k].length === 0 ? (
                <p style={{ padding: '0.6rem 0.75rem', margin: 0, fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Henüz yok.</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    {byKind[k].map((s, i) => (
                      <tr key={s.id} onClick={() => { setSelected(s.id); setError(''); setMsg('') }}
                        style={{ cursor: 'pointer', background: s.id === selected ? 'var(--color-accent-light)' : undefined }}>
                        <td style={{ ...ui.td, width: 28, fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{s.seq}</td>
                        <td style={{ ...ui.td, width: 56, textAlign: 'center' }}>
                          <span dir="rtl" lang="syr" className={sertoFont.className} style={{ fontSize: '1.7rem', lineHeight: 1.4 }}>
                            {displayGlyph(s)}
                          </span>
                        </td>
                        <td style={{ ...ui.td, fontSize: '0.85rem' }}>
                          {s.name_latin_west || s.name_latin_east
                            ? <>{s.name_latin_west ?? '—'} <span style={{ color: 'var(--color-text-muted)' }}>/ {s.name_latin_east ?? '—'}</span></>
                            : <span style={{ color: 'var(--color-text-subtle)' }}>ad yok</span>}
                          {s.vocalization && <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}> · {s.vocalization === 'west' ? 'Batı' : 'Doğu'}</span>}
                        </td>
                        <td style={{ ...ui.td, width: 1 }}><StatusBadge status={s.status} /></td>
                        <td style={{ ...ui.td, width: 1, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                          {canWrite && <MoveButtons index={i} count={byKind[k].length} disabled={busy} onMove={(d) => move(k, i, d)} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))}

          {canWrite && signs !== null && (
            <section className="card" style={ui.card}>
              <h2 style={ui.h2}>İşaret ekle</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <Field label="Tür">
                  <select className="input" value={addKind} onChange={(e) => { setAddKind(e.target.value as SignKind); setAddGlyph('') }}>
                    <option value="vowel">Hareke</option>
                    <option value="point">Nokta / işaret</option>
                    <option value="ligature">Bitişik yazım</option>
                  </select>
                </Field>
                {addKind === 'ligature' ? (
                  <Field label="Harfler (2–3 harf, ör. ܠܐ)">
                    <input className="input" dir="rtl" lang="syr" style={ui.syrInput} value={addGlyph}
                      onChange={(e) => setAddGlyph(e.target.value)} />
                  </Field>
                ) : (
                  <Field label="Unicode karakteri (adıyla)">
                    <select className="input" value={addGlyph} onChange={(e) => setAddGlyph(e.target.value)}>
                      <option value="">— seçin —</option>
                      {freeMarks.map((m) => (
                        <option key={m.code} value={m.glyph}>{m.code} · {m.name} · {m.place}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {addKind === 'vowel' && (
                  <Field label="Gelenek">
                    <select className="input" value={addVoc} onChange={(e) => setAddVoc(e.target.value as '' | Tradition)}>
                      <option value="">İkisinde de</option>
                      <option value="west">Batı</option>
                      <option value="east">Doğu</option>
                    </select>
                  </Field>
                )}
                {addGlyph && addKind !== 'ligature' && (
                  <span dir="rtl" lang="syr" className={sertoFont.className} style={{ fontSize: '2.2rem' }}>{displayGlyph({ kind: addKind, glyph: addGlyph })}</span>
                )}
                <div>
                  <button className="btn btn-primary" onClick={add} disabled={busy}>{busy ? 'Ekleniyor…' : `${SIGN_KIND_ONE[addKind]} ekle`}</button>
                </div>
              </div>
            </section>
          )}
        </div>

        <div>
          {current ? (
            <SignEditor key={JSON.stringify(current)} sign={current} role={role ?? null} canPublish={isEditor(role)}
              sources={sources} allSigns={signs ?? []} onChanged={reload} />
          ) : (
            <section className="card" style={ui.card}>
              <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>Düzenlemek için soldan bir işaret seçin.</p>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
