// SEDRA aktarımı (013a): haftalık toplu sürüm → lex.sedra_* aday havuzu.
// Yalnız lex admin çağırır. Dosyalar sunucuda SEDRA'nın indirme adresinden
// alınır (API taranmaz: robots.txt), SHA-256 manifestle denetlenir, servis
// rolüyle parça parça yazılır. Lisans: CC BY-NC 4.0 (atıf source_work'te).
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const maxDuration = 300

const BASE = 'https://sedra.bethmardutho.org'
const TABLES = ['roots', 'lexemes', 'glosses', 'words'] as const
type Table = (typeof TABLES)[number]
const LOOKUPS = ['category_types', 'kaylos', 'tenses', 'persons', 'numbers', 'genders', 'states', 'languages', 'sources'] as const
const CHUNK = 15000
const BATCH = 1000

type ManifestFile = { table: string; path: string; rows: number; bytes: number; sha256: string }
type Manifest = { generated_at: string; files: ManifestFile[] }
type Row = Record<string, unknown>

async function lexAdmin() {
  const store = await cookies()
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => store.getAll(), setAll: () => {} } }
  )
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Giriş gerekli.' }, { status: 401 })
  const { data: ok } = await sb.schema('lex').rpc('has_role', { min_role: 'admin' })
  if (ok !== true) return NextResponse.json({ error: 'Yalnız lex admin.' }, { status: 403 })
  return null
}

function service(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function manifest(): Promise<Manifest> {
  const r = await fetch(`${BASE}/downloads/latest.json`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`latest.json alınamadı (${r.status})`)
  return r.json()
}

function releaseOf(m: Manifest): string {
  const tag = m.files[0]?.path.split('/')[2] ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) throw new Error('Manifestte sürüm tarihi bulunamadı')
  return tag
}

