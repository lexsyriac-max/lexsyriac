// API yolları için yetki denetimi. Site kapalıyken bile /api adresleri
// dışarıdan çağrılabilir; ara katman (middleware) bu yolları kapsamaz.
// Bu yüzden her yol kendi başında çağırır.
// Kural middleware ile aynı: yalnız demo admin (profiles.role = 'admin') ya da
// lex ekibi (lex.user_role, katkıcı ve üstü). Kayıt olmuş sıradan hesap
// (siteye kayıt açık olsa bile) hiçbir yolu kullanamaz.
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'

export async function requireUser(): Promise<NextResponse | null> {
  const store = await cookies()
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => store.getAll(), setAll: () => {} } }
  )
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Giriş gerekli.' }, { status: 401 })

  const { data: profile } = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (profile?.role === 'admin') return null
  const { data: team } = await sb.schema('lex').rpc('has_role', { min_role: 'contributor' })
  if (team === true) return null
  return NextResponse.json({ error: 'Bu işlem için ekip yetkisi gerekir.' }, { status: 403 })
}
