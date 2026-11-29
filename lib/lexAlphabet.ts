// Alfabe işaretleri (012: lex.script_sign, script_sign_pair, syllables)
import { lexDb, explainError, type Status } from './lex'

export type SignKind = 'letter' | 'vowel' | 'point' | 'ligature'
export type Tradition = 'west' | 'east'
export type LetterPosition = 'isolated' | 'initial' | 'medial' | 'final'
export type ScriptKind = 'serto' | 'estrangelo'

export type ScriptSign = {
  id: string
  kind: SignKind
  glyph: string
  seq: number
  name_syr_west: string | null
  name_syr_east: string | null
  name_latin_west: string | null
  name_latin_east: string | null
  translit_west: string | null
  translit_east: string | null
  sound_west: string | null
  sound_east: string | null
  vocalization: Tradition | null
  numeric_value: number | null
  joining: 'dual' | 'right' | null
  note: string | null
  source_work_id: string | null
  locus: string | null
  source_note: string | null
  status: Status
  origin: string
}

export const SIGN_SELECT =
  'id,kind,glyph,seq,name_syr_west,name_syr_east,name_latin_west,name_latin_east,translit_west,translit_east,' +
  'sound_west,sound_east,vocalization,numeric_value,joining,note,source_work_id,locus,source_note,status,origin'

export const SIGN_KINDS: SignKind[] = ['letter', 'vowel', 'point', 'ligature']
export const SIGN_KIND_LABEL: Record<SignKind, string> = {
  letter: 'Harfler', vowel: 'Harekeler', point: 'Noktalar ve işaretler', ligature: 'Bitişik yazımlar',
}
export const SIGN_KIND_ONE: Record<SignKind, string> = {
  letter: 'harf', vowel: 'hareke', point: 'nokta / işaret', ligature: 'bitişik yazım',
}
export const POSITION_LABEL: Record<LetterPosition, string> = {
  isolated: 'Tek', initial: 'Başta', medial: 'Ortada', final: 'Sonda',
}
export const SCRIPT_KIND_LABEL: Record<ScriptKind, string> = { serto: 'Serto', estrangelo: 'Estrangelo' }

// Taşıyıcı harf: harekeyi ve noktayı göstermek için (ܒ)
export const CARRIER = String.fromCodePoint(0x0712)
const ZWJ = String.fromCodePoint(0x200d)

