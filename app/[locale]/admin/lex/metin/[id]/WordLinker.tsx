'use client'

import { useEffect, useState } from 'react'
import { POS_LABEL, cellLabel, isSyriac, type CellKey } from '@/lib/lex'
import {
  linkCandidates, linkSuggestions, linkWord, linkSameInPassage, glossText, wordState, WORD_STATE_STYLE,
  type PassageWord, type LexCandidate, type FormCandidate, type LinkSuggestion, type WordLink,
} from '@/lib/lexPassage'
import { sertoFont } from '@/lib/syriacFonts'
import { StatusBadge, ui } from '../../components'

type Cands = { forms: FormCandidate[]; lexemes: LexCandidate[]; error: string }

const syrCls = sertoFont.className
const S = ({ t, size = '1.3rem' }: { t: string; size?: string }) => (
  <span dir="rtl" lang="syr" className={syrCls} style={{ fontSize: size, lineHeight: 1.6, unicodeBidi: 'isolate' }}>{t}</span>
)
const muted: React.CSSProperties = { fontSize: '0.78rem', color: 'var(--color-text-muted)' }

function senseOptions(l: LexCandidate | null) {
  return [...(l?.sense ?? [])].sort((a, b) => a.sense_no - b.sense_no)
}

// Bir metin kelimesini sözlükteki maddeye (gerekirse forma ve anlama) bağlar.
// Adaylar: iskeleti aynı formlar ve maddeler; öneriler: başka metinlerde aynı yazılışın bağlantısı.
export function WordLinker({ word, lineIds, canWrite, locale, onClose, onRun }: {
  word: PassageWord
  lineIds: string[]
  canWrite: boolean
  locale: string
  onClose: () => void
  onRun: (p: PromiseLike<string>, ok?: string) => Promise<void>
}) {
  const [term, setTerm] = useState(word.surface_skeleton)
  const [exact, setExact] = useState(true)
  const [cands, setCands] = useState<Cands | null>(null)
  const [sugs, setSugs] = useState<LinkSuggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [applyAll, setApplyAll] = useState(true)
  const [note, setNote] = useState(word.note ?? '')
  const [pick, setPick] = useState<Record<string, string>>({})

  useEffect(() => {
    let alive = true
    Promise.all([linkCandidates(word.surface_skeleton, true), linkSuggestions(word.surface_skeleton, word.id)])
      .then(([c, s]) => { if (alive) { setCands(c); setSugs(s); setLoading(false) } })
    return () => { alive = false }
  }, [word.id, word.surface_skeleton])

  async function search(t = term, ex = exact) {
    setLoading(true)
    setCands(await linkCandidates(t, ex))
    setLoading(false)
  }

  function link(l: WordLink, label: string) {
    const trimmed = note.trim() || null
    return onRun((async () => {
      const err = await linkWord(word.id, l, trimmed)
      if (err) return err
      if (applyAll && l.lexeme_id) {
        const r = await linkSameInPassage(lineIds, word.surface_skeleton, l)
        if (r.error) return 'Bu kelime bağlandı; öbürleri bağlanamadı: ' + r.error
      }
      return ''
    })(), `Bağlandı: ${label}`)
  }
  function unlink() {
    return onRun(linkWord(word.id, { lexeme_id: null, word_form_id: null, sense_id: null }), 'Bağlantı kaldırıldı.')
  }
  function saveNote() {
    return onRun(linkWord(word.id, { lexeme_id: word.lexeme_id, word_form_id: word.word_form_id, sense_id: word.sense_id }, note.trim() || null), 'Not kaydedildi.')
  }

  const st = WORD_STATE_STYLE[wordState(word)]
  const lemmaOf = (l: { lemma_west: string | null; lemma_east: string | null; lemma_skeleton: string } | null) =>
    l ? l.lemma_west || l.lemma_east || l.lemma_skeleton : ''
  const morph = (f: { verb_form: string | null; person: string | null; number: string | null; gender: string | null; state: string | null }) =>
    cellLabel(f as unknown as CellKey)
  const senseSelect = (key: string, l: LexCandidate | null) => {
    const ss = senseOptions(l)
    if (ss.length === 0) return null
    return (
      <select className="input" style={{ width: 'auto', minHeight: 30, padding: '0.1rem 0.4rem', fontSize: '0.8rem', maxWidth: 220 }}
        value={pick[key] ?? ''} onChange={(e) => setPick({ ...pick, [key]: e.target.value })}>
        <option value="">anlam seçme</option>
        {ss.map((s) => <option key={s.id} value={s.id}>{s.sense_no}. {glossText(s.gloss) || 'çevirisiz'}</option>)}
      </select>
    )
  }

  return (
    <div style={{ marginTop: '0.6rem', padding: '0.75rem', borderRadius: 8, border: `1px solid ${st.border}`, background: 'var(--color-surface, #fff)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.85rem' }}>{word.seq + 1}. kelime</strong>
        <S t={word.surface_raw} size="1.6rem" />
        <span style={{ ...muted, background: st.bg, color: st.fg, padding: '0.05rem 0.5rem', borderRadius: 999 }}>{st.label}</span>
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={onClose}>Kapat</button>
      </div>

      {word.lexeme && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.4rem', fontSize: '0.85rem' }}>
          <span style={muted}>Şu an:</span>
          <a href={`/${locale}/admin/lex/madde/${word.lexeme.id}`} target="_blank" rel="noreferrer"><S t={lemmaOf(word.lexeme)} size="1.15rem" /></a>
          <span style={muted}>{POS_LABEL[word.lexeme.pos] ?? word.lexeme.pos}</span>
          <StatusBadge status={word.lexeme.status} />
          {word.word_form && <><span style={muted}>form</span><S t={word.word_form.form_west || word.word_form.form_east || word.word_form.form_skeleton} size="1.1rem" />
            <span style={muted}>{morph(word.word_form)}</span><StatusBadge status={word.word_form.status} /></>}
          {word.sense && <><span style={muted}>{word.sense.sense_no}. anlam: {glossText(word.sense.gloss) || '—'}</span><StatusBadge status={word.sense.status} /></>}
          {canWrite && <button className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }} onClick={unlink}>Bağlantıyı kaldır</button>}
        </div>
      )}

      {canWrite && (
        <>
          {sugs.length > 0 && (
            <div style={{ marginTop: '0.6rem' }}>
              <div style={muted}>Önceki bağlantılar (başka metinlerde aynı yazılış):</div>
              {sugs.map((s) => (
                <div key={[s.lexeme_id, s.word_form_id, s.sense_id].join('|')} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                  <S t={lemmaOf(s.word.lexeme)} size="1.1rem" />
                  {s.word.word_form && <span style={muted}>{morph(s.word.word_form)}</span>}
                  {s.word.sense && <span style={muted}>{s.word.sense.sense_no}. anlam: {glossText(s.word.sense.gloss)}</span>}
                  <span style={muted}>{s.count} kez</span>
                  <button className="btn btn-secondary btn-sm" onClick={() => link(s, lemmaOf(s.word.lexeme))}>Kullan</button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input className={`input ${syrCls}`} dir={isSyriac(term) ? 'rtl' : 'ltr'} style={{ flex: '1 1 200px', ...ui.syrInput }} value={term}
              onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search() }} />
            <label style={{ ...muted, display: 'inline-flex', gap: '0.3rem', alignItems: 'center' }}>
              <input type="checkbox" checked={exact} onChange={(e) => { setExact(e.target.checked); search(term, e.target.checked) }} /> tam eşleşme
            </label>
            <button className="btn btn-secondary btn-sm" disabled={loading || !term.trim()} onClick={() => search()}>Ara</button>
          </div>
          <p style={{ ...muted, margin: '0.3rem 0 0' }}>
            Kelimenin önekleri (ܘ، ܕ، ܠ، ܒ) varsa tam eşleşme bulamayabilir; kökü yazıp tam eşleşmeyi kapatın.
          </p>

          {cands?.error && <p style={{ color: 'var(--color-danger)' }}>{cands.error}</p>}
          {loading ? <p style={muted}>Aranıyor…</p> : cands && (
            cands.forms.length === 0 && cands.lexemes.length === 0 ? (
              <p style={{ ...muted, marginTop: '0.5rem' }}>
                Eşleşen madde ya da form yok. <a href={`/${locale}/admin/lex/madde/yeni`} target="_blank" rel="noreferrer">Yeni madde aç</a>, sonra burada tekrar arayın.
              </p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem', marginTop: '0.5rem' }}>
                <tbody>
                  {cands.forms.map((f) => (
                    <tr key={'f' + f.id}>
                      <td style={ui.td}><S t={f.form_west || f.form_east || f.form_skeleton} /></td>
                      <td style={ui.td}><span style={muted}>form · {morph(f)}</span></td>
                      <td style={ui.td}>{f.lexeme && <S t={lemmaOf(f.lexeme)} size="1.05rem" />}</td>
                      <td style={ui.td}><StatusBadge status={f.status} /></td>
                      <td style={{ ...ui.td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {senseSelect('f' + f.id, f.lexeme)}{' '}
                        <button className="btn btn-secondary btn-sm" onClick={() => link(
                          { lexeme_id: f.lexeme_id, word_form_id: f.id, sense_id: pick['f' + f.id] || null },
                          f.form_west || f.form_skeleton)}>Forma bağla</button>
                      </td>
                    </tr>
                  ))}
                  {cands.lexemes.map((l) => (
                    <tr key={'l' + l.id}>
                      <td style={ui.td}>
                        <a href={`/${locale}/admin/lex/madde/${l.id}`} target="_blank" rel="noreferrer"><S t={lemmaOf(l)} /></a>
                      </td>
                      <td style={ui.td}><span style={muted}>madde · {POS_LABEL[l.pos] ?? l.pos}</span></td>
                      <td style={{ ...ui.td, fontSize: '0.82rem' }}>{senseOptions(l).map((s) => glossText(s.gloss)).filter(Boolean).join('; ') || '—'}</td>
                      <td style={ui.td}><StatusBadge status={l.status} /></td>
                      <td style={{ ...ui.td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {senseSelect('l' + l.id, l)}{' '}
                        <button className="btn btn-secondary btn-sm" onClick={() => link(
                          { lexeme_id: l.id, word_form_id: null, sense_id: pick['l' + l.id] || null }, lemmaOf(l))}>Maddeye bağla</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.6rem' }}>
            <label style={{ ...muted, display: 'inline-flex', gap: '0.3rem', alignItems: 'center' }}>
              <input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} />
              bu metinde aynı yazılışlı, bağlanmamış kelimelere de uygula
            </label>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.5rem' }}>
            <input className="input" style={{ flex: 1 }} placeholder="Not (ör. ܘ- öneki + ܫܠܡܐ)" value={note} onChange={(e) => setNote(e.target.value)} />
            {word.lexeme_id && <button className="btn btn-ghost btn-sm" onClick={saveNote}>Notu kaydet</button>}
          </div>
        </>
      )}
    </div>
  )
}
