// Dilbilgisi konuları (012: lex.grammar_topic, grammar_topic_text, grammar_topic_link)
// Konu ağacı; TR/EN/DE başlık ve açıklama; çekim sınıfı, örnek, madde, ilgili konu,
// işaret ve form özelliği bağlantıları. Açıklama metni Kadir'in ya da basılı kaynaktandır.
import { lexDb, explainError, isSyriac, syrSkeleton, safeTerm, type Status, type Lang } from './lex'

export type GrammarTopic = {
  id: string
  slug: string
  pos: string | null
  parent_id: string | null
  level: string | null
  source_work_id: string | null
  locus: string | null
  source_note: string | null
  status: Status
  origin: string
  updated_at: string
}
export const TOPIC_SELECT = 'id,slug,pos,parent_id,level,source_work_id,locus,source_note,status,origin,updated_at'

export type TopicText = { lang: Lang; title: string; body: string | null }
export type TopicRow = GrammarTopic & { grammar_topic_text: TopicText[]; grammar_topic_link: { count: number }[] }

export type Feature = Partial<Record<FeatureKey, string>>
export type TopicLink = {
  id: string
  topic_id: string
  paradigm_class_id: string | null
  example_id: string | null
  lexeme_id: string | null
  related_topic_id: string | null
  script_sign_id: string | null
  feature: Feature | null
  note: string | null
  created_at: string
  paradigm_class: { id: string; code: string; label: string | null; status: Status } | null
  example: { id: string; text_skeleton: string; text_west: string | null; text_east: string | null; status: Status;
    example_translation: { lang: string; text: string }[] } | null
  lexeme: { id: string; lemma_skeleton: string; lemma_west: string | null; lemma_east: string | null; pos: string; status: Status } | null
  related: { id: string; slug: string; status: Status; grammar_topic_text: { lang: string; title: string }[] } | null
  script_sign: { id: string; kind: string; glyph: string; name_latin_west: string | null; name_latin_east: string | null; status: Status } | null
}
const LINK_SELECT =
  'id,topic_id,paradigm_class_id,example_id,lexeme_id,related_topic_id,script_sign_id,feature,note,created_at,' +
  'paradigm_class:paradigm_class_id(id,code,label,status),' +
  'example:example_id(id,text_skeleton,text_west,text_east,status,example_translation(lang,text)),' +
  'lexeme:lexeme_id(id,lemma_skeleton,lemma_west,lemma_east,pos,status),' +
  'related:related_topic_id(id,slug,status,grammar_topic_text(lang,title)),' +
  'script_sign:script_sign_id(id,kind,glyph,name_latin_west,name_latin_east,status)'

export type LinkKind = 'paradigm' | 'example' | 'lexeme' | 'topic' | 'sign' | 'feature'
export const LINK_KIND_LABEL: Record<LinkKind, string> = {
  paradigm: 'Çekim sınıfı', example: 'Örnek cümle', lexeme: 'Madde', topic: 'İlgili konu', sign: 'İşaret', feature: 'Form özelliği',
}
export const LINK_KINDS: LinkKind[] = ['paradigm', 'example', 'lexeme', 'topic', 'sign', 'feature']
export function linkKind(l: TopicLink): LinkKind {
  if (l.paradigm_class_id) return 'paradigm'
  if (l.example_id) return 'example'
  if (l.lexeme_id) return 'lexeme'
  if (l.related_topic_id) return 'topic'
  if (l.script_sign_id) return 'sign'
  return 'feature'
}

// Form özelliği: anahtarlar ve değerler veritabanındaki denetimle aynı (lex.tg_topic_link_check)
export type FeatureKey =
  | 'verb_form' | 'stem_code' | 'person' | 'number' | 'gender' | 'state' | 'suffix_person' | 'suffix_number' | 'suffix_gender'
export const FEATURE_KEYS: FeatureKey[] =
  ['verb_form', 'stem_code', 'person', 'number', 'gender', 'state', 'suffix_person', 'suffix_number', 'suffix_gender']
