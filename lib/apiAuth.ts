// API yolları için giriş denetimi. Site kapalıyken bile /api adresleri
// dışarıdan çağrılabilir; ara katman (middleware) bu yolları kapsamaz.
// Bu yüzden her yol kendi başında çağırır: giriş yoksa 401 döner.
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
  return null
}
