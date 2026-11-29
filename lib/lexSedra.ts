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
}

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

export async function searchSedra(q: string, limit = 30): Promise<{ rows: SedraCandidate[]; error: string }> {
  const { data, error } = await lexDb().rpc('sedra_candidates', { p_query: q.trim(), p_limit: limit })
  const rows = ((data ?? []) as SedraCandidate[]).map((c) => ({
    ...c, glosses: (c.glosses ?? []).map(sedraClean).filter(Boolean),
  }))
  return { rows, error: error ? explainError(error) : '' }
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