export const FEATURE_KEY_LABEL: Record<FeatureKey, string> = {
  verb_form: 'Fiil biçimi', stem_code: 'Gövde', person: 'Kişi', number: 'Sayı', gender: 'Cins', state: 'Durum (state)',
  suffix_person: 'Ek: kişi', suffix_number: 'Ek: sayı', suffix_gender: 'Ek: cins',
}
const PERSON_V: Record<string, string> = { first: '1. kişi', second: '2. kişi', third: '3. kişi' }
const NUMBER_V: Record<string, string> = { singular: 'Tekil', plural: 'Çoğul' }
const GENDER_V: Record<string, string> = { masculine: 'Eril', feminine: 'Dişil', common: 'Ortak' }
export const FEATURE_VALUES: Record<Exclude<FeatureKey, 'stem_code'>, Record<string, string>> = {
  verb_form: {
    perfect: 'Mazi', imperfect: 'Muzari', imperative: 'Emir', infinitive: 'Mastar',
    active_participle: 'Etken ortaç', passive_participle: 'Edilgen ortaç',
  },
  person: PERSON_V, number: NUMBER_V, gender: GENDER_V,
  state: { absolute: 'Mutlak', construct: 'İzafet', emphatic: 'Belirli' },
  suffix_person: PERSON_V, suffix_number: NUMBER_V, suffix_gender: GENDER_V,
}
export function featureText(f: Feature | null, stems: Record<string, string> = {}): string {
  if (!f) return ''
  return FEATURE_KEYS.filter((k) => f[k]).map((k) => {
    const v = f[k] as string
    const shown = k === 'stem_code' ? stems[v] ?? v : FEATURE_VALUES[k][v] ?? v
    return `${FEATURE_KEY_LABEL[k]}: ${shown}`
  }).join(' · ')
}

export function topicError(e: { code?: string; message?: string } | null): string {
  if (!e) return ''
  const m = e.message ?? ''
  if (e.code === '23505' && /slug/.test(m)) return 'Bu kısa ad (slug) başka bir konuda kullanılıyor.'
  if (/slug_check|grammar_topic_slug/.test(m)) return 'Kısa ad küçük harf ya da rakamla başlamalı; yalnız küçük harf (a–z), rakam ve - içerebilir.'
  if (/grammar_topic_not_self/.test(m)) return 'Konu kendi altına konamaz.'
  if (/grammar_topic_link_one_target/.test(m)) return 'Bir bağlantı tek bir hedef taşır.'
  if (/title/.test(m) && e.code === '23514') return 'Başlık boş olamaz.'
  if (e.code === '23503' && /lesson_item/.test(m)) return 'Bu konu bir derste kullanılıyor; önce dersten çıkarın.'
  if ((e.code === '23514' || e.code === '22023' || e.code === '42501') && m && !/violates/.test(m)) return m
  return explainError(e)
}

// Türkçe başlıktan kısa ad önerisi
export function slugify(t: string): string {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }
  return t.toLocaleLowerCase('tr').split('').map((c) => map[c] ?? c).join('')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
}
export const TOPIC_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/

export function topicTitle(texts: { lang: string; title: string }[] | undefined, lang: Lang = 'tr'): string {
  const t = texts ?? []
  return t.find((x) => x.lang === lang)?.title ?? t.find((x) => x.lang === 'tr')?.title ?? t.find((x) => x.lang === 'en')?.title ?? t[0]?.title ?? ''
}

export type TopicNode = TopicRow & { depth: number; title: string; path: string }

// Ağacı düzleştir (üst → alt, başlığa göre). Döngü olsa bile sonlanır.
export function flattenTopics(rows: TopicRow[]): TopicNode[] {
  const ids = new Set(rows.map((r) => r.id))
  const byParent = new Map<string | null, TopicRow[]>()
  for (const r of rows) {
    const p = r.parent_id && ids.has(r.parent_id) ? r.parent_id : null
    byParent.set(p, [...(byParent.get(p) ?? []), r])
  }
  const out: TopicNode[] = []
  const seen = new Set<string>()
  const walk = (parent: string | null, depth: number, path: string) => {
    const kids = (byParent.get(parent) ?? []).map((r) => ({ r, title: topicTitle(r.grammar_topic_text) || r.slug }))
      .sort((a, b) => a.title.localeCompare(b.title, 'tr'))
    for (const { r, title } of kids) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      const p = path ? `${path} › ${title}` : title
      out.push({ ...r, depth, title, path: p })
      walk(r.id, depth + 1, p)
    }
  }
  walk(null, 0, '')
  // döngüye girmiş (köke ulaşmayan) kayıtlar da listede kalsın
  for (const r of rows) if (!seen.has(r.id)) out.push({ ...r, depth: 0, title: topicTitle(r.grammar_topic_text) || r.slug, path: r.slug })
  return out
}

