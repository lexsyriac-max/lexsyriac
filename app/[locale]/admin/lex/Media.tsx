'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  lexDb, explainError, fetchMedia, signedMediaUrls, addMedia, deleteMedia, mediaKindOf,
  LICENSE_LABEL, VOCALIZATION_LABEL, MEDIA_LICENSES, MEDIA_LICENSE_HINT,
  type MediaTarget, type MediaRow, type MediaMeta, type LicenseKind, type Status,
} from '@/lib/lex'
import { StatusBadge, Field, ui } from './components'

const blankMeta = (): MediaMeta => ({
  vocalization: '', speaker: '', license: 'unknown', license_name: '', credit: '', source_url: '', source_note: '',
})

type CommonsHit = {
  title: string; thumb: string; width: number; height: number; page: string
  licenseName: string; license: 'public_domain' | 'open_license' | null; author: string; description: string
}

// Wikimedia Commons görsel araması (/api/lex/media/commons). Seçilen görsel
// sunucuda lisansı yeniden denetlenerek indirilir ve taslak olarak eklenir.
function CommonsSearch({ target, hint, onAdded, onClose }: {
  target: MediaTarget; hint: string; onAdded: () => void; onClose: () => void
}) {
  const [q, setQ] = useState(hint)
  const [hits, setHits] = useState<CommonsHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const [error, setError] = useState('')

  async function search(e?: React.FormEvent) {
    e?.preventDefault()
    const term = q.trim()
    if (!term) return
    setBusy(true); setError(''); setHits(null)
    try {
      const res = await fetch(`/api/lex/media/commons?q=${encodeURIComponent(term)}`)
      const j = await res.json()
      if (!res.ok) setError(j.error ?? 'Arama yapılamadı.')
      else setHits(j.results as CommonsHit[])
    } catch { setError('Arama yapılamadı (bağlantı).') }
    setBusy(false)
  }

  async function add(h: CommonsHit) {
    setAdding(h.title); setError('')
    try {
      const res = await fetch('/api/lex/media/commons', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: h.title, field: target.field, id: target.id }),
      })
      const j = await res.json()
      if (!res.ok) setError(j.error ?? 'Eklenemedi.')
      else { setAdded((a) => [...a, h.title]); onAdded() }
    } catch { setError('Eklenemedi (bağlantı).') }
    setAdding('')
  }

  return (
    <div style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: '0.6rem', marginTop: '0.5rem' }}>
      <form onSubmit={search} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.85rem' }}>Wikimedia Commons</strong>
        <input className="input" style={{ flex: '1 1 200px' }} value={q} maxLength={80}
          placeholder="İngilizce arayın (ör. bread, house)" onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-sm btn-secondary" disabled={busy || !q.trim()}>{busy ? 'Aranıyor…' : 'Ara'}</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Kapat</button>
      </form>
      <p style={{ ...muted, margin: '0.35rem 0 0' }}>
        Yalnız kamu malı, CC0, CC BY ve CC BY-SA görseller eklenebilir. Lisans, yazar ve kaynak adresi kayda kendiliğinden yazılır;
        görsel taslak olarak girer. Yayımlamadan önce görselin kelimeyi doğru gösterdiğini ve dini/kültürel açıdan uygun olduğunu denetleyin.
      </p>
      {error && <p style={{ color: 'var(--color-danger)', margin: '0.35rem 0 0', fontSize: '0.85rem' }}>{error}</p>}
      {hits && hits.length === 0 && <p style={{ ...muted, margin: '0.5rem 0 0' }}>Sonuç yok. Başka bir İngilizce kelime deneyin.</p>}
      {hits && hits.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.5rem', marginTop: '0.5rem' }}>
          {hits.map((h) => {
            const done = added.includes(h.title)
            return (
              <div key={h.title} style={{ border: '1px solid var(--color-border)', borderRadius: 4, padding: '0.3rem',
                opacity: h.license ? 1 : 0.5, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <a href={h.page} target="_blank" rel="noreferrer" title={h.description || h.title}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.thumb} alt={h.description || h.title} loading="lazy"
                    style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: 3, background: '#eee' }} />
                </a>
                <span style={{ fontSize: '0.72rem', fontWeight: 600, color: h.license ? 'var(--color-success)' : 'var(--color-danger)' }}>
                  {h.licenseName || 'Lisans belirtilmemiş'}{h.license ? '' : ' — uygun değil'}
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={h.author}>{h.author || 'Yazar yok'}</span>
                <button type="button" className="btn btn-sm btn-accent"
                  disabled={!h.license || !h.author || !!adding || done} onClick={() => add(h)}>
                  {done ? '✓ Eklendi' : adding === h.title ? 'Ekleniyor…' : 'Ekle'}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function recorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'])
    if (MediaRecorder.isTypeSupported(m)) return m
  return ''
}

// Ses ve görsel paneli: bir madde, anlam, form veya örneğe bağlı medya.
// Yükleme ve kayıt katkıcı+, yayımlama editör, silme admin (veritabanı da denetler).
// compact: başlıksız, satır içi (form tablosu ve örnek listesi için).
export function MediaPanel({ target, role, title, compact = false, locked = false, searchHint = '' }: {
  target: MediaTarget
  role: string | null
  title?: string
  compact?: boolean
  locked?: boolean
  searchHint?: string  // Commons araması için ilk kelime (ör. maddenin İngilizce anlamı)
}) {
  const isEditor = role === 'editor' || role === 'admin'
  const [rows, setRows] = useState<MediaRow[] | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [open, setOpen] = useState(false)
  const [meta, setMeta] = useState<MediaMeta>(blankMeta)
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [commons, setCommons] = useState(false)
  const recRef = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const fileRef = useRef<HTMLInputElement | null>(null)

  const apply = useCallback(async (r: { rows: MediaRow[]; error: string }) => {
    if (r.error) setError(r.error)
    setRows(r.rows)
    setUrls(await signedMediaUrls(r.rows.map((m) => m.storage_path)))
  }, [])

  const { field, id } = target
  useEffect(() => { fetchMedia({ field, id }).then(apply) }, [field, id, apply])
  const reload = () => fetchMedia({ field, id }).then(apply)

  // Bileşen kapanırken açık mikrofonu bırak
  useEffect(() => () => { recRef.current?.stream.getTracks().forEach((t) => t.stop()) }, [])

  async function upload(blobs: { blob: Blob; name: string }[]) {
    setBusy(true); setError(''); setMsg('')
    const errs: string[] = []
    let ok = 0
    for (const { blob, name } of blobs) {
      const r = await addMedia({ field, id }, blob, meta, name)
      if (r.error) errs.push(r.error); else ok++
    }
    setBusy(false)
    if (errs.length) setError(errs.join(' · '))
    if (ok) { setMsg(`${ok} dosya eklendi.`); reload() }
    if (fileRef.current) fileRef.current.value = ''
  }

  async function startRec() {
    setError(''); setMsg('')
    const mime = recorderMime()
    if (!mime || !navigator.mediaDevices?.getUserMedia) { setError('Bu tarayıcı ses kaydını desteklemiyor; dosya yükleyin.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream, { mimeType: mime })
      chunks.current = []
      rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks.current, { type: mime })
        setRecording(false)
        if (blob.size) upload([{ blob, name: 'Kayıt' }])
      }
      recRef.current = rec
      rec.start()
      setRecording(true)
    } catch {
      setError('Mikrofona erişilemedi (tarayıcı izni gerekli).')
    }
  }
  const stopRec = () => recRef.current?.state === 'recording' && recRef.current.stop()

  async function changeStatus(m: MediaRow, status: Status) {
    setError(''); setMsg('')
    const { error: e, count } = await lexDb().from('media').update({ status }, { count: 'exact' }).eq('id', m.id)
    if (e || !count) { setError(e ? explainError(e) : 'Durum değiştirilemedi (yetki yok).'); return }
    reload()
  }

  async function remove(m: MediaRow) {
    if (confirmDel !== m.id) { setConfirmDel(m.id); return }
    setConfirmDel(null); setError(''); setMsg('')
    const err = await deleteMedia(m)
    if (err) setError(err); else setMsg('Silindi.')
    reload()
  }

  const setM = (patch: Partial<MediaMeta>) => setMeta((x) => ({ ...x, ...patch }))
  const sourceUrlBad = !!meta.source_url.trim() && !/^https:\/\/\S+$/.test(meta.source_url.trim())
  const canAdd = !!role && !locked
  const empty = rows !== null && rows.length === 0

  const list = rows === null ? <span style={muted}>Yükleniyor…</span> : (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      {rows.map((m) => (
        <div key={m.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {m.kind === 'audio' ? (
            urls[m.storage_path]
              ? <audio controls preload="none" src={urls[m.storage_path]} style={{ height: 34, maxWidth: 280 }} />
              : <span style={muted}>ses açılamadı</span>
          ) : urls[m.storage_path] ? (
            <a href={urls[m.storage_path]} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[m.storage_path]} alt="" style={{ height: 64, borderRadius: 4, border: '1px solid var(--color-border)' }} />
            </a>
          ) : <span style={muted}>görsel açılamadı</span>}
          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
            {[m.vocalization && VOCALIZATION_LABEL[m.vocalization], m.speaker, m.credit,
              m.license_name || LICENSE_LABEL[m.license]].filter(Boolean).join(' · ')}
            {m.source_url && <> · <a href={m.source_url} target="_blank" rel="noreferrer">kaynak</a></>}
          </span>
          {MEDIA_LICENSE_HINT[m.license].level === 'stop' && (
            <span style={{ fontSize: '0.72rem', color: 'var(--color-danger)' }}>yayımlanamaz: lisans</span>
          )}
          <StatusBadge status={m.status} />
          {isEditor && m.status !== 'published' && (
            <button className="btn btn-sm btn-accent" onClick={() => changeStatus(m, 'published')}>Yayımla</button>
          )}
          {isEditor && m.status !== 'draft' && (
            <button className="btn btn-sm btn-ghost" onClick={() => changeStatus(m, 'draft')}>Taslağa al</button>
          )}
          {role === 'admin' && (
            <button className="btn btn-sm btn-ghost" style={{ color: 'var(--color-danger)' }}
              onClick={() => remove(m)} onBlur={() => setConfirmDel(null)}>
              {confirmDel === m.id ? 'Emin misiniz?' : 'Sil'}
            </button>
          )}
        </div>
      ))}
    </div>
  )

  const form = open && canAdd && (
    <div style={{ borderTop: '1px dashed var(--color-border)', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
      <div style={ui.grid}>
        <Field label="Okunuş (ses için)">
          <select className="input" value={meta.vocalization} onChange={(e) => setM({ vocalization: e.target.value as MediaMeta['vocalization'] })}>
            <option value="">—</option>
            <option value="west">{VOCALIZATION_LABEL.west}</option>
            <option value="east">{VOCALIZATION_LABEL.east}</option>
          </select>
        </Field>
        <Field label="Okuyan / konuşan">
          <input className="input" value={meta.speaker} onChange={(e) => setM({ speaker: e.target.value })} />
        </Field>
        <Field label="Lisans">
          <select className="input" value={meta.license} onChange={(e) => setM({ license: e.target.value as LicenseKind })}>
            {MEDIA_LICENSES.map((k) => <option key={k} value={k}>{LICENSE_LABEL[k]}</option>)}
          </select>
        </Field>
        <Field label="Emek / kaynak (yazar, hazırlayan)">
          <input className="input" value={meta.credit} maxLength={300} onChange={(e) => setM({ credit: e.target.value })} />
        </Field>
        {meta.license === 'open_license' && (
          <Field label="Lisans adı (ör. CC BY-SA 4.0)">
            <input className="input" value={meta.license_name} maxLength={80} onChange={(e) => setM({ license_name: e.target.value })} />
          </Field>
        )}
        <Field label="Kaynak adresi (https://…)">
          <input className="input" value={meta.source_url} maxLength={500} placeholder="https://"
            onChange={(e) => setM({ source_url: e.target.value })} />
        </Field>
        <Field label={meta.license === 'ai_generated' ? 'Kaynak notu (araç ve istem)' : 'Kaynak notu'}>
          <input className="input" value={meta.source_note} maxLength={500} onChange={(e) => setM({ source_note: e.target.value })} />
        </Field>
      </div>
      <p style={{
        margin: '0.4rem 0 0', fontSize: '0.8rem', padding: '0.4rem 0.55rem', borderRadius: 4,
        background: { ok: 'rgba(46,125,50,0.08)', warn: 'rgba(212,160,23,0.14)', stop: 'rgba(198,40,40,0.08)' }[MEDIA_LICENSE_HINT[meta.license].level],
        borderLeft: `3px solid ${{ ok: 'var(--color-success)', warn: '#d4a017', stop: 'var(--color-danger)' }[MEDIA_LICENSE_HINT[meta.license].level]}`,
      }}>
        <strong>{LICENSE_LABEL[meta.license]}:</strong> {MEDIA_LICENSE_HINT[meta.license].text}
      </p>
      {sourceUrlBad && <p style={{ color: 'var(--color-danger)', margin: '0.3rem 0 0', fontSize: '0.8rem' }}>Kaynak adresi https:// ile başlamalı.</p>}
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.5rem' }}>
        <input ref={fileRef} type="file" multiple disabled={busy || recording || sourceUrlBad}
          accept="audio/*,image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const fs = Array.from(e.target.files ?? [])
            const bad = fs.filter((f) => !mediaKindOf(f))
            if (bad.length) { setError(`Desteklenmeyen dosya: ${bad.map((f) => f.name).join(', ')}`); return }
            if (meta.license === 'ai_generated' && fs.some((f) => mediaKindOf(f) === 'audio')) {
              setError('Yapay zekâ üretimi ses kabul edilmez; yalnız görsel.'); if (fileRef.current) fileRef.current.value = ''; return
            }
            if (fs.length) upload(fs.map((f) => ({ blob: f, name: f.name })))
          }} />
        {recording
          ? <button className="btn btn-sm btn-primary" onClick={stopRec}>■ Kaydı bitir ve yükle</button>
          : <button className="btn btn-sm btn-secondary" disabled={busy || meta.license === 'ai_generated' || sourceUrlBad} onClick={startRec}>● Sesi kaydet</button>}
        <button className="btn btn-sm btn-secondary" disabled={busy || recording} onClick={() => setCommons((c) => !c)}>
          {commons ? 'Görsel aramayı gizle' : '🔍 Görsel ara (Wikimedia Commons)'}
        </button>
        {busy && <span style={muted}>Yükleniyor…</span>}
        <button className="btn btn-sm btn-ghost" onClick={() => { stopRec(); setOpen(false); setCommons(false) }}>Kapat</button>
      </div>
      <p style={{ ...muted, margin: '0.35rem 0 0' }}>Ses: MP3, M4A, OGG, WebM, WAV, FLAC · Görsel: JPEG, PNG, WebP · en çok 25 MB · Yukarıdaki lisans bilgisi yüklenen dosyalara yazılır.</p>
      {commons && (
        <CommonsSearch target={target} hint={searchHint}
          onAdded={() => { setMsg('Görsel taslak olarak eklendi.'); reload() }}
          onClose={() => setCommons(false)} />
      )}
    </div>
  )

  const addBtn = canAdd && !open && (
    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setOpen(true); setError(''); setMsg('') }}>+ Ses / görsel</button>
  )

  if (compact) {
    return (
      <div style={{ marginTop: '0.35rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {!empty && list}
          {addBtn}
        </div>
        {form}
        {error && <p style={{ color: 'var(--color-danger)', margin: '0.25rem 0 0', fontSize: '0.8rem' }}>{error}</p>}
        {msg && <p style={{ color: 'var(--color-success)', margin: '0.25rem 0 0', fontSize: '0.8rem' }}>{msg}</p>}
      </div>
    )
  }

  return (
    <div style={{ marginTop: '0.75rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
        <strong style={{ fontSize: '0.9rem' }}>{title ?? 'Ses ve görsel'}</strong>
        <span style={{ marginLeft: 'auto' }}>{addBtn}</span>
      </div>
      {empty ? <span style={muted}>Henüz ses veya görsel yok.</span> : list}
      {form}
      {error && <p style={{ color: 'var(--color-danger)', margin: '0.35rem 0 0', fontSize: '0.85rem' }}>{error}</p>}
      {msg && <p style={{ color: 'var(--color-success)', margin: '0.35rem 0 0', fontSize: '0.85rem' }}>{msg}</p>}
    </div>
  )
}

const muted: React.CSSProperties = { fontSize: '0.8rem', color: 'var(--color-text-muted)' }
