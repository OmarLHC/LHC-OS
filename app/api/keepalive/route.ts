import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Supabase pauses Free plan projects after about a week with too few
// database queries. Vercel Cron calls this route twice a day (see
// vercel.json) so the database always sees real activity and stays awake.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  // When CRON_SECRET is set in Vercel, Vercel Cron sends it as a Bearer
  // token. Reject anyone else so the route can't be used by outsiders.
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  // A couple of tiny read-only queries count as database activity.
  const [profiles, projects] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.from('projects').select('id', { count: 'exact', head: true }),
  ])

  const error = profiles.error ?? projects.error
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, at: new Date().toISOString() })
}
