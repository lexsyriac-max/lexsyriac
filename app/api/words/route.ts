import { requireUser } from '@/lib/apiAuth'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'

export async function GET() {
  const denied = await requireUser()
  if (denied) return denied

  const supabase = await createClient()

  try {
    const { data, error } = await supabase
      .from('words')
      .select('id, syriac, turkish, word_type')

    if (error) {
      return NextResponse.json({
        success: false,
        error: error.message,
      })
    }

    return NextResponse.json(data)
  } catch (err) {
    return NextResponse.json({
      success: false,
      error: err instanceof Error ? err.message : 'error',
    })
  }
}