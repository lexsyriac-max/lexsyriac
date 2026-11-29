'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { lexDb, isSyriac, POS_LABEL, PARADIGM_CLASS_SELECT, type ParadigmClass } from '@/lib/lex'
import { fetchSigns, displayGlyph, SIGN_KIND_ONE, type ScriptSign } from '@/lib/lexAlphabet'
import { sertoFont } from '@/lib/syriacFonts'
import {
  addLink, removeLink, searchLexemes, searchExamples, linkKind, featureText,
  LINK_KINDS, LINK_KIND_LABEL, FEATURE_KEYS, FEATURE_KEY_LABEL, FEATURE_VALUES,
  type TopicLink, type TopicNode, type LinkKind, type Feature, type FeatureKey, type LexemeHit, type ExampleHit, type NewLink,
} from '@/lib/lexGrammar'
import { StatusBadge, Field, ui } from '../../components'

const syrCls = sertoFont.className
const NBSP = String.fromCharCode(160)
const syrStyle = { fontSize: '1.3rem', lineHeight: 1.6 } as React.CSSProperties

export function TopicLinks({ topicId, links, tree, blocked, canWrite, locale, busy, onRun }: {
  topicId: string
  links: TopicLink[]
  tree: TopicNode[]
  blocked: string
  canWrite: boolean
  locale: string
  busy: boolean
  onRun: (p: PromiseLike<string>, ok?: string) => void
}) {
  const [kind, setKind] = useState<LinkKind>('paradigm')
  const [classes, setClasses] = useState<ParadigmClass[]>([])
  const [signs, setSigns] = useState<ScriptSign[]>([])
  const [stems, setStems] = useState<{ code: string; name: string }[]>([])
  const [pick, setPick] = useState('')
  const [feature, setFeature] = useState<Feature>({})
  const [term, setTerm] = useState('')
  const [lexHits, setLexHits] = useState<LexemeHit[] | null>(null)
  const [exHits, setExHits] = useState<ExampleHit[] | null>(null)
  const [note, setNote] = useState('')
  const [searchErr, setSearchErr] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)

  useEffect(() => {
    const db = lexDb()
    db.from('paradigm_class').select(PARADIGM_CLASS_SELECT).order('code').then(({ data }) => setClasses((data ?? []) as ParadigmClass[]))
    db.from('verb_stem').select('code,name').order('seq').then(({ data }) => setStems((data ?? []) as { code: string; name: string }[]))
    fetchSigns().then((r) => setSigns(r.rows))
  }, [])

  const stemName = useMemo(() => Object.fromEntries(stems.map((s) => [s.code, s.name])), [stems])
  const grouped = useMemo(() => LINK_KINDS.map((k) => ({ k, rows: links.filter((l) => linkKind(l) === k) })).filter((g) => g.rows.length), [links])
  const linkedIds = useMemo(() => new Set(links.flatMap((l) => [l.paradigm_class_id, l.example_id, l.lexeme_id, l.related_topic_id, l.script_sign_id].filter(Boolean) as string[])), [links])

  function choose(k: LinkKind) {
    setKind(k); setPick(''); setFeature({}); setTerm(''); setLexHits(null); setExHits(null); setSearchErr('')
  }

  async function search() {
    setSearchErr('')
    if (kind === 'lexeme') {
      const r = await searchLexemes(term); setLexHits(r.rows); setSearchErr(r.error)
    } else if (kind === 'example') {
      const r = await searchExamples(term); setExHits(r.rows); setSearchErr(r.error)
    }
  }

  function add() {
    let l: NewLink
    if (kind === 'feature') l = { kind, feature }
    else { if (!pick) return; l = { kind, id: pick } }
    onRun(addLink(topicId, l, note).then((e) => { if (!e) { setPick(''); setFeature({}); setNote('') } return e }), 'Bağlantı eklendi.')
  }

  function remove(id: string) {
    if (confirm !== id) { setConfirm(id); return }
    setConfirm(null)
    onRun(removeLink(id), 'Bağlantı kaldırıldı.')
  }

  const target = (l: TopicLink) => {
    switch (linkKind(l)) {
      case 'paradigm':
        return l.paradigm_class ? (
          <><Link href={`/${locale}/admin/lex/paradigma/${l.paradigm_class.id}`}>{l.paradigm_class.code}</Link>
            {l.paradigm_class.label && <span style={{ color: 'var(--color-text-muted)' }}> · {l.paradigm_class.label}</span>}
            {' '}<StatusBadge status={l.paradigm_class.status} /></>
        ) : <em>görünmüyor</em>
      case 'example':
        return l.example ? (
          <><span dir="rtl" lang="syr" className={syrCls} style={syrStyle}>{l.example.text_west ?? l.example.text_east ?? l.example.text_skeleton}</span>
            {(() => { const t = l.example.example_translation.find((x) => x.lang === 'tr')?.text; return t ? <span style={{ color: 'var(--color-text-muted)' }}> · {t}</span> : null })()}
            {' '}<StatusBadge status={l.example.status} /></>
        ) : <em>görünmüyor</em>
      case 'lexeme':
        return l.lexeme ? (
          <><Link href={`/${locale}/admin/lex/madde/${l.lexeme.id}`}>
            <span dir="rtl" lang="syr" className={syrCls} style={syrStyle}>{l.lexeme.lemma_west ?? l.lexeme.lemma_east ?? l.lexeme.lemma_skeleton}</span></Link>
            <span style={{ color: 'var(--color-text-muted)' }}> · {POS_LABEL[l.lexeme.pos] ?? l.lexeme.pos}</span>
            {' '}<StatusBadge status={l.lexeme.status} /></>
        ) : <em>görünmüyor</em>
      case 'topic':
        return l.related ? (
          <><Link href={`/${locale}/admin/lex/dilbilgisi/${l.related.id}`}>
            {l.related.grammar_topic_text.find((x) => x.lang === 'tr')?.title ?? l.related.slug}</Link>
            {' '}<StatusBadge status={l.related.status} /></>
        ) : <em>görünmüyor</em>
      case 'sign':
        return l.script_sign ? (
          <><Link href={`/${locale}/admin/lex/alfabe?id=${l.script_sign.id}`}>
            <span dir="rtl" lang="syr" className={syrCls} style={syrStyle}>{displayGlyph(l.script_sign as ScriptSign)}</span></Link>
            <span style={{ color: 'var(--color-text-muted)' }}> · {l.script_sign.name_latin_west ?? l.script_sign.name_latin_east ?? SIGN_KIND_ONE[l.script_sign.kind as ScriptSign['kind']]}</span>
            {' '}<StatusBadge status={l.script_sign.status} /></>
        ) : <em>görünmüyor</em>
      case 'feature':
        return <span>{featureText(l.feature, stemName)}</span>
    }
  }

  const canAdd = kind === 'feature' ? Object.values(feature).some(Boolean) : !!pick

  return (
    <section className="card" style={ui.card}>
      <h2 style={ui.h2}>Bağlantılar</h2>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0 0 0.6rem' }}>
        Konuyu gösteren çekim sınıfı ve örnekler; konuya giren maddeler ve işaretler. Form özelliği bağlantısı kelime sayfasında
        o özellikteki formlara konuyu getirir (ör. Fiil biçimi: Mazi → mazi formlarında bu konu görünür).
      </p>

      {grouped.length === 0 ? (
        <p style={{ fontSize: '0.85rem', margin: '0 0 0.75rem' }}>Henüz bağlantı yok.</p>
      ) : grouped.map((g) => (
        <div key={g.k} style={{ marginBottom: '0.75rem' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '0.2rem' }}>{LINK_KIND_LABEL[g.k]}</div>
          {g.rows.map((l) => (
            <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.25rem 0', borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 auto' }}>{target(l)}
                {l.note && <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}> — {l.note}</span>}</span>
              {canWrite && (
                <>
                  <button className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }} disabled={busy} onClick={() => remove(l.id)}>
                    {confirm === l.id ? 'Kaldırmayı onayla' : 'Kaldır'}
                  </button>
                  {confirm === l.id && <button className="btn btn-ghost btn-sm" onClick={() => setConfirm(null)}>Vazgeç</button>}
                </>
              )}
            </div>
          ))}
        </div>
      ))}

      {canWrite && (
        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
            {LINK_KINDS.map((k) => (
              <button key={k} className={`btn btn-sm ${kind === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => choose(k)}>{LINK_KIND_LABEL[k]}</button>
            ))}
          </div>

          {kind === 'paradigm' && (
            <Field label="Çekim sınıfı">
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">—</option>
                {classes.filter((c) => !linkedIds.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.code}{c.label ? ` — ${c.label}` : ''}</option>)}
              </select>
            </Field>
          )}

          {kind === 'topic' && (
            <Field label="İlgili konu">
              <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">—</option>
                {tree.filter((t) => t.id !== blocked && !linkedIds.has(t.id)).map((t) => (
                  <option key={t.id} value={t.id}>{NBSP.repeat(t.depth * 2)}{t.title}</option>
                ))}
              </select>
            </Field>
          )}

          {kind === 'sign' && (
            signs.length === 0 ? <p style={{ fontSize: '0.85rem' }}>İşaret yok.</p> : (
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {signs.filter((s) => !linkedIds.has(s.id)).map((s) => (
                  <button key={s.id} className={`btn btn-sm ${pick === s.id ? 'btn-primary' : 'btn-ghost'} ${syrCls}`}
                    title={`${s.name_latin_west ?? s.name_latin_east ?? ''} (${SIGN_KIND_ONE[s.kind]})`}
                    style={{ fontSize: '1.3rem', minWidth: 42 }} onClick={() => setPick(s.id)} dir="rtl">{displayGlyph(s)}</button>
                ))}
              </div>
            )
          )}

          {(kind === 'lexeme' || kind === 'example') && (
            <>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input className={`input ${syrCls}`} dir={isSyriac(term) ? 'rtl' : 'ltr'} style={{ flex: 1, ...ui.syrInput }} value={term}
                  placeholder={kind === 'lexeme' ? 'Süryanice ya da anlam (TR/EN/DE)' : 'Süryanice ya da çeviri'}
                  onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search() }} />
                <button className="btn btn-ghost btn-sm" onClick={search} disabled={!term.trim()}>Ara</button>
              </div>
              {searchErr && <p style={{ color: 'var(--color-danger)', fontSize: '0.85rem' }}>{searchErr}</p>}
              {kind === 'lexeme' && lexHits && (lexHits.length === 0 ? <p style={{ fontSize: '0.85rem' }}>Eşleşen madde yok.</p> : (
                <div style={{ marginTop: '0.4rem' }}>
                  {lexHits.filter((x) => !linkedIds.has(x.id)).map((x) => (
                    <label key={x.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', padding: '0.15rem 0' }}>
                      <input type="radio" name="lexpick" checked={pick === x.id} onChange={() => setPick(x.id)} />
                      <span dir="rtl" lang="syr" className={syrCls} style={syrStyle}>{x.lemma_west ?? x.lemma_east ?? x.lemma_skeleton}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{POS_LABEL[x.pos] ?? x.pos}{x.gloss ? ` · ${x.gloss}` : ''}</span>
                      <StatusBadge status={x.status} />
                    </label>
                  ))}
                </div>
              ))}
              {kind === 'example' && exHits && (exHits.length === 0 ? <p style={{ fontSize: '0.85rem' }}>Eşleşen örnek yok.</p> : (
                <div style={{ marginTop: '0.4rem' }}>
                  {exHits.filter((x) => !linkedIds.has(x.id)).map((x) => (
                    <label key={x.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', padding: '0.15rem 0' }}>
                      <input type="radio" name="expick" checked={pick === x.id} onChange={() => setPick(x.id)} />
                      <span dir="rtl" lang="syr" className={syrCls} style={syrStyle}>{x.text_west ?? x.text_east ?? x.text_skeleton}</span>
                      {x.translation && <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>{x.translation}</span>}
                      <StatusBadge status={x.status} />
                    </label>
                  ))}
                </div>
              ))}
            </>
          )}

          {kind === 'feature' && (
            <div style={ui.grid}>
              {FEATURE_KEYS.map((k: FeatureKey) => (
                <Field key={k} label={FEATURE_KEY_LABEL[k]}>
                  <select className="input" value={feature[k] ?? ''} onChange={(e) => setFeature({ ...feature, [k]: e.target.value || undefined })}>
                    <option value="">—</option>
                    {k === 'stem_code'
                      ? stems.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)
                      : Object.entries(FEATURE_VALUES[k]).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                  </select>
                </Field>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', alignItems: 'center' }}>
            <input className="input" style={{ flex: 1 }} placeholder="Not (isteğe bağlı; ör. kuralın tipik örneği)" value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn btn-primary btn-sm" onClick={add} disabled={busy || !canAdd}>Bağla</button>
          </div>
        </div>
      )}
    </section>
  )
}
