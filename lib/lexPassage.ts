// Metinler (012: lex.passage, passage_line, passage_line_translation, passage_word)
// Diyalog ve okuma metni; satır satır harekeli metin, çeviri, ses ve kelime bağlantısı.
import { lexDb, explainError, syrSkeleton, type Status, type Lang } from './lex'

export type PassageKind = 'dialogue' | 'reading'
export const PASSAGE_KIND_LABEL: Record<PassageKind, string> = { dialogue: 'Diyalog', reading: 'Okuma metni' }

export type Passage = {
  id: string
  kind: PassageKind
  title_tr: string
  title_en: string | null
  purpose: string | null
  category_code: string | null
  variety_code: string
  level: string | null
  source_work_id: string | null
  locus: string | null
  is_constructed: boolean
  source_note: string | null
  status: Status
  origin: string
  updated_at: string
}
export const PASSAGE_SELECT =
  'id,kind,title_tr,title_en,purpose,category_code,variety_code,level,source_work_id,locus,is_constructed,source_note,status,origin,updated_at'

export type PassageWord = {
  id: string
  line_id: string
  seq: number
  surface_raw: string
  surface_skeleton: string
  lexeme_id: string | null
  word_form_id: string | null
  sense_id: string | null
  note: string | null
  lexeme: { id: string; lemma_west: string | null; lemma_east: string | null; lemma_skeleton: string; pos: string; status: Status } | null
  word_form: { id: string; form_west: string | null; form_east: string | null; form_skeleton: string; status: Status;
    verb_form: string | null; person: string | null; number: string | null; gender: string | null; state: string | null } | null
  sense: { id: string; sense_no: number; status: Status; gloss: { lang: string; text: string; is_primary: boolean }[] } | null
}
const WORD_SELECT =
  'id,line_id,seq,surface_raw,surface_skeleton,lexeme_id,word_form_id,sense_id,note,' +
  'lexeme:lexeme_id(id,lemma_west,lemma_east,lemma_skeleton,pos,status),' +
  'word_form:word_form_id(id,form_west,form_east,form_skeleton,status,verb_form,person,number,gender,state),' +
  'sense:sense_id(id,sense_no,status,gloss(lang,text,is_primary))'

export type PassageLine = {
  id: string
  passage_id: string
  seq: number
  speaker: string | null
  locus: string | null
  text_skeleton: string
  text_west: string | null
  text_east: string | null
  transliteration: string | null
  passage_line_translation: { lang: Lang; text: string }[]
  passage_word: PassageWord[]
}
const LINE_SELECT =
  'id,passage_id,seq,speaker,locus,text_skeleton,text_west,text_east,transliteration,' +
  'passage_line_translation(lang,text),passage_word(' + WORD_SELECT + ')'

export type PassageProblem = { line_seq: number | null; word_seq: number | null; problem: string }

export function passageError(e: { code?: string; message?: string } | null): string {
  if (!e) return ''
  const m = e.message ?? ''
  if (/passage_line_(west|east)_matches/.test(m)) return 'Harekeli metnin iskeleti satırın iskeletiyle uyuşmuyor (Batı ve Doğu aynı harfleri taşımalı).'
  if (/passage_constructed_note/.test(m)) return 'Kurulmuş (kaynaksız) metinde kaynak notu zorunlu: kim kurdu, neye dayanarak.'
  if (/title_tr/.test(m) && e.code === '23514') return 'Türkçe başlık gerekli.'
  if (e.code === '23503' && /lesson_item/.test(m)) return 'Bu metin bir derste kullanılıyor; önce dersten çıkarın.'
  if (e.code === '23505') return 'Sıra çakıştı; sayfayı yenileyip tekrar deneyin.'
  if ((e.code === '23514' || e.code === '23503' || e.code === '42501' || e.code === '22023') && m && !/violates/.test(m)) return m
  return explainError(e)
}

export async function fetchPassages(): Promise<{ rows: (Passage & { passage_line: { count: number }[] })[]; error: string }> {
  const { data, error } = await lexDb().from('passage').select(PASSAGE_SELECT + ',passage_line(count)')
    .order('updated_at', { ascending: false })
  return { rows: (data ?? []) as unknown as (Passage & { passage_line: { count: number }[] })[], error: passageError(error) }
}

export type LoadedPassage = { passage: Passage | null; lines: PassageLine[]; problems: PassageProblem[]; error: string }