// Konunun kendisi ve bütün alt konuları (üst seçiminde döngüyü önlemek için)
export function topicDescendants(rows: { id: string; parent_id: string | null }[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const r of rows) if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) { out.add(r.id); grew = true }
  }
  return out
}

export async function fetchTopics(): Promise<{ rows: TopicRow[]; error: string }> {
  const { data, error } = await lexDb().from('grammar_topic')
    .select(TOPIC_SELECT + ',grammar_topic_text(lang,title,body),grammar_topic_link!grammar_topic_link_topic_id_fkey(count)')
  return { rows: (data ?? []) as unknown as TopicRow[], error: topicError(error) }
}

export type LoadedTopic = { topic: GrammarTopic | null; texts: TopicText[]; links: TopicLink[]; error: string }

export async function fetchTopic(id: string): Promise<LoadedTopic> {
  const db = lexDb()
  const [t, x, l] = await Promise.all([
    db.from('grammar_topic').select(TOPIC_SELECT).eq('id', id).maybeSingle(),
    db.from('grammar_topic_text').select('lang,title,body').eq('topic_id', id),
    db.from('grammar_topic_link').select(LINK_SELECT).eq('topic_id', id).order('created_at').order('id'),
  ])
  return {
    topic: (t.data as unknown as GrammarTopic | null) ?? null,
    texts: (x.data ?? []) as TopicText[],
    links: (l.data ?? []) as unknown as TopicLink[],
    error: [t.error, x.error, l.error].filter(Boolean).map((e) => topicError(e)).join(' · '),
  }
}

export type TextDraft = Record<Lang, { title: string; body: string }>
export function textDraft(texts: TopicText[]): TextDraft {
  const one = (lang: Lang) => {
    const t = texts.find((x) => x.lang === lang)
    return { title: t?.title ?? '', body: t?.body ?? '' }
  }
  return { tr: one('tr'), en: one('en'), de: one('de') }
}

// Metinleri yaz: başlık varsa ekle/güncelle; başlık ve gövde boşsa sil; gövde var başlık yoksa hata
export async function saveTexts(topicId: string, d: TextDraft, before: TopicText[]): Promise<string> {
  const up: { topic_id: string; lang: Lang; title: string; body: string | null }[] = []
  const del: Lang[] = []
  for (const lang of ['tr', 'en', 'de'] as Lang[]) {
    const title = d[lang].title.trim(), body = d[lang].body.trim()
    if (title) up.push({ topic_id: topicId, lang, title, body: body || null })
    else if (body) return `${lang.toUpperCase()} açıklamasının başlığı yok.`
    else if (before.some((x) => x.lang === lang)) del.push(lang)
  }
  if (!up.some((x) => x.lang === 'tr')) return 'Türkçe başlık gerekli.'
  const db = lexDb()
  if (up.length) {
    const { error } = await db.from('grammar_topic_text').upsert(up, { onConflict: 'topic_id,lang' })
    if (error) return topicError(error)
  }
  if (del.length) {
    const { error } = await db.from('grammar_topic_text').delete().eq('topic_id', topicId).in('lang', del)
    if (error) return 'Metinler kaydedildi, boş dil silinemedi: ' + topicError(error)
  }
  return ''
}

// Yayın koşulu (veritabanı: TR ve EN gövde) + kaynak ilkesi uyarısı (engel değil)
export function topicProblems(t: GrammarTopic, texts: TopicText[]): { block: string[]; warn: string[] } {
  const block: string[] = []
  for (const lang of ['tr', 'en'] as Lang[]) {
    const x = texts.find((y) => y.lang === lang)
    if (!x) block.push(`${lang.toUpperCase()} başlık ve açıklama yok`)
    else if (!x.body?.trim()) block.push(`${lang.toUpperCase()} açıklama metni yok`)
  }
  const warn: string[] = []
  if (!t.source_work_id && !t.source_note?.trim()) warn.push('Kaynak yok: basılı eser + yer ya da kaynak notu (ör. "Kadir Doğru — ders bilgisi") yazılmalı')
  else if (t.source_work_id && !t.locus?.trim()) warn.push('Kaynak eserde yer (§, sayfa) belirtilmemiş')
  if (t.origin === 'ai') warn.push('Köken ai: metin Claude\'un aktarımı, denetlenmeli')
  return { block, warn }
}

export type NewLink =
  | { kind: 'paradigm'; id: string } | { kind: 'example'; id: string } | { kind: 'lexeme'; id: string }
  | { kind: 'topic'; id: string } | { kind: 'sign'; id: string } | { kind: 'feature'; feature: Feature }

