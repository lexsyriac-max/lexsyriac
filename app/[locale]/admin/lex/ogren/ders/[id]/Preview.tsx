'use client'

import { useEffect, useState } from 'react'
import {
  fetchLessonContent, EXERCISE_KIND_LABEL, LESSON_AXIS_LABEL, LANGS, type LessonContent, type Lang, type ContentItem,
} from '@/lib/lex'
import { positionForms, POSITION_LABEL } from '@/lib/lexAlphabet'
import { Syr, ui } from '../../../components'
import { formTags, itemSyriac, signNames } from './LessonItems'

type Voc = 'west' | 'east' | null
const VOC_LABEL: [Voc, string][] = [[null, 'İki gelenek'], ['west', 'Batı'], ['east', 'Doğu']]

// Öğrencinin göreceği sıranın kaba önizlemesi (asıl oynatıcı modül 6'da).
// Taslak içerik de görünür; ziyaretçi yalnız yayımlanmışı görür.
export function Preview({ content: initial, id }: { content: LessonContent | null; id: string }) {
  const [lang, setLang] = useState<Lang>('tr')
  const [voc, setVoc] = useState<Voc>(null)
  const [fetched, setFetched] = useState<{ key: string; content: LessonContent | null } | null>(null)
  const key = `${lang}:${voc ?? ''}`
  const isInitial = lang === 'tr' && voc === null

  useEffect(() => {
    if (lang === 'tr' && voc === null) return
    let alive = true
    fetchLessonContent(id, lang, voc).then(({ content: c }) => { if (alive) setFetched({ key: `${lang}:${voc ?? ''}`, content: c }) })
    return () => { alive = false }
  }, [id, lang, voc])

  const shown = isInitial ? initial : fetched?.key === key ? fetched.content : null
  if (!isInitial && fetched?.key !== key) return <div className="card" style={ui.card}>Yükleniyor…</div>
  if (!shown) return <div className="card" style={ui.card}>Önizleme yüklenemedi.</div>
  const l = shown.lesson
  const syl = Object.entries(shown.syllables ?? {}).filter(([, a]) => a && a.length)

  return (
    <section className="card" style={{ ...ui.card, maxWidth: 560, margin: '0 auto' }}>
      <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'flex-end', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
        {VOC_LABEL.map(([v, t]) => (
          <button key={t} className={`btn btn-sm ${voc === v ? 'btn-secondary' : 'btn-ghost'}`} onClick={() => setVoc(v)}>{t}</button>
        ))}
        <span style={{ width: '0.5rem' }} />
        {LANGS.map((x) => (
          <button key={x} className={`btn btn-sm ${lang === x ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setLang(x)}>{x.toUpperCase()}</button>
        ))}
      </div>
      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
        {l.unit.title_tr}{l.unit.level ? ` · ${l.unit.level}` : ''}{l.axis ? ` · ${LESSON_AXIS_LABEL[l.axis]}` : ''}
      </div>
      <h2 style={{ fontFamily: 'var(--font-display)', margin: '0.2rem 0 0.4rem' }}>{lang === 'tr' ? l.title_tr : l.title_en || l.title_tr}</h2>
      {l.goal && <p style={{ fontStyle: 'italic', margin: '0 0 0.6rem' }}>{l.goal}</p>}
      {l.intro && <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 1rem' }}>{l.intro}</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {shown.items.map((it) => (
          <div key={it.id} style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.6rem', opacity: it.published === false ? 0.6 : 1 }}>
            <PreviewItem it={it} />
            {it.kind !== 'sign' && it.note && <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: '0.3rem 0 0' }}>{it.note}</p>}
            {it.published === false && <p style={{ fontSize: '0.75rem', color: 'var(--color-danger)', margin: '0.2rem 0 0' }}>yayımlanmamış: ziyaretçi görmez</p>}
          </div>
        ))}
      </div>

      {syl.length > 0 && (
        <div style={{ marginTop: '1.25rem' }}>
          <h3 style={{ fontSize: '1rem', margin: '0 0 0.4rem' }}>Hece tablosu <span style={{ fontWeight: 400, fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>(bu derse kadar öğretilen harf × hareke)</span></h3>
          {syl.map(([v, arr]) => (
            <div key={v} style={{ marginBottom: '0.5rem' }}>
              {syl.length > 1 && <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{v === 'west' ? 'Batı' : 'Doğu'}</div>}
              <div dir="rtl" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {arr!.map((s) => (
                  <span key={s.letter_id + s.vowel_id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: '0.1rem 0.45rem', textAlign: 'center' }}>
                    <Syr size="1.5rem">{s.glyph}</Syr>
                    <div dir="ltr" style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>{s.translit ?? '?'}</div>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {shown.exercises.length > 0 && (
        <div style={{ marginTop: '1.25rem' }}>
          <h3 style={{ fontSize: '1rem', margin: '0 0 0.4rem' }}>Alıştırmalar</h3>
          <ol style={{ margin: 0, paddingLeft: '1.2rem' }}>
            {shown.exercises.map((e) => (
              <li key={e.id} style={{ opacity: e.status === 'published' ? 1 : 0.6 }}>
                {e.title || EXERCISE_KIND_LABEL[e.kind]} <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>({EXERCISE_KIND_LABEL[e.kind] ?? e.kind}{e.status !== 'published' ? ', taslak' : ''})</span>
              </li>
            ))}
          </ol>
          <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Oyunların kendisi halka açık sitede (modül 6) oynatılır.</p>
        </div>
      )}
    </section>
  )
}

function PreviewItem({ it }: { it: ContentItem }) {
  const muted = { fontSize: '0.8rem', color: 'var(--color-text-muted)' } as React.CSSProperties
  if (it.kind === 'text') return <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{it.body}</p>
  if (it.kind === 'paradigm') return <p style={{ margin: 0 }}>Çekim tablosu: <strong>{it.label ?? it.code}</strong></p>
  if (it.kind === 'sign') {
    const names = signNames(it)
    const forms = it.sign_kind === 'letter' && it.glyph ? positionForms(it.glyph, it.joining ?? null) : []
    return (
      <div style={{ textAlign: 'center' }}>
        <div><Syr size="3rem">{itemSyriac(it)}</Syr></div>
        {names.length === 0 ? <div style={{ ...muted, color: 'var(--color-danger)' }}>ad ve okunuş yok</div> : names.map((n) => (
          <div key={n.label}>
            <strong>{n.name ?? '—'}</strong>{n.translit ? <i style={{ color: 'var(--color-text-muted)' }}> {n.translit}</i> : null}
            {n.sound && <span style={muted}> · {n.sound}</span>}
            {names.length > 1 && <span style={muted}> ({n.label})</span>}
          </div>
        ))}
        {forms.length > 1 && (
          <div dir="rtl" style={{ display: 'flex', justifyContent: 'center', gap: '0.9rem', marginTop: '0.3rem' }}>
            {forms.map((f) => (
              <span key={f.pos} style={{ textAlign: 'center' }}>
                <Syr size="1.8rem">{f.text}</Syr>
                <div dir="ltr" style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{POSITION_LABEL[f.pos]}</div>
              </span>
            ))}
          </div>
        )}
        {it.numeric_value ? <div style={muted}>sayı değeri {it.numeric_value}</div> : null}
        {it.pairs?.length ? <div style={muted}>karıştırılmaması gereken: <Syr size="1.1rem">{it.pairs.map((p) => p.glyph).join(' ')}</Syr></div> : null}
        {it.audio?.length ? <div style={{ fontSize: '0.8rem' }}>🔊 {it.audio.length} ses</div> : null}
      </div>
    )
  }
  if (it.kind === 'grammar_topic') {
    return (
      <div>
        <h3 style={{ fontSize: '1rem', margin: '0 0 0.3rem' }}>{it.title ?? it.slug}</h3>
        {it.body ? <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{it.body}</p>
          : <p style={{ ...muted, color: 'var(--color-danger)', margin: 0 }}>bu dilde açıklama metni yok</p>}
        {it.text_lang && it.text_lang !== 'tr' && <div style={muted}>metin dili: {it.text_lang.toUpperCase()}</div>}
      </div>
    )
  }
  if (it.kind === 'passage') {
    return (
      <div>
        <h3 style={{ fontSize: '1rem', margin: '0 0 0.2rem' }}>{it.title}</h3>
        {it.source && <div style={muted}>{it.source.siglum ?? it.source.title}{it.locus ? `, ${it.locus}` : ''}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.4rem' }}>
          {(it.lines ?? []).map((ln) => (
            <div key={ln.line_id}>
              <div dir="rtl" style={{ display: 'flex', gap: '0.5rem', alignItems: 'baseline' }}>
                {ln.speaker && <strong dir="ltr" style={{ fontSize: '0.85rem' }}>{ln.speaker}</strong>}
                <Syr size="1.4rem">{ln.west || ln.east || ln.skeleton}</Syr>
                {ln.audio?.length ? <span style={{ fontSize: '0.8rem' }}>🔊</span> : null}
              </div>
              {ln.transliteration && <div style={{ fontStyle: 'italic', ...muted }}>{ln.transliteration}</div>}
              <div style={{ fontSize: '0.9rem' }}>{ln.translation ?? <span style={{ ...muted, color: 'var(--color-danger)' }}>çeviri yok</span>}</div>
            </div>
          ))}
          {!it.lines?.length && <p style={{ ...muted, margin: 0 }}>Metinde satır yok.</p>}
        </div>
      </div>
    )
  }
  return (
    <div style={{ textAlign: 'center' }}>
      <div><Syr size={it.kind === 'example' ? '1.6rem' : '2rem'}>{itemSyriac(it)}</Syr></div>
      {it.transliteration && <div style={{ fontStyle: 'italic', color: 'var(--color-text-muted)' }}>{it.transliteration}</div>}
      {it.kind === 'word_form' && <div style={muted}>{formTags(it)}</div>}
      <div style={{ fontWeight: 600 }}>{it.meaning || it.translation || <span style={{ color: 'var(--color-danger)', fontWeight: 400 }}>bu dilde anlam yok</span>}</div>
      {it.audio?.length ? <div style={{ fontSize: '0.8rem' }}>🔊 {it.audio.length} ses</div> : null}
    </div>
  )
}
