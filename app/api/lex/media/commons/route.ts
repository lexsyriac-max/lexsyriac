// Wikimedia Commons görsel araması ve içe aktarımı (013d ile birlikte).
// GET  ?q=…            → küçük resimler + lisans, yazar, kaynak (Commons API'den)
// POST {title, field, id} → dosya sunucuda yeniden denetlenir, lex-media'ya
//                          indirilir ve lex.media'ya TASLAK olarak yazılır.
// Lisans ve yazar istemciden alınmaz; her zaman Commons'tan yeniden okunur.
// Kabul edilen lisanslar: kamu malı, CC0, CC BY, CC BY-SA (NC/ND Commons'ta
// zaten yok; GFDL ve öbürleri uygulamada zahmetli olduğundan seçilemez).
// Yalnız giriş yapmış lex ekibi (katkıcı ve üstü) çağırabilir; yazma kullanıcının
// kendi oturumuyla yapılır (RLS ve kayıt geçmişi işler).
import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

const API = 'https://commons.wikimedia.org/w/api.php'
const UA = 'LexSyriac/1.0 (https://lexsyriac.com; lexsyriac@gmail.com)'
const MAX_QUERY = 80
const MAX_BYTES = 25 * 1024 * 1024
const IMPORT_WIDTH = 1280
// Commons dosya sunucuları (küçük resimler thumb.wikimedia.org'dan da gelir)
const FILE_HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org']
const FIELDS = ['lexeme_id', 'sense_id', 'word_form_id', 'example_id', 'script_sign_id', 'passage_line_id'] as const
type Field = (typeof FIELDS)[number]
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

async function lexTeam() {
  const store = await cookies()
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => store.getAll(), setAll: () => {} } }
  )
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return { denied: NextResponse.json({ error: 'Giriş gerekli.' }, { status: 401 }) }
  const { data: ok } = await sb.schema('lex').rpc('has_role', { min_role: 'contributor' })
  if (ok !== true) return { denied: NextResponse.json({ error: 'Yalnız lex ekibi.' }, { status: 403 }) }
  return { sb }
}

type Meta = Record<string, { value?: string } | undefined>
type ImageInfo = {
  url?: string; thumburl?: string; descriptionurl?: string; mime?: string
  width?: number; height?: number; extmetadata?: Meta
}
type Page = { title?: string; imageinfo?: ImageInfo[] }

// HTML'den düz metin (Commons "Artist" alanı çoğu zaman bağlantı içerir)
function plain(html: string | undefined, max = 200): string {
  if (!html) return ''
  const t = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

type CommonsLicense = 'public_domain' | 'open_license' | null
// Kısa lisans adından LexSyriac türü; null = seçilemez
function classifyLicense(short: string): CommonsLicense {
  const s = short.trim().toLowerCase()
  if (!s) return null
  if (/(^|[^a-z])(nc|nd)([^a-z]|$)|noncommercial|non-commercial|noderiv/.test(s)) return null
  if (/^cc0\b/.test(s) || /^public domain\b/.test(s) || /^pd([- ]|$)/.test(s)) return 'public_domain'
  if (/^cc[ -]by(-sa)?( \d(\.\d)?)?( [a-z]{2,3})?$/.test(s)) return 'open_license'
  return null
}

function describe(p: Page) {
  const ii = p.imageinfo?.[0]
  const m = ii?.extmetadata ?? {}
  const licenseName = plain(m.LicenseShortName?.value, 80)
  const author = [plain(m.Artist?.value), plain(m.Credit?.value)]
    .find((x) => x && !NO_AUTHOR_RE.test(x)) ?? ''
  return {
    title: p.title ?? '',
    thumb: ii?.thumburl ?? '',
    width: ii?.width ?? 0,
    height: ii?.height ?? 0,
    mime: ii?.mime ?? '',
    page: ii?.descriptionurl ?? '',
    licenseName,
    licenseUrl: plain(m.LicenseUrl?.value, 300),
    license: classifyLicense(licenseName),
    author,
    description: plain(m.ImageDescription?.value, 160),
  }
}

async function commons(params: Record<string, string>): Promise<Page[]> {
  const url = new URL(API)
  for (const [k, v] of Object.entries({ action: 'query', format: 'json', formatversion: '2', ...params }))
    url.searchParams.set(k, v)
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000), cache: 'no-store' })
  if (!res.ok) throw new Error(`Commons yanıtı ${res.status}`)
  const data = await res.json() as { query?: { pages?: Page[] } }
  return data.query?.pages ?? []
}

// Commons'un "yazar yok" yer tutucusu yazar sayılmaz
const NO_AUTHOR_RE = /no machine-readable|unknown author/i
// Commons'ta güvenli arama yok: öğrencilere açık bir sözlük için açıkça uygunsuz
// adlı/açıklamalı sonuçlar elenir (kaba süzgeç; asıl denetim ekipte)
const UNSAFE_RE = /\b(nude|nudes|nudity|naked|nsfw|porn\w*|erotic\w*|sex|sexual|topless|genital\w*|penis|vagina|breasts?|gore|corpse)\b/i
const unsafe = (r: { title: string; description: string; author: string }) =>
  UNSAFE_RE.test(`${r.title} ${r.description} ${r.author}`)

const META_FILTER = 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription'