// Hareke ve noktalar için Unicode listesi (Unicode 15.1 adları; konum: birleşme sınıfı 230 üstte, 220 altta).
// Kaynak: Unicode Standard, Syriac bloğu U+0700–U+074F ve U+0308.
type MarkDef = { cp: number; name: string; place: 'above' | 'below' | 'superscript' }
const MARK_DEFS: MarkDef[] = [
  { cp: 0x0711, name: 'SUPERSCRIPT ALAPH', place: 'superscript' },
  { cp: 0x0730, name: 'PTHAHA ABOVE', place: 'above' },
  { cp: 0x0731, name: 'PTHAHA BELOW', place: 'below' },
  { cp: 0x0732, name: 'PTHAHA DOTTED', place: 'above' },
  { cp: 0x0733, name: 'ZQAPHA ABOVE', place: 'above' },
  { cp: 0x0734, name: 'ZQAPHA BELOW', place: 'below' },
  { cp: 0x0735, name: 'ZQAPHA DOTTED', place: 'above' },
  { cp: 0x0736, name: 'RBASA ABOVE', place: 'above' },
  { cp: 0x0737, name: 'RBASA BELOW', place: 'below' },
  { cp: 0x0738, name: 'DOTTED ZLAMA HORIZONTAL', place: 'below' },
  { cp: 0x0739, name: 'DOTTED ZLAMA ANGULAR', place: 'below' },
  { cp: 0x073a, name: 'HBASA ABOVE', place: 'above' },
  { cp: 0x073b, name: 'HBASA BELOW', place: 'below' },
  { cp: 0x073c, name: 'HBASA-ESASA DOTTED', place: 'below' },
  { cp: 0x073d, name: 'ESASA ABOVE', place: 'above' },
  { cp: 0x073e, name: 'ESASA BELOW', place: 'below' },
  { cp: 0x073f, name: 'RWAHA', place: 'above' },
  { cp: 0x0740, name: 'FEMININE DOT', place: 'above' },
  { cp: 0x0741, name: 'QUSHSHAYA', place: 'above' },
  { cp: 0x0742, name: 'RUKKAKHA', place: 'below' },
  { cp: 0x0743, name: 'TWO VERTICAL DOTS ABOVE', place: 'above' },
  { cp: 0x0744, name: 'TWO VERTICAL DOTS BELOW', place: 'below' },
  { cp: 0x0745, name: 'THREE DOTS ABOVE', place: 'above' },
  { cp: 0x0746, name: 'THREE DOTS BELOW', place: 'below' },
  { cp: 0x0747, name: 'OBLIQUE LINE ABOVE', place: 'above' },
  { cp: 0x0748, name: 'OBLIQUE LINE BELOW', place: 'below' },
  { cp: 0x0749, name: 'MUSIC', place: 'above' },
  { cp: 0x074a, name: 'BARREKH', place: 'above' },
  { cp: 0x0308, name: 'COMBINING DIAERESIS (seyame)', place: 'above' },
]
export type UnicodeMark = { glyph: string; code: string; name: string; place: string }
export const UNICODE_MARKS: UnicodeMark[] = MARK_DEFS.map((m) => ({
  glyph: String.fromCodePoint(m.cp),
  code: 'U+' + m.cp.toString(16).toUpperCase().padStart(4, '0'),
  name: m.name,
  place: m.place === 'above' ? 'üstte' : m.place === 'below' ? 'altta' : 'üst simge',
}))
export const PLACE_LABEL = { above: 'üstte', below: 'altta', superscript: 'üst simge' }

