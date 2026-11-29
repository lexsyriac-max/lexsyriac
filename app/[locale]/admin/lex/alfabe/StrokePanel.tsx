'use client'

import { useEffect, useRef, useState } from 'react'
import { lexDb, type Status } from '@/lib/lex'
import {
  positionForms, POSITION_LABEL, SCRIPT_KIND_LABEL,
  type ScriptSign, type ScriptKind, type LetterPosition,
} from '@/lib/lexAlphabet'
import {
  fetchStrokes, strokeError, pushThinned, normalizeTimes, pointCount, totalDuration, strokesUntil,
  localStrokesProblem, serverStrokesProblem, pointsAttr,
  STROKE_BOX, STROKE_FONT_SIZE, STROKE_BASELINE, STROKE_MAX_LINES, STROKE_MAX_POINTS, STROKE_WIDTH, STROKE_COLORS,
  type Stroke, type StrokeRow,
} from '@/lib/lexStrokes'
import { sertoFont, estrangeloFont } from '@/lib/syriacFonts'
import { Field, StatusBadge, ui } from '../components'
import { StatusControl } from '../ogren/shared'

const FONT: Record<ScriptKind, string> = { serto: sertoFont.className, estrangelo: estrangeloFont.className }
const SCRIPTS: ScriptKind[] = ['serto', 'estrangelo']
const keyOf = (s: ScriptKind, p: LetterPosition) => `${s}:${p}`
const HOLD_MS = 700

