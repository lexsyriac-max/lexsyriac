'use client'

// SEDRA aktarımı (013a): haftalık toplu sürümü aday havuzuna (lex.sedra_*) yükler.
// Yalnız lex admin. Adaylar öğrenciye görünmez; maddeye geçiş ayrı adımdır.
import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { myLexRole } from '@/lib/lex'
import { LexNav, NoRole, ui } from '../components'

type FileInfo = { table: string; rows: number; bytes: number }
type Release = { release_tag: string; generated_at: string | null; row_counts: Record<string, number>; started_at: string; finished_at: string | null }
type Status = { latest: { release: string; generated_at: string; files: FileInfo[] }; releases: Release[] }

const TABLE_LABEL: Record<string, string> = { roots: 'Kökler', lexemes: 'Maddeler', glosses: 'Anlamlar', words: 'Biçimler' }
const ORDER = ['roots', 'lexemes', 'glosses', 'words']

async function call(method: 'GET' | 'POST', body?: object) {
  const r = await fetch('/api/lex/sedra', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null)
  if (!r) return { error: 'Bağlantı hatası' }
  return r.json().catch(() => ({ error: `Sunucu yanıtı okunamadı (${r.status})` }))
}

export default function SedraPage() {
  const locale = useLocale()
  const [role, setRole] = useState<string | null | undefined>(undefined)
  const [status, setStatus] = useState<Status | null>(null)
  const [progress, setProgress] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    myLexRole().then((r) => {
      setRole(r)
      if (r === 'admin') call('GET').then((d) => (d.error ? setError(d.error) : setStatus(d)))
    })
  }, [])

  async function reload() {
    const d = await call('GET')
    if (d.error) setError(d.error)
    else setStatus(d)
  }

  async function run() {
    if (!status) return
    setBusy(true); setError(''); setMsg(''); setProgress({})
    const release = status.latest.release
    try {
      const b = await call('POST', { step: 'begin', release })
      if (b.error) throw new Error(b.error)
      for (const table of ORDER) {
        let offset = 0
        for (;;) {
          setProgress((p) => ({ ...p, [table]: `${offset.toLocaleString('tr-TR')} …` }))
          const d = await call('POST', { step: 'load', table, offset, release })
          if (d.error) throw new Error(`${TABLE_LABEL[table]}: ${d.error}`)
          setProgress((p) => ({ ...p, [table]: `${d.loaded.toLocaleString('tr-TR')} / ${d.total.toLocaleString('tr-TR')}` }))
          if (d.done) break
          offset = d.loaded
        }
      }
      const f = await call('POST', { step: 'finish', release })
      if (f.error) throw new Error(f.error)
      setMsg(`Sürüm ${release} yüklendi.`)
    } catch (e) {
      setError((e as Error).message)
    }
    await reload()
    setBusy(false)
  }

  const last = status?.releases.find((r) => r.finished_at)
  const upToDate = !!status && last?.release_tag === status.latest.release

  return (
    <main className="container" style={{ padding: '1.5rem 0 3rem', maxWidth: 960 }}>
      <LexNav locale={locale} role={role ?? null} />
      {role === null && <NoRole />}
      {role && role !== 'admin' && <div className="card" style={ui.card}>SEDRA aktarımı yalnız lex admin içindir.</div>}
      {role === 'admin' && (
        <>
          <h1 style={{ margin: '0 0 0.75rem', fontSize: '1.5rem' }}>SEDRA aktarımı</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: 0 }}>
            Beth Mardutho&apos;nun haftalık toplu sürümü (CC BY-NC 4.0) aday havuzuna yüklenir. Adaylar öğrenciye
            görünmez ve kendiliğinden madde olmaz. Dosyalar SEDRA&apos;nın indirme adresinden alınır, SHA-256 ile
            denetlenir; API taranmaz.
          </p>
          {error && <div className="card" style={{ ...ui.card, color: 'var(--color-danger, #b00020)' }}>{error}</div>}
          {msg && <div className="card" style={ui.card}>{msg}</div>}
          {!status && !error && <div className="card" style={ui.card}>Yükleniyor…</div>}
          {status && (
            <>
              <div className="card" style={ui.card}>
                <h2 style={ui.h2}>En yeni sürüm: {status.latest.release}</h2>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr><th style={ui.th}>Tablo</th><th style={ui.th}>Satır</th><th style={ui.th}>Boyut</th><th style={ui.th}>Aktarım</th></tr></thead>
                  <tbody>
                    {ORDER.map((t) => {
                      const f = status.latest.files.find((x) => x.table === t)
                      return (
                        <tr key={t}>
                          <td style={ui.td}>{TABLE_LABEL[t]}</td>
                          <td style={ui.td}>{f?.rows.toLocaleString('tr-TR') ?? '—'}</td>
                          <td style={ui.td}>{f ? `${(f.bytes / 1048576).toFixed(1)} MB` : '—'}</td>
                          <td style={ui.td}>{progress[t] ?? ''}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" disabled={busy} onClick={run}>
                    {busy ? 'Yükleniyor…' : upToDate ? 'Yeniden yükle' : 'Bu sürümü yükle'}
                  </button>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    {upToDate ? 'Havuz güncel.' : last ? `Havuzdaki sürüm: ${last.release_tag}` : 'Havuz boş.'} Birkaç dakika sürebilir; sayfayı kapatmayın.
                  </span>
                </div>
              </div>
              <div className="card" style={ui.card}>
                <h2 style={ui.h2}>Yüklenen sürümler</h2>
                {status.releases.length === 0 && <p style={{ margin: 0 }}>Henüz yok.</p>}
                {status.releases.map((r) => (
                  <div key={r.release_tag} style={{ fontSize: '0.85rem', padding: '0.25rem 0' }}>
                    <strong>{r.release_tag}</strong>{' '}
                    {r.finished_at
                      ? `— ${['lexemes', 'glosses', 'words', 'roots'].map((k) => `${TABLE_LABEL[k] ?? k}: ${(r.row_counts?.[k] ?? 0).toLocaleString('tr-TR')}`).join(', ')}; geri çekilen madde: ${r.row_counts?.withdrawn_lexemes ?? 0}`
                      : '— tamamlanmadı'}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </main>
  )
}
