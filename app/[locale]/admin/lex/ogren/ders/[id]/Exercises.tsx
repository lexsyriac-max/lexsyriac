'use client'

import { useState } from 'react'
import {
  lexDb, learningError, reorder, moved, defaultConfig, itemFitsExercise, fitText, pruneConfig,
  EXERCISE_KIND_LABEL, EXERCISE_KIND_HELP, EXERCISE_GROUPS, MEANING_EXERCISES, SCRIPT_EXERCISES, LANGS,
  LETTER_POSITIONS, UNIT_SCRIPT_LABEL,
  type ContentItem, type ExerciseRow, type ExerciseKind, type ExerciseConfig, type ExerciseFit, type Lang,
  type UnitScript, type LetterPos, type ContentLine,
} from '@/lib/lex'
import { POSITION_LABEL } from '@/lib/lexAlphabet'
import { Syr, Field, ui } from '../../../components'
import { StatusControl, MoveButtons } from '../../shared'
import { ItemSummary, itemSyriac, signNames } from './LessonItems'

const LANG_LABEL: Record<Lang, string> = { tr: 'Türkçe', en: 'İngilizce', de: 'Almanca' }
const CHOICE_KINDS: ExerciseKind[] = [
  'multiple_choice', 'listening', 'fill_blank', 'sign_name', 'sign_sound', 'sign_position', 'syllable_choose', 'dialogue_role',
]
const POSITION_KINDS: ExerciseKind[] = ['sign_trace', 'sign_write']

const lineText = (l: ContentLine) => l.west || l.east || l.skeleton
const dialogueSpeakers = (pool: ContentItem[]) =>
  Array.from(new Set(pool.flatMap((i) => (i.lines ?? []).map((l) => l.speaker).filter(Boolean) as string[])))

type Ctx = { fit: ExerciseFit; unitScript: UnitScript | null; syllableCount: number }

// Ayarın bu ders için uyarıları (kaydı engellemez; kural ihlalini veritabanı reddeder)
function warnings(kind: ExerciseKind, c: ExerciseConfig, items: ContentItem[], ctx: Ctx): string[] {
  const pool = (c.items ? items.filter((i) => c.items!.includes(i.id)) : items).filter((i) => itemFitsExercise(ctx.fit, kind, i))
  const w: string[] = []
  if (pool.length === 0) {
    w.push(`Derste bu alıştırmaya uygun içerik yok (uygun: ${fitText(ctx.fit, kind) || '—'}).`)
    return w
  }
  if (kind === 'listening' && !pool.some((i) => i.audio?.length)) w.push('Seçilen içeriğin hiçbirinde ses yok.')
  if ((kind === 'multiple_choice' || kind === 'listening') && pool.length < (c.choices ?? 4))
    w.push(`Seçenek sayısı (${c.choices ?? 4}) içerik sayısından (${pool.length}) fazla; eksik seçenekler başka derslerden gelmez.`)
  if ((kind === 'matching' || kind === 'script_match') && pool.length < 3) w.push('Eşleştirme için en az 3 içerik gerekir.')
  if (kind === 'fill_blank') {
    const missing = pool.filter((i) => i.kind === 'example' && !(c.blanks && i.id in c.blanks)).length
    if (missing) w.push(`${missing} cümlede boşluk seçilmedi; oynatıcı rastgele bir kelime seçer.`)
    const pMissing = pool.filter((i) => i.kind === 'passage' && !Object.keys(c.blanks ?? {}).some((k) => k.startsWith(i.id + ':'))).length
    if (pMissing) w.push(`${pMissing} metinde boşluk seçilmedi; oynatıcı her satırda rastgele bir kelime seçer.`)
  }
  if (kind === 'sign_name') {
    const n = pool.filter((i) => !signNames(i).some((x) => x.name)).length
    if (n) w.push(`${n} işaretin adı girilmemiş.`)
  }
  if (kind === 'sign_sound') {
    const n = pool.filter((i) => !i.audio?.length && !signNames(i).some((x) => x.sound || x.translit)).length
    if (n) w.push(`${n} işaretin ne sesi ne okunuşu var.`)
  }
  if (kind === 'syllable_choose' || kind === 'syllable_decode') {
    if (ctx.syllableCount === 0) w.push('Bu derse kadar öğretilmiş harf × hareke yok: hece tablosu boş. Derse (ya da önceki derslere) hareke ekleyin.')
  }
  if (POSITION_KINDS.includes(kind)) {
    const script = c.script ?? ctx.unitScript ?? 'serto'
    const positions = c.positions ?? ['isolated']
    for (const it of pool) {
      for (const p of positions) {
        if (it.joining === 'right' && (p === 'initial' || p === 'medial')) continue
        if (!it.strokes?.some((k) => k.script === script && k.position === p && k.published))
          w.push(`${it.glyph}: ${UNIT_SCRIPT_LABEL[script]} ${POSITION_LABEL[p].toLowerCase()} biçiminde yayımlanmış yazım kaydı yok.`)
      }
    }
    if (pool.some((i) => i.joining === 'right') && positions.some((p) => p === 'initial' || p === 'medial'))
      w.push('Yalnız sağa bağlanan harflerde başta/ortada biçimi yoktur; oynatıcı bunları atlar.')
  }
  if (kind === 'dialogue_role' && dialogueSpeakers(pool).length < 2) w.push('Diyalogda en az iki konuşmacı olmalı.')
  return w
}