// Yazım kaydı: her yazı × konum için bir kayıt. Yazım sırası içeriktir (Kadir/ekip yazar).
export function StrokePanel({ sign, role, canPublish }: { sign: ScriptSign; role: string | null; canPublish: boolean }) {
  const forms = positionForms(sign.glyph, sign.kind === 'letter' ? sign.joining : 'dual')
  const [rows, setRows] = useState<StrokeRow[] | null>(null)
  const [script, setScript] = useState<ScriptKind>('serto')
  const [position, setPosition] = useState<LetterPosition>('isolated')
  const [drafts, setDrafts] = useState<Record<string, Stroke[]>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [showGlyph, setShowGlyph] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => { fetchStrokes(sign.id).then((r) => { setRows(r.rows); if (r.error) setError(r.error) }) }, [sign.id])
  const reload = () => fetchStrokes(sign.id).then((r) => { setRows(r.rows); if (r.error) setError(r.error) })

  const k = keyOf(script, position)
  const saved = (rows ?? []).find((r) => r.script === script && r.position === position) ?? null
  const draft = drafts[k]
  const recording = draft !== undefined || (rows !== null && !saved)
  const strokes: Stroke[] = recording ? (draft ?? []) : (saved?.strokes ?? [])
  const glyphText = forms.find((f) => f.pos === position)?.text ?? sign.glyph
  const canWrite = !!role
  const locked = !!saved && !canPublish && (saved.status === 'reviewed' || saved.status === 'published')
  const note = notes[k] ?? saved?.source_note ?? ''

  const setDraft = (s: Stroke[] | undefined) => setDrafts((d) => {
    const n = { ...d }
    if (s === undefined) delete n[k]; else n[k] = s
    return n
  })
  function select(s: ScriptKind, p: LetterPosition) {
    setScript(s); setPosition(p); setError(''); setMsg(''); setConfirmDelete(false)
  }

  async function save() {
    setError(''); setMsg('')
    const list = normalizeTimes(draft ?? [])
    const local = localStrokesProblem(list)
    if (local) { setError(local + '.'); return }
    if (!note.trim()) { setError('Kaynak notu gerekli: kim yazdı, hangi geleneğe / el yazısına göre.'); return }
    setBusy(true)
    const server = await serverStrokesProblem(list)
    if (server) { setBusy(false); setError(server + '.'); return }
    const res = saved
      ? await lexDb().from('script_stroke').update({ strokes: list, source_note: note.trim() }, { count: 'exact' }).eq('id', saved.id)
      : await lexDb().from('script_stroke').insert({
          sign_id: sign.id, script, position, strokes: list, source_note: note.trim(), origin: 'human',
        }, { count: 'exact' })
    setBusy(false)
    if (res.error || !res.count) { setError(res.error ? strokeError(res.error) : 'Kaydedilemedi (yetki yok).'); return }
    await reload()
    setDraft(undefined)
    setNotes((n) => { const x = { ...n }; delete x[k]; return x })
    setMsg('Yazım kaydı kaydedildi.')
  }

  async function changeStatus(status: Status) {
    if (!saved) return
    setError(''); setMsg(''); setBusy(true)
    const { error: e, count } = await lexDb().from('script_stroke').update({ status }, { count: 'exact' }).eq('id', saved.id)
    setBusy(false)
    if (e || !count) { setError(e ? strokeError(e) : 'Durum değiştirilemedi (yetki yok).'); return }
    reload()
  }

  async function remove() {
    if (!saved) return
    setError(''); setMsg(''); setBusy(true)
    const { error: e, count } = await lexDb().from('script_stroke').delete({ count: 'exact' }).eq('id', saved.id)
    setBusy(false); setConfirmDelete(false)
    if (e || !count) { setError(e ? strokeError(e) : 'Silinemedi (yalnız yönetici siler).'); return }
    await reload()
    setMsg('Kayıt silindi.')
  }

  const nPoints = pointCount(strokes)

  return (
    <section className="card" style={ui.card}>
      <h2 style={ui.h2}>Yazım kaydı</h2>
      <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
        Harfi her yazı ve konum için çizgi sırasıyla yazın (kalem, parmak ya da fare; iPad + kalem önerilir). Yazma
        alıştırmaları bu kaydı canlandırır. Soluk harf yazı tipinden gelir, yalnız yol gösterir. Yazım sırası ve
        dayanağı kaynak notuna yazılır.
      </p>

      <table style={{ borderCollapse: 'collapse', marginBottom: '0.75rem' }}>
        <thead>
          <tr>
            <th style={ui.th}></th>
            {forms.map((f) => <th key={f.pos} style={{ ...ui.th, textAlign: 'center' }}>{POSITION_LABEL[f.pos]}</th>)}
          </tr>
        </thead>
        <tbody>
          {SCRIPTS.map((s) => (
            <tr key={s}>
              <td style={{ ...ui.td, fontSize: '0.8rem' }}>{SCRIPT_KIND_LABEL[s]}</td>
              {forms.map((f) => {
                const r = (rows ?? []).find((x) => x.script === s && x.position === f.pos)
                const active = s === script && f.pos === position
                const pending = drafts[keyOf(s, f.pos)] !== undefined
                return (
                  <td key={f.pos} style={{ ...ui.td, textAlign: 'center', padding: '0.25rem' }}>
                    <button type="button" onClick={() => select(s, f.pos)} title={`${SCRIPT_KIND_LABEL[s]} · ${POSITION_LABEL[f.pos]}`}
                      style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: 4, cursor: 'pointer',
                        background: active ? 'var(--color-accent-light)' : 'transparent',
                        border: `1px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`, borderRadius: 6,
                      }}>
                      <StrokeSvg size={56} glyph={f.text} fontClass={FONT[s]} strokes={r?.strokes ?? []} showGlyph thin />
                      <span style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                        {pending ? 'çiziliyor' : r ? `${r.strokes.length} çizgi` : 'yok'}
                      </span>
                      {r && <StatusBadge status={r.status} />}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {rows === null ? <span>Yükleniyor…</span> : (
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ width: '100%', maxWidth: 440 }}>
            {recording && canWrite && !locked ? (
              <Recorder key={k} glyph={glyphText} fontClass={FONT[script]} showGlyph={showGlyph}
                strokes={strokes} onChange={(s) => setDraft(s)} onLimit={setError} />
            ) : (
              <Player key={k + (saved?.updated_at ?? '')} glyph={glyphText} fontClass={FONT[script]} showGlyph={showGlyph} strokes={strokes} />
            )}
          </div>

          <div style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.85rem' }}>
            <strong>{SCRIPT_KIND_LABEL[script]} · {POSITION_LABEL[position]}</strong>
            <span style={{ color: 'var(--color-text-muted)' }}>
              {strokes.length}/{STROKE_MAX_LINES} çizgi · {nPoints}/{STROKE_MAX_POINTS} nokta
              {strokes.length > 0 && ` · ${(totalDuration(normalizeTimes(strokes)) / 1000).toFixed(1)} sn`}
            </span>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <input type="checkbox" checked={showGlyph} onChange={(e) => setShowGlyph(e.target.checked)} /> Soluk harfi göster
            </label>

            {saved && !recording && (
              <>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span>Durum:</span>
                  <StatusControl status={saved.status} canEdit={canPublish} busy={busy} onChange={changeStatus} />
                </div>
                <span style={{ color: 'var(--color-text-muted)' }}>Kaynak: {saved.source_note ?? '—'}</span>
                {locked && <span style={{ color: 'var(--color-text-muted)' }}>İncelenmiş/yayımlanmış kaydı yalnız editör değiştirir.</span>}
                {canWrite && !locked && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary" disabled={busy} onClick={() => { setMsg(''); setDraft([]) }}>Yeniden kaydet</button>
                    {role === 'admin' && (confirmDelete ? (
                      <>
                        <button className="btn" style={{ background: 'var(--color-danger)', color: '#fff' }} disabled={busy} onClick={remove}>Evet, sil</button>
                        <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>Vazgeç</button>
                      </>
                    ) : (
                      <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>Kaydı sil</button>
                    ))}
                  </div>
                )}
              </>
            )}

            {recording && canWrite && !locked && (
              <>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button className="btn btn-ghost btn-sm" disabled={!strokes.length} onClick={() => setDraft(strokes.slice(0, -1))}>Son çizgiyi geri al</button>
                  <button className="btn btn-ghost btn-sm" disabled={!strokes.length} onClick={() => setDraft([])}>Temizle</button>
                </div>
                <Field label="Kaynak notu (yazan ve dayanak; ör. Kadir Doğru — Serto el yazısı)">
                  <textarea className="input" rows={2} value={note}
                    onChange={(e) => setNotes((n) => ({ ...n, [k]: e.target.value }))} />
                </Field>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" disabled={busy || !strokes.length} onClick={save}>
                    {busy ? 'Kaydediliyor…' : 'Kaydet'}
                  </button>
                  {saved && <button className="btn btn-ghost" disabled={busy} onClick={() => { setDraft(undefined); setError('') }}>Vazgeç</button>}
                </div>
                {strokes.length > 0 && <MiniPlayer glyph={glyphText} fontClass={FONT[script]} strokes={normalizeTimes(strokes)} />}
              </>
            )}
            {!canWrite && <span style={{ color: 'var(--color-text-muted)' }}>Kayıt için ekip rolü gerekir.</span>}

            {error && <p style={{ color: 'var(--color-danger)', margin: 0 }}>{error}</p>}
            {msg && <p style={{ color: 'var(--color-success)', margin: 0 }}>{msg}</p>}
          </div>
        </div>
      )}
    </section>
  )
}

// SVG çizimi: soluk harf, taban çizgisi, çizgiler (sıra rengi ve numarası)
function StrokeSvg({ size, glyph, fontClass, strokes, showGlyph, thin, numbers, svgRef, handlers, cursor }: {
  size: number | string
  glyph: string
  fontClass: string
  strokes: Stroke[]
  showGlyph: boolean
  thin?: boolean
  numbers?: boolean
  svgRef?: React.Ref<SVGSVGElement>
  handlers?: React.SVGProps<SVGSVGElement>
  cursor?: string
}) {
  const w = thin ? STROKE_WIDTH * 1.6 : STROKE_WIDTH
  return (
    <svg ref={svgRef} viewBox={`0 0 ${STROKE_BOX} ${STROKE_BOX}`} width={size} height={size} {...handlers}
      style={{
        display: 'block', background: '#fff', borderRadius: 6, border: thin ? undefined : '1px solid var(--color-border)',
        touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor, width: size, height: 'auto', aspectRatio: '1',
      }}>
      {!thin && (
        <>
          <line x1={0} x2={STROKE_BOX} y1={STROKE_BASELINE} y2={STROKE_BASELINE} stroke="#d6cfc4" strokeWidth={3} strokeDasharray="14 10" />
          <line x1={500} x2={500} y1={0} y2={STROKE_BOX} stroke="#eee8de" strokeWidth={2} />
        </>
      )}
      {showGlyph && (
        <text x={500} y={STROKE_BASELINE} fontSize={STROKE_FONT_SIZE} textAnchor="middle" direction="rtl"
          className={fontClass} fill="#000" fillOpacity={thin ? 0.22 : 0.13} style={{ pointerEvents: 'none' }}>
          {glyph}
        </text>
      )}
      {strokes.map((s, i) => {
        const c = STROKE_COLORS[i % STROKE_COLORS.length]
        if (!s.length) return null
        return (
          <g key={i} style={{ pointerEvents: 'none' }}>
            {s.length === 1
              ? <circle cx={s[0][0]} cy={s[0][1]} r={w * 0.7} fill={c} />
              : <polyline points={pointsAttr(s)} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
            {numbers && (
              <g>
                <circle cx={s[0][0]} cy={s[0][1]} r={26} fill="#fff" stroke={c} strokeWidth={4} />
                <text x={s[0][0]} y={s[0][1] + 11} fontSize={32} textAnchor="middle" fill={c} fontWeight={700}>{i + 1}</text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}

// Kayıt tuvali: Pointer Events; kalem görüldükten sonra dokunma (avuç) yok sayılır
function Recorder({ glyph, fontClass, showGlyph, strokes, onChange, onLimit }: {
  glyph: string; fontClass: string; showGlyph: boolean; strokes: Stroke[]
  onChange: (s: Stroke[]) => void; onLimit: (m: string) => void
}) {
  const svgRef = useRef<SVGSVGElement>(null)
  const active = useRef<{ id: number; stroke: Stroke } | null>(null)
  const penSeen = useRef(false)
  const [live, setLive] = useState<Stroke | null>(null)

  const toBox = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM()
    if (!svg || !m) return null
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }

  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (e.pointerType === 'pen') penSeen.current = true
    if (e.pointerType === 'touch' && penSeen.current) return
    if (e.button > 0 || active.current) return
    if (strokes.length >= STROKE_MAX_LINES) { onLimit(`En çok ${STROKE_MAX_LINES} çizgi.`); return }
    if (pointCount(strokes) >= STROKE_MAX_POINTS) { onLimit(`En çok ${STROKE_MAX_POINTS} nokta.`); return }
    const p = toBox(e.clientX, e.clientY)
    if (!p) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const stroke: Stroke = []
    pushThinned(stroke, p.x, p.y, e.timeStamp)
    active.current = { id: e.pointerId, stroke }
    onLimit('')
    setLive([...stroke])
  }

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const a = active.current
    if (!a || a.id !== e.pointerId) return
    const native = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }
    const list = native.getCoalescedEvents?.() ?? []
    let added = false
    for (const ev of list.length ? list : [native]) {
      const p = toBox(ev.clientX, ev.clientY)
      if (p && pushThinned(a.stroke, p.x, p.y, ev.timeStamp)) added = true
    }
    if (added) setLive([...a.stroke])
  }

  function up(e: React.PointerEvent<SVGSVGElement>) {
    const a = active.current
    if (!a || a.id !== e.pointerId) return
    const p = toBox(e.clientX, e.clientY)
    if (p) pushThinned(a.stroke, p.x, p.y, e.timeStamp)
    active.current = null
    setLive(null)
    const total = pointCount(strokes) + a.stroke.length
    if (total > STROKE_MAX_POINTS) { onLimit(`Bu çizgiyle ${STROKE_MAX_POINTS} nokta sınırı aşılıyor; çizgi eklenmedi.`); return }
    onChange([...strokes, a.stroke])
  }

  const shown = live ? [...strokes, live] : strokes
  return (
    <StrokeSvg size="100%" glyph={glyph} fontClass={fontClass} strokes={shown} showGlyph={showGlyph} numbers
      svgRef={svgRef} cursor="crosshair"
      handlers={{ onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }} />
  )
}

// Canlandırma: zamanı t'ye göre oynatır
function useAnimation(strokes: Stroke[]) {
  const [ms, setMs] = useState<number | null>(null)
  const raf = useRef(0)
  const total = totalDuration(strokes)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  function play() {
    cancelAnimationFrame(raf.current)
    const start = performance.now()
    const tick = (now: number) => {
      const el = now - start
      if (el > total + HOLD_MS) { setMs(null); return }
      setMs(el)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  function stop() { cancelAnimationFrame(raf.current); setMs(null) }
  return { ms, play, stop, shown: ms === null ? strokes : strokesUntil(strokes, ms) }
}

function Player({ glyph, fontClass, showGlyph, strokes }: { glyph: string; fontClass: string; showGlyph: boolean; strokes: Stroke[] }) {
  const a = useAnimation(strokes)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <StrokeSvg size="100%" glyph={glyph} fontClass={fontClass} strokes={a.shown} showGlyph={showGlyph} numbers={a.ms === null} />
      {strokes.length > 0 ? (
        <div>
          <button className="btn btn-secondary btn-sm" onClick={a.ms === null ? a.play : a.stop}>
            {a.ms === null ? '▶ Canlandır' : '■ Durdur'}
          </button>
        </div>
      ) : <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Kayıt yok.</span>}
    </div>
  )
}

// Kayıt sırasında yan önizleme: çizilenin nasıl canlanacağı
function MiniPlayer({ glyph, fontClass, strokes }: { glyph: string; fontClass: string; strokes: Stroke[] }) {
  const a = useAnimation(strokes)
  return (
    <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
      <StrokeSvg size={120} glyph={glyph} fontClass={fontClass} strokes={a.shown} showGlyph />
      <button className="btn btn-secondary btn-sm" onClick={a.ms === null ? a.play : a.stop}>
        {a.ms === null ? '▶ Canlandır' : '■ Durdur'}
      </button>
    </div>
  )
}
