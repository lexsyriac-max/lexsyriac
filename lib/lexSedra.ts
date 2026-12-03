// LexSyriac · SEDRA aday havuzu (013a) ve adaydan maddeye geçiş (013b)
import { lexDb, explainError } from '@/lib/lex'

export type SedraCandidate = {
  sedra_id: number
  syriac: string
  syriac_vocalized: string | null
  category: string | null
  pos: string | null
  root: string | null
  kaylo: string | null
  is_kthobonoyo: boolean
  glosses: string[]
  word_count: number
  east_count: number
  lexeme_id: string | null
  match: 'syriac' | 'gloss'
  other_glosses?: string[]   // Fransızca aramada SEDRA'nın Fransızca anlamları
  via?: string               // Türkçe/Almanca aramada bulunduğu İngilizce karşılık
}

// Arama dili: Süryanice ya da İngilizce (kendiliğinden), Fransızca (SEDRA'nın
// kendi anlamları), Türkçe/Almanca (yapay zekâ İngilizce karşılık önerir)
export type SedraSearchLang = 'auto' | 'fr' | 'tr' | 'de'
export const SEDRA_SEARCH_LANGS: { value: SedraSearchLang; label: string }[] = [
  { value: 'auto', label: 'Süryanice / İngilizce' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'fr', label: 'Fransızca' },
  { value: 'de', label: 'Almanca' },
]

export type PromoteResult = { sedra_id: number; lexeme_id: string | null; created: boolean; error: string | null }

// SEDRA'nın kendi madde sayfası (öğrenci sayfasında geri bağlantı da bu)
export const sedraLexemeUrl = (id: number) => `https://sedra.bethmardutho.org/lexeme/get/${id}`

// "SEDRA lexeme:3229, sürüm 2026-11-29 · …" notundan kimlik
export function sedraIdFromNote(note: string | null | undefined): number | null {
  const m = /SEDRA lexeme:(\d+)/.exec(note ?? '')
  return m ? Number(m[1]) : null
}

// SEDRA anlamlarında HTML var (<em>, <span…>); SQL'deki lex.sedra_clean ile aynı kural
export function sedraClean(t: string): string {
  return t.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

export async function searchSedra(q: string, limit = 30, glossLang: 'eng' | 'fre' = 'eng'): Promise<{ rows: SedraCandidate[]; error: string }> {
  const { data, error } = await lexDb().rpc('sedra_candidates', { p_query: q.trim(), p_limit: limit, p_lang: glossLang })
  const rows = ((data ?? []) as SedraCandidate[]).map((c) => ({
    ...c,
    glosses: (c.glosses ?? []).map(sedraClean).filter(Boolean),
    other_glosses: (c.other_glosses ?? []).map(sedraClean).filter(Boolean),
  }))
  return { rows, error: error ? explainError(error) : '' }
}

// Türkçe/Almanca kelimeye İngilizce karşılıklar (sunucuda; kaydedilmez)
export async function translateForSedra(q: string, lang: 'tr' | 'de'): Promise<{ terms: string[]; error: string }> {
  try {
    const r = await fetch('/api/lex/sedra/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, lang }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return { terms: [], error: j.error || 'Çeviri yapılamadı.' }
    return { terms: Array.isArray(j.terms) ? j.terms : [], error: '' }
  } catch {
    return { terms: [], error: 'Çeviri yapılamadı.' }
  }
}

// Dile göre arama. Türkçe/Almanca: her İngilizce karşılıkla ayrı arama, sonuçlar
// karşılık sırasıyla, aynı aday bir kez (ilk bulunduğu karşılıkla)
export async function searchSedraIn(q: string, lang: SedraSearchLang, limit = 50):
  Promise<{ rows: SedraCandidate[]; terms: string[]; error: string }> {
  if (lang === 'auto') return { ...(await searchSedra(q, limit)), terms: [] }
  if (lang === 'fr') return { ...(await searchSedra(q, limit, 'fre')), terms: [] }
  const t = await translateForSedra(q, lang)
  if (t.error) return { rows: [], terms: [], error: t.error }
  if (!t.terms.length) return { rows: [], terms: [], error: 'Bu kelime için İngilizce karşılık bulunamadı.' }
  const per = Math.max(10, Math.ceil(limit / t.terms.length))
  const results = await Promise.all(t.terms.map((term) => searchSedra(term, per)))
  const seen = new Set<number>()
  const rows: SedraCandidate[] = []
  results.forEach((r, i) => {
    for (const c of r.rows) {
      if (seen.has(c.sedra_id)) continue
      seen.add(c.sedra_id)
      rows.push({ ...c, via: t.terms[i] })
    }
  })
  return { rows, terms: t.terms, error: results.map((r) => r.error).filter(Boolean)[0] ?? '' }
}

export async function promoteSedra(sedraId: number, pos?: string | null): Promise<{ id: string | null; error: string }> {
  const { data, error } = await lexDb().rpc('sedra_promote', { p_sedra_id: sedraId, p_pos: pos || null })
  return { id: (data as string | null) ?? null, error: error ? explainError(error) : '' }
}

// En çok 200 aday; her aday ayrı işlenir, hata satırda döner
export async function promoteSedraMany(ids: number[]): Promise<{ rows: PromoteResult[]; error: string }> {
  const { data, error } = await lexDb().rpc('sedra_promote_many', { p_ids: ids })
  return { rows: (data ?? []) as PromoteResult[], error: error ? explainError(error) : '' }
}

// Eserin atıf metni (madde sayfasında gösterilir)
export async function sedraAttribution(): Promise<string> {
  const { data } = await lexDb().from('source_work').select('attribution').eq('siglum', 'SEDRA').maybeSingle()
  return (data?.attribution as string | null) ?? ''
}
