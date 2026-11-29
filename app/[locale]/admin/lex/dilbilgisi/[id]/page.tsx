'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { lexDb, myLexRole, sourceLabel, POS_LABEL, OPEN_LICENSES, type Lang, type LicenseKind } from '@/lib/lex'
import {
  fetchTopic, fetchTopics, flattenTopics, topicDescendants, topicError, topicProblems, saveTexts, textDraft,
  TOPIC_SLUG_RE, type LoadedTopic, type GrammarTopic, type TextDraft, type TopicRow,
} from '@/lib/lexGrammar'
import { LexNav, NoRole, Field, ui } from '../../components'
import { StatusControl, isEditor } from '../../ogren/shared'
import { TopicLinks } from './TopicLinks'

const NBSP = String.fromCharCode(160)
const LANG_LABEL: Record<Lang, string> = { tr: 'Türkçe (zorunlu)', en: 'İngilizce (zorunlu)', de: 'Almanca (isteğe bağlı)' }

type Header = { slug: string; parent_id: string; pos: string; level: string; source_work_id: string; locus: string; source_note: string }
const toHeader = (t: GrammarTopic): Header => ({
  slug: t.slug, parent_id: t.parent_id ?? '', pos: t.pos ?? '', level: t.level ?? '',
  source_work_id: t.source_work_id ?? '', locus: t.locus ?? '', source_note: t.source_note ?? '',
})

