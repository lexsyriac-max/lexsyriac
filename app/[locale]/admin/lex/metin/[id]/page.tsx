'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { lexDb, myLexRole, reorder, moved, sourceLabel, flattenCategories, isSyriac, type Category } from '@/lib/lex'
import {
  fetchPassage, passageError, saveLine, lineDraft, problemText, PASSAGE_KIND_LABEL,
  type LoadedPassage, type Passage, type PassageKind, type LineDraft,
} from '@/lib/lexPassage'
import { LexNav, NoRole, Field, ui } from '../../components'
import { StatusControl, isEditor } from '../../ogren/shared'
import { LineCard, LineFields } from './LineCard'
import { WordLinker } from './WordLinker'

type Header = {
  kind: PassageKind; title_tr: string; title_en: string; purpose: string; category_code: string; level: string
  source_work_id: string; locus: string; is_constructed: boolean; source_note: string
}
const toHeader = (p: Passage): Header => ({
  kind: p.kind, title_tr: p.title_tr, title_en: p.title_en ?? '', purpose: p.purpose ?? '', category_code: p.category_code ?? '',
  level: p.level ?? '', source_work_id: p.source_work_id ?? '', locus: p.locus ?? '', is_constructed: p.is_constructed,
  source_note: p.source_note ?? '',
})

// Yapıştırılan satırlar: her satır bir metin satırı; diyalogda "Konuşmacı: metin"
function parsePasted(raw: string, dialogue: boolean): LineDraft[] {
  return raw.split(/\r?\n/).map((s) => s.trim()).filter((s) => isSyriac(s)).map((s) => {
    const d = lineDraft()
    const i = s.indexOf(':')
    if (dialogue && i > 0 && !isSyriac(s.slice(0, i))) { d.speaker = s.slice(0, i).trim(); s = s.slice(i + 1).trim() }
    d.text_west = s
    return d
  })
}