async function readTable(m: Manifest, table: string): Promise<Row[]> {
  const f = m.files.find((x) => x.table === table)
  if (!f) throw new Error(`Manifestte ${table} yok`)
  const r = await fetch(`${BASE}${f.path}`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`${table} indirilemedi (${r.status})`)
  const buf = Buffer.from(await r.arrayBuffer())
  const sha = createHash('sha256').update(buf).digest('hex')
  if (sha !== f.sha256) throw new Error(`${table}: SHA-256 tutmuyor`)
  const rows = gunzipSync(buf).toString('utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as Row)
  if (rows.length !== f.rows) throw new Error(`${table}: ${rows.length} satır, manifestte ${f.rows}`)
  return rows
}

async function lookups(m: Manifest) {
  const out: Record<string, Map<number, string>> = {}
  for (const t of LOOKUPS) {
    const rows = await readTable(m, t)
    const key = t === 'languages' ? 'iso_code' : t === 'sources' ? 'abbreviation' : 'name'
    out[t] = new Map(rows.map((r) => [r.id as number, String(r[key] ?? '')]))
  }
  return out
}

const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
const bool = (v: unknown) => v === true

function mapRows(table: Table, rows: Row[], L: Record<string, Map<number, string>>, rel: string) {
  const name = (t: string, id: unknown) => (typeof id === 'number' ? L[t].get(id) ?? null : null)
  switch (table) {
    case 'roots':
      return { target: 'sedra_root', rows: rows.map((r) => ({
        id: r.id, syriac: r.syriac, syriac_vocalized: str(r.syriac_vocalized), kind: str(r.kind),
        seyame: bool(r.seyame), is_high_frequency: bool(r.is_high_frequency), attested_forms: r.attested_forms ?? null,
        translit_west: str(r.transliteration_west), translit_east: str(r.transliteration_east),
        release_tag: rel, withdrawn: false })) }
    case 'lexemes':
      return { target: 'sedra_lexeme', rows: rows.map((r) => ({
        id: r.id, root_id: r.root_id ?? null, syriac: r.syriac, syriac_vocalized: str(r.syriac_vocalized),
        category: name('category_types', r.category_type_id), kaylo: name('kaylos', r.kaylo_id),
        seyame: bool(r.seyame), is_kthobonoyo: bool(r.is_kthobonoyo), is_liturgical: bool(r.is_liturgical),
        is_idiom: bool(r.is_idiom), is_grammatical: bool(r.is_grammatical), is_merged: bool(r.is_merged),
        merged_into_id: r.merged_into_id ?? null, source_abbr: name('sources', r.source_id),
        source_reference: str(r.source_reference), translit_west: str(r.transliteration_west),
        translit_east: str(r.transliteration_east), release_tag: rel, withdrawn: false })) }
    case 'glosses':
      return { target: 'sedra_gloss', rows: rows.map((r) => ({
        id: r.id, lexeme_id: r.lexeme_id, lang: name('languages', r.language_id) ?? 'und',
        meaning: str(r.meaning), prefix: str(r.prefix), postfix: str(r.postfix), notes: str(r.notes),
        sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0, source_abbr: name('sources', r.source_id),
        release_tag: rel, withdrawn: false })) }
    case 'words':
      return { target: 'sedra_word', rows: rows.map((r) => ({
        id: r.id, lexeme_id: r.lexeme_id, syriac: r.syriac,
        vocalized_west: str(r.syriac_vocalized_west), vocalized_east: str(r.syriac_vocalized_east),
        translit_west: str(r.transliteration_west), translit_east: str(r.transliteration_east),
        kaylo: name('kaylos', r.kaylo_id), tense: name('tenses', r.tense_id), person: name('persons', r.person_id),
        number: name('numbers', r.number_id), gender: name('genders', r.gender_id), state: name('states', r.state_id),
        suffix_person: name('persons', r.suffix_person_id), suffix_number: name('numbers', r.suffix_number_id),
        suffix_gender: name('genders', r.suffix_gender_id), prefix_code: str(r.prefix_code), suffix_code: str(r.suffix_code),
        is_lexeme: bool(r.is_lexeme), is_enclitic: bool(r.is_enclitic), is_theoretical: bool(r.is_theoretical),
        seyame: bool(r.seyame), release_tag: rel, withdrawn: false })) }
  }
}

async function sedraWork(db: SupabaseClient): Promise<string> {
  const { data, error } = await db.schema('lex').from('source_work').select('id').eq('siglum', 'SEDRA').maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('SEDRA eser kaydı yok (013a uygulanmamış)')
  return data.id as string
}

export async function GET() {
  const denied = await lexAdmin()
  if (denied) return denied
  try {
    const db = service()
    const work = await sedraWork(db)
    const [m, rel] = await Promise.all([
      manifest(),
      db.schema('lex').from('import_release').select('release_tag,generated_at,row_counts,started_at,finished_at')
        .eq('source_work_id', work).order('release_tag', { ascending: false }).limit(10),
    ])
    if (rel.error) throw new Error(rel.error.message)
    return NextResponse.json({
      latest: { release: releaseOf(m), generated_at: m.generated_at,
        files: m.files.filter((f) => (TABLES as readonly string[]).includes(f.table)).map((f) => ({ table: f.table, rows: f.rows, bytes: f.bytes })) },
      releases: rel.data,
    })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

// body: { step: 'begin' } | { step: 'load', table, offset } | { step: 'finish' }
export async function POST(req: Request) {
  const denied = await lexAdmin()
  if (denied) return denied
  try {
    const body = (await req.json()) as { step?: string; table?: string; offset?: number; release?: string }
    const db = service()
    const work = await sedraWork(db)
    const m = await manifest()
    const rel = releaseOf(m)
    if (body.release && body.release !== rel) {
      return NextResponse.json({ error: `SEDRA'da yeni sürüm çıktı (${rel}); yeniden başlatın.` }, { status: 409 })
    }

    if (body.step === 'begin') {
      const { error } = await db.schema('lex').from('import_release').upsert(
        { source_work_id: work, release_tag: rel, generated_at: m.generated_at, manifest: m, finished_at: null },
        { onConflict: 'source_work_id,release_tag' })
      if (error) throw new Error(error.message)
      return NextResponse.json({ release: rel, tables: TABLES })
    }

    if (body.step === 'load') {
      const table = body.table as Table
      if (!TABLES.includes(table)) return NextResponse.json({ error: 'Bilinmeyen tablo' }, { status: 400 })
      const offset = Math.max(0, Math.floor(body.offset ?? 0))
      const [L, all] = await Promise.all([lookups(m), readTable(m, table)])
      const slice = all.slice(offset, offset + CHUNK)
      const { target, rows } = mapRows(table, slice, L, rel)
      for (let i = 0; i < rows.length; i += BATCH) {
        const { error } = await db.schema('lex').from(target).upsert(rows.slice(i, i + BATCH), { onConflict: 'id' })
        if (error) throw new Error(`${target} @${offset + i}: ${error.message}`)
      }
      const next = offset + slice.length
      return NextResponse.json({ table, loaded: next, total: all.length, done: next >= all.length })
    }

    if (body.step === 'finish') {
      const { data, error } = await db.schema('lex').rpc('sedra_finish_release', { p_release: rel })
      if (error) throw new Error(error.message)
      return NextResponse.json({ release: rel, counts: data })
    }

    return NextResponse.json({ error: 'Bilinmeyen adım' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