export async function fetchPassage(id: string): Promise<LoadedPassage> {
  const db = lexDb()
  const [p, l, q] = await Promise.all([
    db.from('passage').select(PASSAGE_SELECT).eq('id', id).maybeSingle(),
    db.from('passage_line').select(LINE_SELECT).eq('passage_id', id).order('seq'),
    db.rpc('passage_problems', { p_passage: id }),
  ])
  const lines = ((l.data ?? []) as unknown as PassageLine[]).map((x) => ({
    ...x, passage_word: [...(x.passage_word ?? [])].sort((a, b) => a.seq - b.seq),
  }))
  return {
    passage: (p.data as unknown as Passage | null) ?? null,
    lines,
    problems: (q.data as PassageProblem[] | null) ?? [],
    error: [p.error, l.error, q.error].filter(Boolean).map((e) => passageError(e)).join(' · '),
  }
}

export type LineDraft = {
  speaker: string
  locus: string
  text_west: string
  text_east: string
  transliteration: string
  tr: string
  en: string
  de: string
}

export function lineDraft(l?: PassageLine): LineDraft {
  const t = (lang: Lang) => l?.passage_line_translation.find((x) => x.lang === lang)?.text ?? ''
  return {
    speaker: l?.speaker ?? '', locus: l?.locus ?? '',
    text_west: l?.text_west ?? '', text_east: l?.text_east ?? '', transliteration: l?.transliteration ?? '',
    tr: t('tr'), en: t('en'), de: t('de'),
  }
}

// İstemci denetimi (veritabanı da denetler)
export function lineProblem(d: LineDraft): string {
  const w = syrSkeleton(d.text_west), e = syrSkeleton(d.text_east)
  if (!w && !e) return 'Batı ya da Doğu harekeli metinden en az biri gerekli.'
  if (w && e && w !== e) return 'Batı ve Doğu metinlerinin ünsüz iskeleti farklı.'
  return ''
}

// Satırı yaz (ekle ya da güncelle), sonra çevirileri. Kelimelere bölme veritabanında
// (lex.split_line tetikleyicisi): aynı iskeletli kelimelerin bağlantısı korunur.
export async function saveLine(passageId: string, d: LineDraft, lineId?: string, isDialogue = true): Promise<{ id?: string; error: string }> {
  const bad = lineProblem(d)
  if (bad) return { error: bad }
  const row = {
    speaker: isDialogue ? d.speaker.trim() || null : null,
    locus: d.locus.trim() || null,
    text_skeleton: syrSkeleton(d.text_west) || syrSkeleton(d.text_east),
    text_west: d.text_west.normalize('NFC').trim() || null,
    text_east: d.text_east.normalize('NFC').trim() || null,
    transliteration: d.transliteration.trim() || null,
  }
  const db = lexDb()
  let id = lineId
  if (id) {
    const { error } = await db.from('passage_line').update(row).eq('id', id)
    if (error) return { error: passageError(error) }
  } else {
    const { data, error } = await db.from('passage_line').insert({ passage_id: passageId, ...row }).select('id').single()
    if (error) return { error: passageError(error) }
    id = (data as { id: string }).id
  }
  const up: { line_id: string; lang: Lang; text: string }[] = []
  const del: Lang[] = []
  for (const lang of ['tr', 'en', 'de'] as Lang[]) {
    const t = d[lang].trim()
    if (t) up.push({ line_id: id, lang, text: t }); else del.push(lang)
  }
  if (up.length) {
    const { error } = await db.from('passage_line_translation').upsert(up, { onConflict: 'line_id,lang' })
    if (error) return { id, error: 'Satır kaydedildi, çeviri yazılamadı: ' + passageError(error) }
  }
  if (del.length && lineId) {
    const { error } = await db.from('passage_line_translation').delete().eq('line_id', id).in('lang', del)
    if (error) return { id, error: 'Satır kaydedildi, boş çeviri silinemedi: ' + passageError(error) }
  }
  return { id, error: '' }
}

export type WordLink = { lexeme_id: string | null; word_form_id: string | null; sense_id: string | null }

export async function linkWord(wordId: string, link: WordLink, note?: string | null): Promise<string> {
  const row: Record<string, string | null> = { ...link }
  if (note !== undefined) row.note = note
  const { error } = await lexDb().from('passage_word').update(row).eq('id', wordId)
  return passageError(error)
}

// Aynı metinde aynı iskeletli, henüz bağlanmamış kelimelere aynı bağlantı
export async function linkSameInPassage(lineIds: string[], skeleton: string, link: WordLink): Promise<{ n: number; error: string }> {
  if (!lineIds.length || !link.lexeme_id) return { n: 0, error: '' }
  const { error, count } = await lexDb().from('passage_word').update(link, { count: 'exact' })
    .in('line_id', lineIds).eq('surface_skeleton', skeleton).is('lexeme_id', null)
  return { n: count ?? 0, error: passageError(error) }
}