export function Exercises({ lessonId, items, exercises, fit, unitScript, syllableCount, canWrite, canEdit, lessonLocked, busy, onRun }: {
  lessonId: string; items: ContentItem[]; exercises: ExerciseRow[]; fit: ExerciseFit; unitScript: UnitScript | null
  syllableCount: number; canWrite: boolean; canEdit: boolean
  lessonLocked: boolean; busy: boolean; onRun: (p: PromiseLike<string>, ok?: string) => Promise<void>
}) {
  const [kind, setKind] = useState<ExerciseKind>('flashcard')
  const [open, setOpen] = useState<string | null>(null)
  const ctx: Ctx = { fit, unitScript, syllableCount }
  const fitCount = (k: ExerciseKind) => items.filter((i) => itemFitsExercise(fit, k, i)).length

  async function create() {
    let newId = ''
    await onRun(lexDb().from('exercise').insert({ lesson_id: lessonId, kind, config: defaultConfig(kind), title: EXERCISE_KIND_LABEL[kind] })
      .select('id').single().then(({ data, error: e }) => { newId = data?.id ?? ''; return learningError(e) }))
    if (newId) setOpen(newId)
  }

  return (
    <section className="card" style={ui.card}>
      <h2 style={ui.h2}>Alıştırmalar <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>({exercises.length})</span></h2>
      <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Alıştırma, dersin içerik satırlarını kullanır; kelime kopyalanmaz. Hangi türün hangi içerikle çalıştığı veritabanındaki tek tablodan okunur.
        Ziyaretçi yalnız yayımlanmış alıştırmayı görür.
      </p>
      {exercises.map((ex, i) => (
        <ExerciseCard key={ex.id} ex={ex} index={i} count={exercises.length} items={items} ctx={ctx}
          canWrite={canWrite} canEdit={canEdit} busy={busy} open={open === ex.id}
          onToggle={() => setOpen(open === ex.id ? null : ex.id)}
          onMove={(d) => onRun(reorder('exercise', moved(exercises, i, d).map((x) => x.id)))}
          onRun={onRun} />
      ))}
      {canWrite && (
        <div style={{ marginTop: '0.75rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="input" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as ExerciseKind)}>
              {EXERCISE_GROUPS.map(([g, kinds]) => (
                <optgroup key={g} label={g}>
                  {kinds.map((k) => (
                    <option key={k} value={k}>{EXERCISE_KIND_LABEL[k]}{fitCount(k) ? ` (${fitCount(k)})` : ' — derste uygun içerik yok'}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={create}>+ Alıştırma</button>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: '0.35rem 0 0' }}>
            {EXERCISE_KIND_HELP[kind]} <span style={{ color: 'var(--color-text-subtle)' }}>Uygun içerik: {fitText(fit, kind) || '—'}.</span>
          </p>
        </div>
      )}
      {lessonLocked && <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>Ders kilitli olsa da taslak alıştırmalar düzenlenebilir.</p>}
    </section>
  )
}

function ExerciseCard({ ex, index, count, items, ctx, canWrite, canEdit, busy, open, onToggle, onMove, onRun }: {
  ex: ExerciseRow; index: number; count: number; items: ContentItem[]; ctx: Ctx; canWrite: boolean; canEdit: boolean; busy: boolean
  open: boolean; onToggle: () => void; onMove: (d: -1 | 1) => void; onRun: (p: PromiseLike<string>, ok?: string) => Promise<void>
}) {
  const [c, setC] = useState<ExerciseConfig>(ex.config ?? {})
  const [title, setTitle] = useState(ex.title ?? '')
  const [instructions, setInstructions] = useState(ex.instructions ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const locked = (ex.status === 'reviewed' || ex.status === 'published') && !canEdit
  const editable = canWrite && !locked
  const k = ex.kind
  const fitting = items.filter((i) => itemFitsExercise(ctx.fit, k, i))
  const pool = c.items ? fitting.filter((i) => c.items!.includes(i.id)) : fitting
  const warn = warnings(k, c, items, ctx)

  function set<K extends keyof ExerciseConfig>(key: K, v: ExerciseConfig[K] | undefined) {
    const n = { ...c }
    if (v === undefined) delete n[key]; else n[key] = v
    setC(n)
  }
  function setBlank(key: string, n: number | undefined) {
    const b = { ...(c.blanks ?? {}) }
    if (n === undefined) delete b[key]; else b[key] = n
    set('blanks', b)
  }
  function toggleItem(id: string) {
    const cur = c.items ?? fitting.map((i) => i.id)
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : fitting.filter((i) => cur.includes(i.id) || i.id === id).map((i) => i.id)
    setC(pruneConfig({ ...c, items: next }, next))
  }
  function save() {
    const cfg = { ...c }
    if (cfg.items && cfg.items.length === 0) return onRun(Promise.resolve('En az bir içerik seçin veya "Dersin bütün uygun içeriği"ni işaretleyin.'))
    if (POSITION_KINDS.includes(k) && !(cfg.positions?.length)) return onRun(Promise.resolve('En az bir konum seçin.'))
    return onRun(lexDb().from('exercise').update({ config: cfg, title: title.trim() || null, instructions: instructions.trim() || null })
      .eq('id', ex.id).then(({ error: e }) => learningError(e)), 'Alıştırma kaydedildi.')
  }
  async function remove() {
    setConfirmDelete(false)
    await onRun(lexDb().from('exercise').delete().eq('id', ex.id).select('id').single()
      .then(({ error: e }) => e ? (e.code === 'PGRST116' ? 'Silinemedi: silme yalnız admin yetkisiyle yapılır.' : learningError(e)) : ''))
  }

  const num = (key: 'choices' | 'pairs' | 'count' | 'repeat', min: number, max: number, label: string) => (
    <Field label={`${label} (${min}–${max})`}>
      <input className="input" type="number" min={min} max={max} value={c[key] ?? ''} disabled={!editable} style={{ width: 90 }}
        onChange={(e) => set(key, e.target.value === '' ? undefined : Math.max(min, Math.min(max, Math.round(Number(e.target.value)))))} />
    </Field>
  )
  const ratio = (key: 'min_cover' | 'max_spill', label: string) => (
    <Field label={label}>
      <input className="input" type="number" min={0} max={1} step={0.05} value={c[key] ?? ''} disabled={!editable} style={{ width: 90 }}
        placeholder="varsayılan"
        onChange={(e) => set(key, e.target.value === '' ? undefined : Math.max(0, Math.min(1, Number(e.target.value))))} />
    </Field>
  )
  function select<K extends keyof ExerciseConfig>(key: K, label: string, opts: [string, string][], def?: string) {
    return (
      <Field label={label}>
        <select className="input" value={(c[key] as string | undefined) ?? def ?? ''} disabled={!editable}
          onChange={(e) => set(key, (e.target.value || undefined) as ExerciseConfig[K] | undefined)}>
          {opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </Field>
    )
  }
  const speakers = dialogueSpeakers(pool)

  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.6rem 0.75rem', marginBottom: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--color-text-subtle)', fontSize: '0.85rem' }}>{ex.seq}.</span>
        <strong>{ex.title || EXERCISE_KIND_LABEL[k]}</strong>
        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{EXERCISE_KIND_LABEL[k]} · {pool.length} içerik</span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
          <StatusControl status={ex.status} canEdit={canEdit} busy={busy}
            onChange={(s) => onRun(lexDb().from('exercise').update({ status: s }).eq('id', ex.id).then(({ error: e }) => learningError(e)))} />
          {canWrite && <MoveButtons index={index} count={count} disabled={busy} onMove={onMove} />}
          <button className="btn btn-ghost btn-sm" onClick={onToggle}>{open ? 'Kapat' : editable ? 'Düzenle' : 'Ayrıntı'}</button>
        </span>
      </div>

      {open && (
        <div style={{ marginTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={ui.grid}>
            <Field label="Başlık"><input className="input" value={title} disabled={!editable} onChange={(e) => setTitle(e.target.value)} /></Field>
            {MEANING_EXERCISES.includes(k) && select('lang', 'Anlam / çeviri dili', LANGS.map((l) => [l, LANG_LABEL[l]]), 'tr')}
            {SCRIPT_EXERCISES.includes(k) && select('script', 'Yazı', [
              ['', `Ünitenin yazısı (${UNIT_SCRIPT_LABEL[ctx.unitScript ?? 'serto']})`], ['serto', 'Serto'], ['estrangelo', 'Estrangelo'],
            ])}
            {k === 'flashcard' && select('front', 'Kartın ön yüzü', [['syriac', 'Süryanice'], ['meaning', 'Anlam']], 'syriac')}
            {(k === 'multiple_choice' || k === 'matching') && select('direction', 'Yön',
              [['syr_to_meaning', 'Süryanice → anlam'], ['meaning_to_syr', 'Anlam → Süryanice']], 'syr_to_meaning')}
            {k === 'syllable_choose' && select('direction', 'Yön',
              [['glyph_to_translit', 'Hece → okunuş'], ['translit_to_glyph', 'Okunuş → hece']], 'glyph_to_translit')}
            {CHOICE_KINDS.includes(k) && num('choices', 2, 6, 'Seçenek sayısı')}
            {(k === 'matching' || k === 'script_match') && num('pairs', 3, 8, 'Bir turda çift')}
            {k === 'syllable_decode' && num('count', 3, 12, 'Hece sayısı')}
            {k === 'sign_trace' && num('repeat', 1, 5, 'Tekrar')}
            {k === 'sign_trace' && ratio('min_cover', 'En az örtüşme (0–1)')}
            {k === 'sign_trace' && ratio('max_spill', 'En çok taşma (0–1)')}
            {k === 'sign_write' && select('prompt', 'Öğrenciye verilen', [['name', 'Harfin adı'], ['sound', 'Harfin sesi']], 'name')}
            {k === 'word_decode' && select('vocalization', 'Hareke', [['west', 'Batı'], ['east', 'Doğu'], ['none', 'Harekesiz']], 'west')}
            {k === 'word_decode' && select('reveal', 'Çözüm', [['letters', 'Harf harf'], ['whole', 'Bütün kelime']], 'letters')}
            {k === 'dialogue_role' && select('speaker', 'Öğrencinin rolü', [['', 'Öğrenci seçer'], ...speakers.map((s) => [s, s] as [string, string])])}
            {k === 'reading' && (
              <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={c.show_translation ?? true} disabled={!editable} onChange={(e) => set('show_translation', e.target.checked)} />
                Çeviri gösterilsin
              </label>
            )}
            {k === 'dialogue_role' && (
              <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={c.audio_only ?? false} disabled={!editable} onChange={(e) => set('audio_only', e.target.checked)} />
                Öteki konuşmacının satırı yalnız sesle
              </label>
            )}
          </div>
          {POSITION_KINDS.includes(k) && (
            <Field label="Konumlar">
              <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                {LETTER_POSITIONS.map((p) => {
                  const cur = c.positions ?? []
                  return (
                    <label key={p} style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                      <input type="checkbox" checked={cur.includes(p)} disabled={!editable}
                        onChange={() => set('positions', (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p])
                          .sort((a, b) => LETTER_POSITIONS.indexOf(a) - LETTER_POSITIONS.indexOf(b)) as LetterPos[])} />
                      {POSITION_LABEL[p]}
                    </label>
                  )
                })}
              </div>
            </Field>
          )}
          <Field label="Yönerge (öğrenciye)">
            <input className="input" value={instructions} disabled={!editable} placeholder={EXERCISE_KIND_HELP[k]} onChange={(e) => setInstructions(e.target.value)} />
          </Field>

          <div>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', marginBottom: '0.3rem' }}>
              <input type="checkbox" checked={!c.items} disabled={!editable}
                onChange={(e) => set('items', e.target.checked ? undefined : fitting.map((i) => i.id))} />
              Dersin bütün uygun içeriği ({fitting.length}; sonradan eklenenler de dahil)
            </label>
            {fitting.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', margin: 0 }}>
                Bu tür şu içeriklerle çalışır: {fitText(ctx.fit, k) || '—'}{k === 'dialogue_order' || k === 'dialogue_role' ? ' (yalnız diyalog)' : ''}.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {fitting.map((it) => {
                  const on = !c.items || c.items.includes(it.id)
                  return (
                    <div key={it.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', opacity: on ? 1 : 0.5 }}>
                      <input type="checkbox" style={{ marginTop: '0.5rem' }} checked={on} disabled={!editable || !c.items} onChange={() => toggleItem(it.id)} />
                      <div style={{ flex: 1 }}>
                        <ItemSummary it={it} />
                        {k === 'fill_blank' && on && it.kind === 'example' && (
                          <BlankPicker text={itemSyriac(it)} value={c.blanks?.[it.id]} disabled={!editable}
                            onChange={(n) => setBlank(it.id, n)} />
                        )}
                        {k === 'fill_blank' && on && it.kind === 'passage' && (it.lines ?? []).map((l) => (
                          <div key={l.line_id} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-subtle)', minWidth: 22 }}>{l.seq}.</span>
                            <WordButtons words={(l.words ?? []).map((w) => ({ seq: w.seq, text: w.surface }))}
                              value={c.blanks?.[`${it.id}:${l.seq}`]} disabled={!editable}
                              onChange={(n) => setBlank(`${it.id}:${l.seq}`, n)} />
                          </div>
                        ))}
                        {k === 'dialogue_order' && on && it.kind === 'passage' && (
                          <LinePicker lines={it.lines ?? []} value={c.lines?.[it.id]} disabled={!editable}
                            onChange={(v) => {
                              const n = { ...(c.lines ?? {}) }
                              if (v === undefined) delete n[it.id]; else n[it.id] = v
                              set('lines', Object.keys(n).length ? n : undefined)
                            }} />
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {warn.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.8rem', color: 'var(--color-warning, #9A6B00)' }}>
              {warn.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {editable && <button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>Kaydet</button>}
            {canEdit && (confirmDelete ? (
              <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.82rem' }}>
                Alıştırma silinsin mi?
                <button className="btn btn-ghost btn-sm" style={{ color: 'var(--color-danger)' }} disabled={busy} onClick={remove}>Evet, sil</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>Vazgeç</button>
              </span>
            ) : (
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', color: 'var(--color-danger)' }} disabled={busy} onClick={() => setConfirmDelete(true)}>Sil</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )

}

// Boşluk: cümlenin kelimelerinden biri seçilir (0'dan sayılır)
function BlankPicker({ text, value, disabled, onChange }: {
  text: string; value: number | undefined; disabled: boolean; onChange: (n: number | undefined) => void
}) {
  const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ seq: i, text: w }))
  return <WordButtons words={words} value={value} disabled={disabled} onChange={onChange} />
}

function WordButtons({ words, value, disabled, onChange }: {
  words: { seq: number; text: string }[]; value: number | undefined; disabled: boolean; onChange: (n: number | undefined) => void
}) {
  return (
    <div dir="rtl" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginTop: '0.25rem' }}>
      {words.map((w) => (
        <button key={w.seq} type="button" disabled={disabled} className={`btn btn-sm ${value === w.seq ? 'btn-accent' : 'btn-ghost'}`}
          style={{ minHeight: 32, padding: '0 0.5rem' }} onClick={() => onChange(value === w.seq ? undefined : w.seq)}>
          <Syr size="1.1rem">{value === w.seq ? '____' : w.text}</Syr>
        </button>
      ))}
      <span dir="ltr" style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', alignSelf: 'center' }}>
        {words.length ? 'boşluk olacak kelimeye dokunun' : 'satırda kelime yok'}
      </span>
    </div>
  )
}

// Diyalog sıralama: hangi satırlar karışık verilecek (seçilmezse bütün satırlar)
function LinePicker({ lines, value, disabled, onChange }: {
  lines: ContentLine[]; value: number[] | undefined; disabled: boolean; onChange: (v: number[] | undefined) => void
}) {
  const all = !value
  return (
    <div style={{ marginTop: '0.3rem', fontSize: '0.85rem' }}>
      <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
        <input type="checkbox" checked={all} disabled={disabled} onChange={(e) => onChange(e.target.checked ? undefined : lines.map((l) => l.seq))} />
        Bütün satırlar ({lines.length})
      </label>
      {!all && lines.map((l) => {
        const on = value!.includes(l.seq)
        return (
          <label key={l.line_id} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', opacity: on ? 1 : 0.55 }}>
            <input type="checkbox" checked={on} disabled={disabled}
              onChange={() => {
                const next = on ? value!.filter((x) => x !== l.seq) : [...value!, l.seq].sort((a, b) => a - b)
                onChange(next.length ? next : undefined)
              }} />
            <span style={{ color: 'var(--color-text-subtle)', minWidth: 22 }}>{l.seq}.</span>
            {l.speaker && <strong>{l.speaker}:</strong>}
            <Syr size="1.05rem">{lineText(l)}</Syr>
          </label>
        )
      })}
    </div>
  )
}