export default function GrammarTopicPage() {
  const { id } = useParams<{ id: string }>()
  const locale = useLocale()
  const router = useRouter()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [data, setData] = useState<LoadedTopic | null>(null)
  const [all, setAll] = useState<TopicRow[]>([])
  const [h, setH] = useState<Header | null>(null)
  const [txt, setTxt] = useState<TextDraft | null>(null)
  const [lang, setLang] = useState<Lang>('tr')
  const [sources, setSources] = useState<{ id: string; label: string; license: LicenseKind }[]>([])
  const [confirmDel, setConfirmDel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  async function reload() {
    const [d, a] = await Promise.all([fetchTopic(id), fetchTopics()])
    setData(d); setAll(a.rows); setError(d.error || a.error)
    if (d.topic) { setH(toHeader(d.topic)); setTxt(textDraft(d.texts)) }
  }

  useEffect(() => {
    myLexRole().then(setRole)
    Promise.all([fetchTopic(id), fetchTopics()]).then(([d, a]) => {
      setData(d); setAll(a.rows); setError(d.error || a.error)
      if (d.topic) { setH(toHeader(d.topic)); setTxt(textDraft(d.texts)) }
    })
    lexDb().from('source_work').select('id,siglum,title,license').order('title')
      .then(({ data: s }) => setSources(((s ?? []) as { id: string; siglum: string | null; title: string; license: LicenseKind }[])
        .map((x) => ({ id: x.id, label: sourceLabel(x), license: x.license }))))
  }, [id])

  async function run(p: PromiseLike<string>, ok = '') {
    setBusy(true); setError(''); setMsg('')
    const m = await p
    await reload()
    if (m) setError(m); else if (ok) setMsg(ok)
    setBusy(false)
  }

  const topic = data?.topic
  const tree = useMemo(() => flattenTopics(all), [all])
  const blocked = useMemo(() => topicDescendants(all, id), [all, id])
  const children = useMemo(() => tree.filter((t) => t.parent_id === id), [tree, id])
  const parentPath = tree.find((t) => t.id === topic?.parent_id)?.path
  const editor = isEditor(role)
  const locked = !!topic && (topic.status === 'reviewed' || topic.status === 'published') && !editor
  const canWrite = !!role && !locked
  const problems = topic && data ? topicProblems(topic, data.texts) : { block: [], warn: [] }
  const title = data?.texts.find((x) => x.lang === 'tr')?.title ?? topic?.slug ?? ''
  const src = sources.find((s) => s.id === h?.source_work_id)

  // Kaydedilmemiş değişiklik var mı (metin)
  const dirtyText = !!txt && !!data && JSON.stringify(txt) !== JSON.stringify(textDraft(data.texts))

  function saveHeader() {
    if (!h) return
    if (!TOPIC_SLUG_RE.test(h.slug.trim())) { setError('Kısa ad küçük harf ya da rakamla başlamalı; yalnız a–z, 0–9 ve - içerebilir.'); return }
    run(lexDb().from('grammar_topic').update({
      slug: h.slug.trim(), parent_id: h.parent_id || null, pos: h.pos || null, level: h.level.trim() || null,
      source_work_id: h.source_work_id || null, locus: h.locus.trim() || null, source_note: h.source_note.trim() || null,
    }).eq('id', id).then(({ error: e }) => topicError(e)), 'Kaydedildi.')
  }

  function saveText() {
    if (!txt || !data) return
    run(saveTexts(id, txt, data.texts), 'Metinler kaydedildi.')
  }

  async function remove() {
    if (!confirmDel) { setConfirmDel(true); return }
    setConfirmDel(false); setBusy(true); setError('')
    const { error: e, count } = await lexDb().from('grammar_topic').delete({ count: 'exact' }).eq('id', id)
    setBusy(false)
    if (e || !count) { setError(e ? topicError(e) : 'Silinemedi: silme yalnız admin yetkisiyle yapılır.'); return }
    router.push(`/${locale}/admin/lex/dilbilgisi`)
  }

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 1000 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      <p style={{ margin: '0 0 0.4rem', fontSize: '0.85rem' }}>
        <Link href={`/${locale}/admin/lex/dilbilgisi`}>← Dilbilgisi konuları</Link>
        {parentPath && <span style={{ color: 'var(--color-text-muted)' }}> · {parentPath}</span>}
      </p>
      {data === null ? <p>Yükleniyor…</p> : !topic || !h || !txt ? (
        <div className="card" style={ui.card}>Konu bulunamadı. {error}</div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>{title}</h1>
            {topic.pos && <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>{POS_LABEL[topic.pos] ?? topic.pos}</span>}
            <StatusControl status={topic.status} canEdit={editor} busy={busy}
              onChange={(s) => run(lexDb().from('grammar_topic').update({ status: s }).eq('id', id).then(({ error: e }) => topicError(e)))} />
            {topic.origin !== 'human' && <span style={{ fontSize: '0.78rem', color: '#534AB7' }}>köken: {topic.origin}</span>}
          </div>
          {locked && <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Konu {topic.status === 'published' ? 'yayımlandı' : 'incelendi'}; değişiklik yalnız editörle yapılır.</p>}
          {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}
          {msg && <p style={{ color: 'var(--color-success, #0F6E56)' }}>{msg}</p>}

          {(problems.block.length > 0 || problems.warn.length > 0) && (
            <section className="card" style={{ ...ui.card, borderColor: 'var(--color-warning, #C9A227)' }}>
              <h2 style={ui.h2}>Yayından önce</h2>
              <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.88rem' }}>
                {problems.block.map((p) => <li key={p}>{p} <span style={{ color: 'var(--color-danger)', fontSize: '0.78rem' }}>(yayın engeli)</span></li>)}
                {problems.warn.map((p) => <li key={p} style={{ color: '#8A5A12' }}>{p}</li>)}
              </ul>
            </section>
          )}

          <section className="card" style={ui.card}>
            <div style={ui.grid}>
              <Field label="Kısa ad (adres)">
                <input className="input" value={h.slug} disabled={!canWrite} onChange={(e) => setH({ ...h, slug: e.target.value })} />
              </Field>
              <Field label="Üst konu">
                <select className="input" value={h.parent_id} disabled={!canWrite} onChange={(e) => setH({ ...h, parent_id: e.target.value })}>
                  <option value="">— (kök)</option>
                  {tree.filter((t) => !blocked.has(t.id)).map((t) => <option key={t.id} value={t.id}>{NBSP.repeat(t.depth * 2)}{t.title}</option>)}
                </select>
              </Field>
              <Field label="Sözcük türü (kelime sayfasında gösterilir)">
                <select className="input" value={h.pos} disabled={!canWrite} onChange={(e) => setH({ ...h, pos: e.target.value })}>
                  <option value="">—</option>
                  {Object.entries(POS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Düzey">
                <input className="input" value={h.level} disabled={!canWrite} onChange={(e) => setH({ ...h, level: e.target.value })} />
              </Field>
              <Field label="Kaynak eser">
                <select className="input" value={h.source_work_id} disabled={!canWrite} onChange={(e) => setH({ ...h, source_work_id: e.target.value })}>
                  <option value="">—</option>
                  {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Yer (ör. §158, s. 104)">
                <input className="input" value={h.locus} disabled={!canWrite} onChange={(e) => setH({ ...h, locus: e.target.value })} />
              </Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Kaynak notu (kim yazdı, neye dayanarak; ör. Kadir Doğru — ders bilgisi)">
                  <input className="input" value={h.source_note} disabled={!canWrite} onChange={(e) => setH({ ...h, source_note: e.target.value })} />
                </Field>
              </div>
            </div>
            {src && !OPEN_LICENSES.includes(src.license) && (
              <p style={{ fontSize: '0.8rem', color: '#8A5A12', margin: '0.5rem 0 0' }}>
                Bu eserin lisansı açık değil ({src.license}). Konu metni eserden aktarılmamalı; eser yalnız dayanak olarak anılır.
              </p>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
              {canWrite && <button className="btn btn-primary btn-sm" onClick={saveHeader} disabled={busy}>Kaydet</button>}
              {role === 'admin' && (
                <>
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', color: 'var(--color-danger)' }} onClick={remove} disabled={busy}>
                    {confirmDel ? `Silmeyi onayla (${data.links.length} bağlantı da silinir${children.length ? `; ${children.length} alt konu köke çıkar` : ''})` : 'Konuyu sil'}
                  </button>
                  {confirmDel && <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>Vazgeç</button>}
                </>
              )}
            </div>
          </section>

          <section className="card" style={ui.card}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.6rem', flexWrap: 'wrap' }}>
              <h2 style={{ ...ui.h2, margin: 0, marginRight: '0.5rem' }}>Başlık ve açıklama</h2>
              {(['tr', 'en', 'de'] as Lang[]).map((l) => (
                <button key={l} className={`btn btn-sm ${lang === l ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setLang(l)}>
                  {l.toUpperCase()}{txt[l].body.trim() ? ' ✓' : ''}
                </button>
              ))}
              {dirtyText && <span style={{ fontSize: '0.78rem', color: '#8A5A12', marginLeft: 'auto' }}>kaydedilmedi</span>}
            </div>
            <Field label={`Başlık — ${LANG_LABEL[lang]}`}>
              <input className="input" value={txt[lang].title} disabled={!canWrite}
                onChange={(e) => setTxt({ ...txt, [lang]: { ...txt[lang], title: e.target.value } })} />
            </Field>
            <div style={{ marginTop: '0.6rem' }}>
              <Field label="Açıklama (paragraflar boş satırla ayrılır; Süryanice yazılabilir)">
                <textarea className="input" rows={12} value={txt[lang].body} disabled={!canWrite} dir="auto"
                  style={{ lineHeight: 1.7, fontSize: '0.95rem' }}
                  onChange={(e) => setTxt({ ...txt, [lang]: { ...txt[lang], body: e.target.value } })} />
              </Field>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.4rem 0 0' }}>
              Üç dil birlikte kaydedilir. Başlığı ve açıklaması boş bırakılan dil silinir. Yayın için TR ve EN açıklama gerekir.
            </p>
            {canWrite && (
              <div style={{ marginTop: '0.6rem' }}>
                <button className="btn btn-primary btn-sm" onClick={saveText} disabled={busy || !dirtyText}>Metinleri kaydet</button>
              </div>
            )}
          </section>

          <TopicLinks topicId={id} links={data.links} tree={tree} blocked={id} canWrite={canWrite} locale={locale} busy={busy} onRun={run} />

          <section className="card" style={ui.card}>
            <h2 style={ui.h2}>Alt konular</h2>
            {children.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                Yok. Alt konu, yeni konu açılırken &quot;Üst konu&quot; seçilerek eklenir.
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
                {children.map((c) => (
                  <li key={c.id}><Link href={`/${locale}/admin/lex/dilbilgisi/${c.id}`}>{c.title}</Link>
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}> · {c.slug}</span></li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  )
}
