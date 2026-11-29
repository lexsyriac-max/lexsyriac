// Yazım kaydı (012: lex.script_stroke). Ekip ekranında kaydedilir, derste canlandırılır.
//
// Koordinat sistemi (kayıt ve oynatıcı aynı kuralı kullanır):
//   - Kutu 0–1000 × 0–1000; x sağa, y aşağı artar (SVG düzeni).
//   - Harf, seçilen yazının yazı tipiyle kutunun ortasına çizilir:
//     yatay orta x = 500, taban çizgisi y = STROKE_BASELINE, punto STROKE_FONT_SIZE.
//   - Nokta [x, y, t]: t milisaniye; çizgiler arası bekleme kayıtta STROKE_GAP_MS'e indirilir.
import { lexDb, type Status } from './lex'
import { signError, type LetterPosition, type ScriptKind } from './lexAlphabet'

export type StrokePoint = [number, number, number]
export type Stroke = StrokePoint[]

export const STROKE_BOX = 1000
export const STROKE_FONT_SIZE = 520
export const STROKE_BASELINE = 640
export const STROKE_MIN_STEP = 4 // ardışık iki nokta arası en az (birim); tasarım §10
export const STROKE_MAX_LINES = 12
export const STROKE_MAX_POINTS = 3000
export const STROKE_GAP_MS = 300
export const STROKE_WIDTH = 22

export type StrokeRow = {
  id: string
  sign_id: string
  script: ScriptKind
  position: LetterPosition
  strokes: Stroke[]
  status: Status
  origin: string
  source_note: string | null
  updated_at: string
}
export const STROKE_SELECT = 'id,sign_id,script,position,strokes,status,origin,source_note,updated_at'

export async function fetchStrokes(signId: string): Promise<{ rows: StrokeRow[]; error: string }> {
  const { data, error } = await lexDb().from('script_stroke').select(STROKE_SELECT).eq('sign_id', signId)
  return { rows: (data ?? []) as unknown as StrokeRow[], error: error ? strokeError(error) : '' }
}

export function strokeError(e: { code?: string; message?: string } | null): string {
  if (!e) return ''
  if ((e.code === '22023' || e.code === '23514') && e.message) return e.message
  if (e.code === '23505') return 'Bu yazı ve konum için kayıt zaten var; sayfayı yenileyin.'
  return signError(e)
}

const clamp = (v: number) => Math.min(STROKE_BOX, Math.max(0, Math.round(v)))

// Yeni noktayı ekle: son noktaya STROKE_MIN_STEP'ten yakınsa atla
export function pushThinned(s: Stroke, x: number, y: number, t: number): boolean {
  const p: StrokePoint = [clamp(x), clamp(y), t]
  const last = s[s.length - 1]
  if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < STROKE_MIN_STEP) return false
  s.push(p)
  return true
}

// Zamanı sıfırdan başlat; çizgi içi süre korunur, çizgiler arası bekleme sabitlenir
export function normalizeTimes(strokes: Stroke[]): Stroke[] {
  let offset = 0
  return strokes.map((s) => {
    const t0 = s[0]?.[2] ?? 0
    const out = s.map(([x, y, t]) => [x, y, Math.max(0, Math.round(t - t0 + offset))] as StrokePoint)
    offset = (out[out.length - 1]?.[2] ?? offset) + STROKE_GAP_MS
    return out
  })
}

export const pointCount = (strokes: Stroke[]) => strokes.reduce((n, s) => n + s.length, 0)
export function totalDuration(strokes: Stroke[]): number {
  const s = strokes[strokes.length - 1]
  return s && s.length ? s[s.length - 1][2] : 0
}

// lex.strokes_problem ile aynı kural (istemcide hızlı denetim; kayıtta sunucu da denetler)
export function localStrokesProblem(strokes: Stroke[]): string | null {
  if (strokes.length < 1 || strokes.length > STROKE_MAX_LINES) return `Yazım kaydında 1 ile ${STROKE_MAX_LINES} arasında çizgi olmalı`
  if (strokes.some((s) => s.length === 0)) return 'Her çizgi en az bir noktalık bir liste olmalı'
  if (pointCount(strokes) > STROKE_MAX_POINTS) return `Yazım kaydında en çok ${STROKE_MAX_POINTS} nokta olabilir`
  for (const s of strokes) for (const [x, y, t] of s) {
    if (![x, y, t].every(Number.isFinite)) return 'Her nokta [x, y, t] biçiminde üç sayı olmalı'
    if (x < 0 || x > STROKE_BOX || y < 0 || y > STROKE_BOX) return 'Nokta koordinatı 0 ile 1000 arasında olmalı'
    if (t < 0) return 'Zaman (t) 0 veya daha büyük olmalı'
  }
  return null
}

export async function serverStrokesProblem(strokes: Stroke[]): Promise<string | null> {
  const { data, error } = await lexDb().rpc('strokes_problem', { s: strokes })
  if (error) return strokeError(error)
  return (data as string | null) ?? null
}

// Canlandırma: verilen ana kadar çizilmiş kısım (son çizgi yarımsa noktalar kesilir)
export function strokesUntil(strokes: Stroke[], ms: number): Stroke[] {
  const out: Stroke[] = []
  for (const s of strokes) {
    if (!s.length || s[0][2] > ms) break
    out.push(s.filter((p) => p[2] <= ms))
  }
  return out
}

export const pointsAttr = (s: Stroke) => s.map((p) => `${p[0]},${p[1]}`).join(' ')

// Çizgi sırasını ayırt etmek için renkler (sıra numarası da yazılır)
export const STROKE_COLORS = ['#0F6E56', '#B45309', '#534AB7', '#B91C1C', '#1A5F6E', '#7C3AED']
