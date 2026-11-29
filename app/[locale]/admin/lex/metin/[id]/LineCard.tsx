'use client'

import { useState } from 'react'
import { lexDb, syrSkeleton } from '@/lib/lex'
import {
  saveLine, lineDraft, passageError, lineProblem, wordState, WORD_STATE_STYLE, glossText,
  type PassageLine, type LineDraft,
} from '@/lib/lexPassage'
import { sertoFont } from '@/lib/syriacFonts'
import { Field, ui } from '../../components'
import { MoveButtons } from '../../ogren/shared'
import { MediaPanel } from '../../Media'

const syrCls = sertoFont.className
const muted: React.CSSProperties = { fontSize: '0.78rem', color: 'var(--color-text-muted)' }

// Satır düzenleme alanları (yeni satır formunda da kullanılır)
export function LineFields({ d, setD, dialogue, disabled }: {
  d: LineDraft; setD: (d: LineDraft) => void; dialogue: boolean; disabled?: boolean
}) {
  const set = (k: keyof LineDraft, v: string) => setD({ ...d, [k]: v })
  const w = syrSkeleton(d.text_west), e = syrSkeleton(d.text_east)
  const mismatch = !!w && !!e && w !== e
  return (
    <div style={ui.grid}>
      {dialogue && (
        <Field label="Konuşmacı">
          <input className="input" value={d.speaker} disabled={disabled} placeholder="A / Öğretmen / Malke" onChange={(x) => set('speaker', x.target.value)} />
        </Field>
      )}
      <Field label="Yer (ayet, sayfa, satır)">
        <input className="input" value={d.locus} disabled={disabled} placeholder="Mt 6:9" onChange={(x) => set('locus', x.target.value)} />
      </Field>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label="Batı harekeli metin (Serto)">
          <input className={`input ${syrCls}`} dir="rtl" lang="syr" style={{ ...ui.syrInput, fontSize: '1.5rem' }} value={d.text_west} disabled={disabled}
            onChange={(x) => set('text_west', x.target.value)} />
        </Field>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label="Doğu harekeli metin (isteğe bağlı; aynı harfler)">
          <input className="input" dir="rtl" lang="syr" style={{ ...ui.syrInput, fontSize: '1.4rem' }} value={d.text_east} disabled={disabled}
            onChange={(x) => set('text_east', x.target.value)} />
        </Field>
        {mismatch && <span style={{ fontSize: '0.78rem', color: 'var(--color-danger)' }}>Batı ve Doğu metinlerinin harfleri (iskeleti) aynı değil.</span>}
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label="Transliterasyon (isteğe bağlı)">
          <input className="input" value={d.transliteration} disabled={disabled} onChange={(x) => set('transliteration', x.target.value)} />
        </Field>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field label="Türkçe çeviri (yayın için zorunlu)">
          <input className="input" value={d.tr} disabled={disabled} onChange={(x) => set('tr', x.target.value)} />
        </Field>
      </div>
      <Field label="İngilizce çeviri">
        <input className="input" value={d.en} disabled={disabled} onChange={(x) => set('en', x.target.value)} />
      </Field>
      <Field label="Almanca çeviri">
        <input className="input" value={d.de} disabled={disabled} onChange={(x) => set('de', x.target.value)} />
      </Field>
    </div>
  )
}

