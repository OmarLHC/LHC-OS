import { NextResponse } from 'next/server'
import { adminClient, requireUser, ROLES } from '@/lib/auth'

// Admin-only changes to people and invitations. The database no longer lets
// anyone change a role or deactivate an account from the browser.
export async function POST(req: Request) {
  const auth = await requireUser(['admin'])
  if (!auth.ok) return auth.response
  const supabase = adminClient()

  const body = await req.json().catch(() => ({}))
  const { action } = body as { action?: string }

  if (action === 'set_role') {
    const { userId, role } = body
    if (!userId || !ROLES.includes(role)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    if (userId === auth.userId && role !== 'admin') {
      return NextResponse.json({ error: "You can't remove your own admin role." }, { status: 400 })
    }
    const { error } = await supabase.from('profiles').update({ role }).eq('id', userId)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'set_active') {
    const { userId, isActive } = body
    if (!userId || typeof isActive !== 'boolean') return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    if (userId === auth.userId && !isActive) {
      return NextResponse.json({ error: "You can't deactivate your own account." }, { status: 400 })
    }
    const { error } = await supabase.from('profiles').update({ is_active: isActive }).eq('id', userId)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'revoke_invite') {
    const { inviteId } = body
    if (!inviteId) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    const { error } = await supabase.from('invitations').delete().eq('id', inviteId).is('accepted_at', null)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