export async function GET(req: NextRequest) {
  const { denied } = await lexTeam()
  if (denied) return denied
  const q = (req.nextUrl.searchParams.get('q') ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!q || q.length > MAX_QUERY) return NextResponse.json({ error: `Arama 1–${MAX_QUERY} karakter olmalı.` }, { status: 400 })
  try {
    const pages = await commons({
      generator: 'search', gsrnamespace: '6', gsrlimit: '24',
      gsrsearch: `${q} filetype:bitmap`,
      prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: '320',
      iiextmetadatafilter: META_FILTER, iiextmetadatalanguage: 'en',
    })
    const results = pages.map(describe).filter((r) => r.thumb && r.title && !unsafe(r))
    return NextResponse.json({ results })
  } catch (e) {
    return NextResponse.json({ error: `Wikimedia Commons'a ulaşılamadı: ${(e as Error).message}` }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const auth = await lexTeam()
  if (auth.denied) return auth.denied
  const sb = auth.sb

  let body: { title?: unknown; field?: unknown; id?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400 }) }
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const field = body.field as Field
  const id = typeof body.id === 'string' ? body.id : ''
  if (!/^File:[^|#<>[\]{}]{1,240}$/.test(title)) return NextResponse.json({ error: 'Geçersiz dosya adı.' }, { status: 400 })
  if (!FIELDS.includes(field) || !UUID_RE.test(id)) return NextResponse.json({ error: 'Geçersiz hedef.' }, { status: 400 })

  // Lisansı ve yazarı Commons'tan yeniden oku
  let info: ReturnType<typeof describe>
  try {
    const pages = await commons({
      titles: title, prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: String(IMPORT_WIDTH), iiextmetadatafilter: META_FILTER, iiextmetadatalanguage: 'en',
    })
    if (!pages[0]?.imageinfo?.length) return NextResponse.json({ error: 'Dosya Commons\'ta bulunamadı.' }, { status: 404 })
    info = describe(pages[0])
  } catch (e) {
    return NextResponse.json({ error: `Wikimedia Commons'a ulaşılamadı: ${(e as Error).message}` }, { status: 502 })
  }
  if (unsafe(info)) return NextResponse.json({ error: 'Bu görsel uygunsuz içerik süzgecine takıldı.' }, { status: 422 })
  if (!info.license) {
    return NextResponse.json({ error: `Bu lisans kabul edilmiyor: ${info.licenseName || 'belirtilmemiş'}` }, { status: 422 })
  }
  if (!info.author) {
    return NextResponse.json({ error: 'Commons kaydında yazar bilgisi yok; atıf yapılamayacağı için alınmadı.' }, { status: 422 })
  }
  if (!/^https:\/\/commons\.wikimedia\.org\//.test(info.page)) {
    return NextResponse.json({ error: 'Kaynak adresi beklenen biçimde değil.' }, { status: 422 })
  }

  // Dosyayı indir: yalnız Wikimedia dosya sunucuları, en çok 25 MB, JPEG/PNG/WebP
  let src: URL
  try { src = new URL(info.thumb) } catch { return NextResponse.json({ error: 'Görsel adresi geçersiz.' }, { status: 422 }) }
  if (src.protocol !== 'https:' || !FILE_HOSTS.includes(src.hostname)) {
    return NextResponse.json({ error: 'Görsel beklenmeyen bir adresten geliyor.' }, { status: 422 })
  }
  let bytes: ArrayBuffer, mime: string
  try {
    const res = await fetch(src, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000), cache: 'no-store' })
    if (!res.ok) throw new Error(`indirme ${res.status}`)
    mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!EXT[mime]) return NextResponse.json({ error: `Desteklenmeyen görsel türü (${mime || 'bilinmiyor'}).` }, { status: 422 })
    const len = Number(res.headers.get('content-length') ?? 0)
    if (len > MAX_BYTES) return NextResponse.json({ error: 'Görsel 25 MB sınırını aşıyor.' }, { status: 422 })
    bytes = await res.arrayBuffer()
    if (bytes.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Görsel 25 MB sınırını aşıyor.' }, { status: 422 })
  } catch (e) {
    return NextResponse.json({ error: `Görsel indirilemedi: ${(e as Error).message}` }, { status: 502 })
  }

  const mediaId = crypto.randomUUID()
  const path = `image/${mediaId}.${EXT[mime]}`
  const { error: ue } = await sb.storage.from('lex-media')
    .upload(path, new Blob([bytes], { type: mime }), { contentType: mime, upsert: false, cacheControl: '3600' })
  if (ue) return NextResponse.json({ error: `Yükleme: ${ue.message}` }, { status: 500 })

  const today = new Date().toISOString().slice(0, 10)
  const note = [`Wikimedia Commons: ${info.title}`, `içe aktarım ${today}`, info.licenseUrl].filter(Boolean).join(' · ')
  const { data, error } = await sb.schema('lex').from('media').insert({
    id: mediaId, kind: 'image', storage_path: path, [field]: id,
    license: info.license,
    license_name: info.licenseName.slice(0, 80),
    credit: `${info.author} · Wikimedia Commons`.slice(0, 300),
    source_url: info.page.slice(0, 500),
    source_note: note,
    origin: 'import',
    status: 'draft',
  }).select('id').single()
  if (error) {
    return NextResponse.json({ error: `Kayıt yazılamadı (dosya kovada sahipsiz kaldı): ${error.message}` }, { status: 500 })
  }
  return NextResponse.json({ id: data.id })
}