export default function PassagePage() {
  const { id } = useParams<{ id: string }>()
  const locale = useLocale()
  const router = useRouter()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [data, setData] = useState<LoadedPassage | null>(null)
  const [h, setH] = useState<Header | null>(null)
  const [cats, setCats] = useState<Category[]>([])
  const [sources, setSources] = useState<{ id: string; label: string; license: string }[]>([])
  const [selWord, setSelWord] = useState<string | null>(null)
  const [newLine, setNewLine] = useState<LineDraft>(() => lineDraft())
  const [paste, setPaste] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const apply = useCallback((d: LoadedPassage) => {
    setData(d)
    setError(d.error)
    if (d.passage) setH(toHeader(d.passage))
  }, [])
  const reload = useCallback(() => fetchPassage(id).then(apply), [id, apply])

  useEffect(() => {
    myLexRole().then(setRole)
    fetchPassage(id).then(apply)
    lexDb().from('category').select('code,name_tr,name_en,parent').then(({ data: c }) => setCats((c ?? []) as Category[]))
    lexDb().from('source_work').select('id,siglum,title,license').order('title')
      .then(({ data: s }) => setSources(((s ?? []) as { id: string; siglum: string | null; title: string; license: string }[])
        .map((x) => ({ id: x.id, label: sourceLabel(x), license: x.license }))))
  }, [id, apply])

  async function run(p: PromiseLike<string>, ok = '') {
    setBusy(true); setError(''); setMsg('')
    const m = await p
    await reload()
    if (m) setError(m); else if (ok) setMsg(ok)
    setBusy(false)
  }

  const passage = data?.passage
  const lines = useMemo(() => data?.lines ?? [], [data])
  const lineIds = useMemo(() => lines.map((l) => l.id), [lines])
  const editor = isEditor(role)
  const locked = !!passage && (passage.status === 'reviewed' || passage.status === 'published') && !editor
  const canWrite = !!role && !locked
  const dialogue = passage?.kind === 'dialogue'
  const hasSpeakers = lines.some((l) => l.speaker)
  const catOptions = useMemo(() => flattenCategories(cats), [cats])

  const byLine = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const p of data?.problems ?? []) {
      // "Türkçe çeviri yok" satır görünümünde zaten yazılı (LineCard)
      if (p.line_seq === null || (p.word_seq === null && p.problem === 'Türkçe çeviri yok')) continue
      const t = p.word_seq === null ? p.problem : `${p.word_seq + 1}. kelime: ${p.problem}`
      m.set(p.line_seq, [...(m.get(p.line_seq) ?? []), t])
    }
    return m
  }, [data])
  const general = (data?.problems ?? []).filter((p) => p.line_seq === null)
  const wordProblems = (data?.problems ?? []).filter((p) => p.word_seq !== null).length

  function saveHeader() {
    if (!h) return
    if (!h.title_tr.trim()) { setError('Türkçe başlık gerekli.'); return }
    if (h.is_constructed && !h.source_note.trim()) { setError('Kurulmuş metinde kaynak notu zorunlu: kim kurdu, neye dayanarak.'); return }
    run(lexDb().from('passage').update({
      kind: h.kind, title_tr: h.title_tr.trim(), title_en: h.title_en.trim() || null, purpose: h.purpose.trim() || null,
      category_code: h.category_code || null, level: h.level.trim() || null, source_work_id: h.source_work_id || null,
      locus: h.locus.trim() || null, is_constructed: h.is_constructed, source_note: h.source_note.trim() || null,
    }).eq('id', id).then(({ error: e }) => passageError(e)), 'Kaydedildi.')
  }

  function addLine() {
    run(saveLine(id, newLine, undefined, dialogue).then((r) => { if (!r.error) setNewLine(lineDraft()); return r.error }), 'Satır eklendi.')
  }
  function addPasted() {
    const ds = parsePasted(paste, dialogue)
    if (!ds.length) { setError('Yapıştırılan metinde Süryanice satır bulunamadı.'); return }
    run((async () => {
      for (let i = 0; i < ds.length; i++) {
        const r = await saveLine(id, ds[i], undefined, dialogue)
        if (r.error) return `${i + 1}. yapıştırılan satır eklenemedi (öncekiler eklendi): ${r.error}`
      }
      setPaste(''); setShowPaste(false)
      return ''
    })(), `${ds.length} satır eklendi.`)
  }

  async function remove() {
    if (!confirmDel) { setConfirmDel(true); return }
    setConfirmDel(false); setBusy(true); setError('')
    const { error: e, count } = await lexDb().from('passage').delete({ count: 'exact' }).eq('id', id)
    setBusy(false)
    if (e || !count) { setError(e ? passageError(e) : 'Silinemedi: silme yalnız admin yetkisiyle yapılır.'); return }
    router.push(`/${locale}/admin/lex/metin`)
  }

  const src = sources.find((s) => s.id === h?.source_work_id)

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 1000 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      <p style={{ margin: '0 0 0.4rem', fontSize: '0.85rem' }}>
        <Link href={`/${locale}/admin/lex/metin`}>← Metinler</Link>
      </p>
      {data === null ? <p>Yükleniyor…</p> : !passage || !h ? (
        <div className="card" style={ui.card}>Metin bulunamadı. {error}</div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>{passage.title_tr}</h1>
            <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>{PASSAGE_KIND_LABEL[passage.kind]}</span>
            <StatusControl status={passage.status} canEdit={editor} busy={busy}
              onChange={(s) => run(lexDb().from('passage').update({ status: s }).eq('id', id).then(({ error: e }) => passageError(e)))} />
            {passage.origin !== 'human' && <span style={{ fontSize: '0.78rem', color: '#534AB7' }}>köken: {passage.origin}</span>}
          </div>
          {locked && <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Metin {passage.status === 'published' ? 'yayımlandı' : 'incelendi'}; değişiklik yalnız editörle yapılır.</p>}
          {error && <p style={{ color: 'var(--color-danger)' }}>{error}</p>}
          {msg && <p style={{ color: 'var(--color-success, #0F6E56)' }}>{msg}</p>}

          <section className="card" style={ui.card}>
            <div style={ui.grid}>
              <Field label="Tür">
                <select className="input" value={h.kind} disabled={!canWrite || (dialogue && hasSpeakers)}
                  onChange={(e) => setH({ ...h, kind: e.target.value as PassageKind })}>
                  <option value="dialogue">Diyalog</option>
                  <option value="reading">Okuma metni</option>
                </select>
              </Field>
              <Field label="Düzey"><input className="input" value={h.level} disabled={!canWrite} onChange={(e) => setH({ ...h, level: e.target.value })} /></Field>
              <Field label="Başlık (TR)"><input className="input" value={h.title_tr} disabled={!canWrite} onChange={(e) => setH({ ...h, title_tr: e.target.value })} /></Field>
              <Field label="Başlık (EN)"><input className="input" value={h.title_en} disabled={!canWrite} onChange={(e) => setH({ ...h, title_en: e.target.value })} /></Field>
              <Field label="Kavram alanı (kategori)">
                <select className="input" value={h.category_code} disabled={!canWrite} onChange={(e) => setH({ ...h, category_code: e.target.value })}>
                  <option value="">—</option>
                  {catOptions.map((c) => <option key={c.code} value={c.code}>{String.fromCharCode(160, 160).repeat(c.depth)}{c.name_tr}</option>)}
                </select>
              </Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Amaç / iletişim işlevi (ör. selamlaşma, kendini tanıtma)">
                  <input className="input" value={h.purpose} disabled={!canWrite} onChange={(e) => setH({ ...h, purpose: e.target.value })} />
                </Field>
              </div>
              <Field label={h.kind === 'reading' ? 'Kaynak eser (zorunlu)' : 'Kaynak eser'}>
                <select className="input" value={h.source_work_id} disabled={!canWrite} onChange={(e) => setH({ ...h, source_work_id: e.target.value })}>
                  <option value="">—</option>
                  {sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Yer (ör. Mt 6:9–13, s. 12)">
                <input className="input" value={h.locus} disabled={!canWrite} onChange={(e) => setH({ ...h, locus: e.target.value })} />
              </Field>
              {h.kind === 'dialogue' && (
                <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', alignSelf: 'end', paddingBottom: '0.6rem' }}>
                  <input type="checkbox" checked={h.is_constructed} disabled={!canWrite} onChange={(e) => setH({ ...h, is_constructed: e.target.checked })} />
                  Kurulmuş diyalog (basılı kaynaktan değil)
                </label>
              )}
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label={h.is_constructed ? 'Kaynak notu (zorunlu: kim kurdu, neye dayanarak)' : 'Kaynak / telif notu'}>
                  <input className="input" value={h.source_note} disabled={!canWrite} onChange={(e) => setH({ ...h, source_note: e.target.value })} />
                </Field>
              </div>
            </div>
            {src && src.license !== 'public_domain' && src.license !== 'open_license' && src.license !== 'permission_granted' && !h.is_constructed && (
              <p style={{ fontSize: '0.8rem', color: '#8A5A12', margin: '0.5rem 0 0' }}>
                Bu eserin lisansı yayına uygun değil ({src.license}); metin yayımlanamaz. Künye ve lisans Kaynaklar ekranında güncellenir.
              </p>
            )}
            {dialogue && hasSpeakers && canWrite && (
              <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0.5rem 0 0' }}>
                Satırlarda konuşmacı olduğu için tür okuma metnine çevrilemez.
              </p>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
              {canWrite && <button className="btn btn-primary btn-sm" onClick={saveHeader} disabled={busy}>Kaydet</button>}
              {role === 'admin' && (
                <>
                  <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', color: 'var(--color-danger)' }} onClick={remove} disabled={busy}>
                    {confirmDel ? `Silmeyi onayla (${lines.length} satırla birlikte)` : 'Metni sil'}
                  </button>
                  {confirmDel && <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDel(false)}>Vazgeç</button>}
                </>
              )}
            </div>
          </section>

          {(data.problems.length > 0) && (
            <section className="card" style={{ ...ui.card, borderColor: 'var(--color-warning, #C9A227)' }}>
              <h2 style={ui.h2}>Yayından önce</h2>
              <p style={{ fontSize: '0.85rem', margin: '0 0 0.4rem', color: 'var(--color-text-muted)' }}>
                {data.problems.length} sorun{wordProblems ? ` (${wordProblems} kelime)` : ''}. Satıra özgü sorunlar satırın altında yazılı.
              </p>
              {general.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.88rem' }}>
                  {general.map((p) => <li key={p.problem}>{problemText(p)}</li>)}
                </ul>
              )}
            </section>
          )}

          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0 0 0.6rem' }}>
            Kelimeye tıklayın: maddeye, forma ya da anlama bağlayın.
            <span style={{ marginLeft: '0.6rem', background: '#FBEAEA', color: '#B93A3A', padding: '0 0.4rem', borderRadius: 4 }}>bağlı değil</span>
            <span style={{ marginLeft: '0.3rem', background: '#FDF3E1', color: '#8A5A12', padding: '0 0.4rem', borderRadius: 4 }}>bağlı, yayımlanmamış</span>
            <span style={{ marginLeft: '0.3rem', background: '#E1F5EE', color: '#0F6E56', padding: '0 0.4rem', borderRadius: 4 }}>bağlı</span>
          </p>

          {lines.map((l, i) => {
            const w = l.passage_word.find((x) => x.id === selWord)
            return (
              <LineCard key={l.id} line={l} index={i} count={lines.length} passageId={id} dialogue={dialogue}
                canWrite={canWrite} role={role ?? null} busy={busy} selectedWord={selWord} problems={byLine.get(l.seq) ?? []}
                onSelectWord={setSelWord}
                onMove={(d) => run(reorder('passage_line', moved(lines, i, d).map((x) => x.id)))}
                onRun={run}>
                {w && <WordLinker key={w.id + (w.lexeme_id ?? '') + (w.word_form_id ?? '') + (w.sense_id ?? '')} word={w} lineIds={lineIds}
                  canWrite={canWrite} locale={locale} onClose={() => setSelWord(null)} onRun={run} />}
              </LineCard>
            )
          })}

          {canWrite && (
            <section className="card" style={ui.card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
                <h2 style={{ ...ui.h2, margin: 0 }}>{lines.length + 1}. satır</h2>
                <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setShowPaste(!showPaste)}>
                  {showPaste ? 'Tek satır gir' : 'Birden çok satır yapıştır'}
                </button>
              </div>
              {showPaste ? (
                <>
                  <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0 0 0.4rem' }}>
                    Her satır bir metin satırı olur (Batı harekeli metin olarak). {dialogue && 'Diyalogda "Konuşmacı: metin" biçimi konuşmacıyı ayırır. '}
                    Çeviriler ve yer bilgisi sonra satır satır eklenir.
                  </p>
                  <textarea className="input" dir="rtl" lang="syr" rows={6} style={{ fontSize: '1.3rem', lineHeight: 1.8 }} value={paste}
                    onChange={(e) => setPaste(e.target.value)} />
                  <div style={{ marginTop: '0.5rem' }}>
                    <button className="btn btn-primary btn-sm" onClick={addPasted} disabled={busy || !paste.trim()}>
                      {parsePasted(paste, dialogue).length} satırı ekle
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <LineFields d={newLine} setD={setNewLine} dialogue={dialogue} />
                  <div style={{ marginTop: '0.6rem' }}>
                    <button className="btn btn-primary btn-sm" onClick={addLine} disabled={busy}>Satırı ekle</button>
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}
    </main>
  )
}