export function codePoints(t: string): string {
  return Array.from(t).map((c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(' ')
}
export function unicodeNameOf(glyph: string): string | null {
  return UNICODE_MARKS.find((m) => m.glyph === glyph)?.name ?? null
}

// Harfin konum biçimleri: yazı tipi ZWJ ile üretir. Yalnız sağa bağlanan harfte tek + sonda.
export function positionForms(glyph: string, joining: 'dual' | 'right' | null): { pos: LetterPosition; text: string }[] {
  const all: { pos: LetterPosition; text: string }[] = [
    { pos: 'isolated', text: glyph },
    { pos: 'initial', text: glyph + ZWJ },
    { pos: 'medial', text: ZWJ + glyph + ZWJ },
    { pos: 'final', text: ZWJ + glyph },
  ]
  return joining === 'right' ? all.filter((p) => p.pos === 'isolated' || p.pos === 'final') : all
}

// Ekranda gösterilecek biçim: hareke/nokta taşıyıcı harfle
export function displayGlyph(s: { kind: SignKind; glyph: string }): string {
  return s.kind === 'vowel' || s.kind === 'point' ? CARRIER + s.glyph : s.glyph
}

export function signError(e: { code?: string; message?: string } | null): string {
  if (!e) return ''
  if (e.code === '23505' && /glyph/.test(e.message ?? '')) return 'Bu işaret zaten kayıtlı.'
  if (e.code === '23505') return 'Sıra çakıştı; sayfayı yenileyip tekrar deneyin.'
  if (e.code === '23514' && e.message && /yayımlanamaz|eşlen|kendisiyle|Tanığ|gelenek|Değer boş|Biçim|Sayı değeri|yalnız|ait değil|Süryanice ad/.test(e.message)) return e.message
  if (e.code === '23503' && /script_sign_attestation/.test(e.message ?? '')) return 'Bu eser bir işaret tanığında kaynak olarak kullanılıyor; önce tanığı kaldırın.'
  if (e.code === '23514' && /glyph_range/.test(e.message ?? '')) return 'Karakter bu türe uymuyor (harf: tek Süryani harfi; hareke/nokta: tek birleşik işaret; bitişik: 2–3 harf).'
  if (e.code === '23514' && /name_syr/.test(e.message ?? '')) return 'Süryanice ad yalnız Süryani harfleri ve harekeleriyle yazılır.'
  if (e.code === '23514' && /numeric/.test(e.message ?? '')) return 'Sayı değeri yalnız harfte ve 0\'dan büyük olur.'
  if (e.code === '23514' && /vocalization/.test(e.message ?? '')) return 'Gelenek (Batı/Doğu) yalnız harekede seçilir.'
  return explainError(e)
}

export async function fetchSigns(): Promise<{ rows: ScriptSign[]; error: string }> {
  const { data, error } = await lexDb().from('script_sign').select(SIGN_SELECT).order('kind').order('seq')
  return { rows: (data ?? []) as unknown as ScriptSign[], error: error ? signError(error) : '' }
}

export type SignPair = { sign_a: string; sign_b: string; script: ScriptKind | null; note: string | null }
export async function fetchPairs(id: string): Promise<{ rows: SignPair[]; error: string }> {
  const { data, error } = await lexDb().from('script_sign_pair').select('sign_a,sign_b,script,note')
    .or(`sign_a.eq.${id},sign_b.eq.${id}`)
  return { rows: (data ?? []) as SignPair[], error: error ? signError(error) : '' }
}

export type Syllable = { letter_id: string; vowel_id: string; glyph: string; translit: string | null; published: boolean }
export async function fetchSyllables(voc: Tradition, letters: string[] | null): Promise<{ rows: Syllable[]; error: string }> {
  const { data, error } = await lexDb().rpc('syllables', { p_vocalization: voc, p_letters: letters })
  return { rows: (data ?? []) as Syllable[], error: error ? signError(error) : '' }
}

// ---------------------------------------------------------------------
// Tanıklar (012b): kaynak başına değer; tercih edilen değer işarete yazılır
// ---------------------------------------------------------------------
export type AttField = 'name_syr' | 'name_latin' | 'translit' | 'sound' | 'numeric_value' | 'form'
export const ATT_FIELD_LABEL: Record<AttField, string> = {
  name_syr: 'Ad (Süryanice)', name_latin: 'Ad (okunuş)', translit: 'Hece işareti', sound: 'Ses değeri',
  numeric_value: 'Sayı değeri', form: 'Kaynaktaki biçim (harf örneği)',
}
export const ATT_FIELDS: AttField[] = ['name_latin', 'name_syr', 'translit', 'sound', 'numeric_value', 'form']
export const FORM_SCRIPT_LABEL: Record<string, string> = { estrangelo: 'Estrangelo', serto: 'Serto', east: 'Doğu (Madnhaya)' }

export type Attestation = {
  id: string
  sign_id: string
  field: AttField
  tradition: Tradition | null
  script: string | null
  value: string | null
  source_work_id: string | null
  locus: string | null
  page_id: string | null
  region_id: string | null
  note: string | null
  is_preferred: boolean
  origin: string
}
export const ATT_SELECT = 'id,sign_id,field,tradition,script,value,source_work_id,locus,page_id,region_id,note,is_preferred,origin'

export function fieldsForKind(kind: SignKind): AttField[] {
  return ATT_FIELDS.filter((f) =>
    (f !== 'numeric_value' || kind === 'letter') &&
    (f !== 'translit' || kind === 'letter' || kind === 'vowel') &&
    (f !== 'form' || kind === 'letter' || kind === 'ligature'))
}
export const fieldNeedsTradition = (f: AttField) => f === 'name_syr' || f === 'name_latin' || f === 'translit' || f === 'sound'

export async function fetchAttestations(signId: string): Promise<{ rows: Attestation[]; error: string }> {
  const { data, error } = await lexDb().from('script_sign_attestation').select(ATT_SELECT)
    .eq('sign_id', signId).order('field').order('created_at')
  return { rows: (data ?? []) as Attestation[], error: error ? signError(error) : '' }
}