export function LineCard({ line, index, count, passageId, dialogue, canWrite, role, busy, selectedWord, problems,
  onSelectWord, onMove, onRun, children }: {
  line: PassageLine
  index: number
  count: number
  passageId: string
  dialogue: boolean
  canWrite: boolean
  role: string | null
  busy: boolean
  selectedWord: string | null
  problems: string[]
  onSelectWord: (id: string | null) => void
  onMove: (d: -1 | 1) => void
  onRun: (p: PromiseLike<string>, ok?: string) => Promise<void>
  children?: React.ReactNode
}) {
  const [edit, setEdit] = useState(false)
  const [d, setD] = useState<LineDraft>(() => lineDraft(line))
  const [media, setMedia] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)

  function save() {
    const bad = lineProblem(d)
    if (bad) return onRun(Promise.resolve(bad))
    return onRun(saveLine(passageId, d, line.id, dialogue).then((r) => { if (!r.error) setEdit(false); return r.error }), 'Satır kaydedildi.')
  }
  function remove() {
    if (!confirmDel) { setConfirmDel(true); return }
    setConfirmDel(false)
    return onRun(lexDb().from('passage_line').delete().eq('id', line.id)
      .then(({ error: e }) => passageError(e)), 'Satır silindi.')
  }

  const tr = line.passage_line_translation.find((t) => t.lang === 'tr')?.text
  const others = line.passage_line_translation.filter((t) => t.lang !== 'tr')
  const words = line.passage_word
  const linked = words.filter((w) => w.lexeme_id).length

  return (
    <section className="card" style={{ ...ui.card, padding: '0.9rem 1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <strong style={{ color: 'var(--color-text-subtle)', fontSize: '0.85rem' }}>{line.seq}.</strong>
        {line.speaker && <strong style={{ fontSize: '0.9rem' }}>{line.speaker}</strong>}
        {line.locus && <span style={muted}>{line.locus}</span>}
        <span style={muted}>{linked}/{words.length} kelime bağlı</span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: '0.3rem', alignItems: 'center' }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setMedia(!media)}>{media ? 'Sesi kapat' : 'Ses'}</button>
          {canWrite && <MoveButtons index={index} count={count} disabled={busy} onMove={onMove} />}
          {canWrite && <button className="btn btn-ghost btn-sm" onClick={() => { setEdit(!edit); setD(lineDraft(line)) }}>{edit ? 'Vazgeç' : 'Düzenle'}</button>}
        </span>
      </div>

      {edit ? (
        <div style={{ marginTop: '0.6rem' }}>
          <LineFields d={d} setD={setD} dialogue={dialogue} />
          <p style={{ ...muted, margin: '0.5rem 0 0' }}>
            Metni değiştirince satır yeniden kelimelere bölünür; aynı yazılışlı kelimelerin bağlantısı korunur.
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}>
            <button className="btn btn-primary btn-sm" onClick={save} disabled={busy}>Kaydet</button>
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', color: 'var(--color-danger)' }} onClick={remove} disabled={busy}>
              {confirmDel ? 'Silmeyi onayla' : 'Satırı sil'}
            </button>
            {confirmDel && <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>Vazgeç</button>}
          </div>
        </div>
      ) : (
        <>
          <div dir="rtl" lang="syr" className={syrCls} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
            {words.map((w) => {
              const st = WORD_STATE_STYLE[wordState(w)]
              const sel = w.id === selectedWord
              const title = [st.label, w.lexeme && (w.lexeme.lemma_west || w.lexeme.lemma_skeleton), w.sense && glossText(w.sense.gloss), w.note]
                .filter(Boolean).join(' · ')
              return (
                <button key={w.id} title={title} onClick={() => onSelectWord(sel ? null : w.id)}
                  style={{
                    fontFamily: 'inherit', fontSize: '1.55rem', lineHeight: 1.5, padding: '0 0.45rem', borderRadius: 6, cursor: 'pointer',
                    background: st.bg, color: st.fg, border: `${sel ? 2 : 1}px solid ${sel ? st.fg : st.border}`,
                  }}>
                  {w.surface_raw}
                </button>
              )
            })}
          </div>
          {line.text_east && (
            <div dir="rtl" lang="syr" style={{ fontSize: '1.3rem', lineHeight: 1.7, color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
              <span style={{ fontSize: '0.7rem' }} dir="ltr">Doğu: </span>{line.text_east}
            </div>
          )}
          {line.transliteration && <div style={{ ...muted, fontStyle: 'italic', marginTop: '0.2rem' }}>{line.transliteration}</div>}
          <div style={{ fontSize: '0.92rem', marginTop: '0.3rem' }}>
            {tr ?? <span style={{ color: 'var(--color-danger)', fontSize: '0.82rem' }}>Türkçe çeviri yok</span>}
          </div>
          {others.map((t) => <div key={t.lang} style={muted}>{t.lang.toUpperCase()}: {t.text}</div>)}
          {problems.length > 0 && (
            <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem', fontSize: '0.8rem', color: '#8A5A12' }}>
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
        </>
      )}

      {children}

      {media && (
        <div style={{ marginTop: '0.6rem' }}>
          <MediaPanel target={{ field: 'passage_line_id', id: line.id }} role={role} compact locked={!canWrite} />
        </div>
      )}
    </section>
  )
}