// Öneri: başka metinlerde aynı iskeletli kelimenin bağlantıları (sık kullanılan önce)
export type LinkSuggestion = WordLink & { count: number; word: PassageWord }
export async function linkSuggestions(skeleton: string, exceptId: string): Promise<LinkSuggestion[]> {
  const { data } = await lexDb().from('passage_word').select(WORD_SELECT)
    .eq('surface_skeleton', skeleton).not('lexeme_id', 'is', null).neq('id', exceptId).limit(200)
  const m = new Map<string, LinkSuggestion>()
  for (const w of (data ?? []) as unknown as PassageWord[]) {
    const k = [w.lexeme_id, w.word_form_id, w.sense_id].join('|')
    const cur = m.get(k)
    if (cur) cur.count++
    else m.set(k, { lexeme_id: w.lexeme_id, word_form_id: w.word_form_id, sense_id: w.sense_id, count: 1, word: w })
  }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 6)
}

// Bağlama adayları: iskeleti aynı formlar ve maddeler (anlamlarıyla)
export type LexCandidate = {
  id: string; lemma_west: string | null; lemma_east: string | null; lemma_skeleton: string; pos: string; status: Status
  sense: { id: string; sense_no: number; status: Status; gloss: { lang: string; text: string; is_primary: boolean }[] }[]
}
export type FormCandidate = {
  id: string; lexeme_id: string; form_west: string | null; form_east: string | null; form_skeleton: string; status: Status
  verb_form: string | null; person: string | null; number: string | null; gender: string | null; state: string | null
  lexeme: LexCandidate | null
}
const CAND_LEX = 'id,lemma_west,lemma_east,lemma_skeleton,pos,status,sense(id,sense_no,status,gloss(lang,text,is_primary))'

export async function linkCandidates(term: string, exact: boolean): Promise<{ forms: FormCandidate[]; lexemes: LexCandidate[]; error: string }> {
  const skel = syrSkeleton(term)
  if (!skel) return { forms: [], lexemes: [], error: '' }
  const db = lexDb()
  const [f, x] = await Promise.all([
    (exact ? db.from('word_form').select(`id,lexeme_id,form_west,form_east,form_skeleton,status,verb_form,person,number,gender,state,lexeme:lexeme_id(${CAND_LEX})`).eq('form_skeleton', skel)
      : db.from('word_form').select(`id,lexeme_id,form_west,form_east,form_skeleton,status,verb_form,person,number,gender,state,lexeme:lexeme_id(${CAND_LEX})`).ilike('form_skeleton', `%${skel}%`)).limit(30),
    (exact ? db.from('lexeme').select(CAND_LEX).eq('lemma_skeleton', skel)
      : db.from('lexeme').select(CAND_LEX).ilike('lemma_skeleton', `%${skel}%`)).order('lemma_skeleton').limit(30),
  ])
  return {
    forms: (f.data ?? []) as unknown as FormCandidate[],
    lexemes: (x.data ?? []) as unknown as LexCandidate[],
    error: [f.error, x.error].filter(Boolean).map((e) => passageError(e)).join(' · '),
  }
}

export const glossText = (g: { lang: string; text: string; is_primary: boolean }[] | undefined, lang = 'tr') =>
  (g ?? []).filter((x) => x.lang === lang).sort((a, b) => Number(b.is_primary) - Number(a.is_primary))[0]?.text
  ?? (g ?? [])[0]?.text ?? ''

// Kelime bağlantısının durumu (passage_problems ile aynı sıra)
export type WordState = 'unlinked' | 'unpublished' | 'ok'
export function wordState(w: PassageWord): WordState {
  if (!w.lexeme_id) return 'unlinked'
  if (w.lexeme && w.lexeme.status !== 'published') return 'unpublished'
  if (w.word_form && w.word_form.status !== 'published') return 'unpublished'
  if (w.sense && w.sense.status !== 'published') return 'unpublished'
  return 'ok'
}
export const WORD_STATE_STYLE: Record<WordState, { bg: string; fg: string; border: string; label: string }> = {
  unlinked: { bg: '#FBEAEA', fg: '#B93A3A', border: '#E7B4B4', label: 'bağlı değil' },
  unpublished: { bg: '#FDF3E1', fg: '#8A5A12', border: '#EBCF9C', label: 'bağlı, yayımlanmamış' },
  ok: { bg: '#E1F5EE', fg: '#0F6E56', border: '#A9DCC8', label: 'bağlı' },
}

export function problemText(p: PassageProblem): string {
  if (p.line_seq === null) return p.problem
  if (p.word_seq === null) return `${p.line_seq}. satır: ${p.problem}`
  return `${p.line_seq}. satır, ${p.word_seq + 1}. kelime: ${p.problem}`
}