export async function addLink(topicId: string, l: NewLink, note: string): Promise<string> {
  const row: Record<string, unknown> = { topic_id: topicId, note: note.trim() || null }
  switch (l.kind) {
    case 'paradigm': row.paradigm_class_id = l.id; break
    case 'example': row.example_id = l.id; break
    case 'lexeme': row.lexeme_id = l.id; break
    case 'topic': row.related_topic_id = l.id; break
    case 'sign': row.script_sign_id = l.id; break
    case 'feature': {
      const f = Object.fromEntries(Object.entries(l.feature).filter(([, v]) => v))
      if (!Object.keys(f).length) return 'En az bir özellik seçin.'
      row.feature = f
    }
  }
  const { error } = await lexDb().from('grammar_topic_link').insert(row)
  return topicError(error)
}

export async function removeLink(id: string): Promise<string> {
  const { error, count } = await lexDb().from('grammar_topic_link').delete({ count: 'exact' }).eq('id', id)
  if (error) return topicError(error)
  return count ? '' : 'Bağlantı kaldırılamadı (yetki ya da kayıt yok).'
}

export async function updateLinkNote(id: string, note: string): Promise<string> {
  const { error } = await lexDb().from('grammar_topic_link').update({ note: note.trim() || null }).eq('id', id)
  return topicError(error)
}

// Bağlantı adayı arama: madde (iskelet ya da anlam), örnek cümle (iskelet ya da çeviri)
export type LexemeHit = { id: string; lemma_skeleton: string; lemma_west: string | null; lemma_east: string | null; pos: string; status: Status; gloss?: string }
export async function searchLexemes(term: string): Promise<{ rows: LexemeHit[]; error: string }> {
  const db = lexDb()
  const q = term.trim()
  if (!q) return { rows: [], error: '' }
  if (isSyriac(q)) {
    const { data, error } = await db.from('lexeme').select('id,lemma_skeleton,lemma_west,lemma_east,pos,status')
      .ilike('lemma_skeleton', `%${syrSkeleton(q)}%`).order('lemma_skeleton').limit(30)
    return { rows: (data ?? []) as LexemeHit[], error: topicError(error) }
  }
  const s = safeTerm(q)
  if (!s) return { rows: [], error: '' }
  const { data, error } = await db.from('gloss').select('text,sense:sense_id(lexeme:lexeme_id(id,lemma_skeleton,lemma_west,lemma_east,pos,status))')
    .ilike('text', `%${s}%`).limit(40)
  const m = new Map<string, LexemeHit>()
  for (const g of (data ?? []) as unknown as { text: string; sense: { lexeme: LexemeHit | null } | null }[]) {
    const x = g.sense?.lexeme
    if (x && !m.has(x.id)) m.set(x.id, { ...x, gloss: g.text })
  }
  return { rows: [...m.values()], error: topicError(error) }
}

export type ExampleHit = { id: string; text_skeleton: string; text_west: string | null; text_east: string | null; status: Status; translation?: string }
export async function searchExamples(term: string): Promise<{ rows: ExampleHit[]; error: string }> {
  const db = lexDb()
  const q = term.trim()
  if (!q) return { rows: [], error: '' }
  if (isSyriac(q)) {
    const { data, error } = await db.from('example').select('id,text_skeleton,text_west,text_east,status,example_translation(lang,text)')
      .ilike('text_skeleton', `%${syrSkeleton(q)}%`).limit(30)
    const rows = ((data ?? []) as unknown as (ExampleHit & { example_translation: { lang: string; text: string }[] })[])
      .map((e) => ({ ...e, translation: e.example_translation.find((t) => t.lang === 'tr')?.text ?? e.example_translation[0]?.text }))
    return { rows, error: topicError(error) }
  }
  const s = safeTerm(q)
  if (!s) return { rows: [], error: '' }
  const { data, error } = await db.from('example_translation')
    .select('text,example:example_id(id,text_skeleton,text_west,text_east,status)').ilike('text', `%${s}%`).limit(30)
  const m = new Map<string, ExampleHit>()
  for (const t of (data ?? []) as unknown as { text: string; example: ExampleHit | null }[]) {
    if (t.example && !m.has(t.example.id)) m.set(t.example.id, { ...t.example, translation: t.text })
  }
  return { rows: [...m.values()], error: topicError(error) }
}
