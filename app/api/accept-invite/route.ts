import { NextRequest, NextResponse } from 'next/server'
import { adminClient } from '@/lib/auth'

const supabase = adminClient()

// Public lookup used by the invite page before the person has an account.
// Returns only what the page shows, and only for a valid token.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')
  if (!token) return NextResponse.json({ error: 'Invalid or expired invitation.' }, { status: 400 })
  const { data: invite } = await supabase
    .from('invitations').select('email, full_name, expires_at, accepted_at')
    .eq('token', token).maybeSingle()
  if (!invite) return NextResponse.json({ error: 'Invalid or expired invitation.' }, { status: 404 })
  if (invite.accepted_at) return NextResponse.json({ error: 'This invitation has already been used.' }, { status: 400 })
  if (new Date(invite.expires_at) < new Date()) return NextResponse.json({ error: 'This invitation has expired.' }, { status: 400 })
  return NextResponse.json({ email: invite.email, full_name: invite.full_name })
}

export async function POST(req: NextRequest) {
  try {
    const { token, password } = await req.json()
    if (!token || typeof token !== 'string') return NextResponse.json({ error: 'Invalid invitation.' }, { status: 400 })
    if (typeof password !== 'string' || password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 })
    }

    // Validate invitation
    const { data: invite, error: invErr } = await supabase
      .from('invitations').select('*').eq('token', token).single()

    if (invErr || !invite) return NextResponse.json({ error: 'Invalid invitation.' }, { status: 400 })
    if (invite.accepted_at) return NextResponse.json({ error: 'Invitation already used.' }, { status: 400 })
    if (new Date(invite.expires_at) < new Date()) return NextResponse.json({ error: 'Invitation expired.' }, { status: 400 })

    // Create auth user
    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email: invite.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: invite.full_name }
    })

    if (authErr) return NextResponse.json({ error: authErr.message }, { status: 400 })

    // Create profile
    const { error: profileErr } = await supabase.from('profiles').insert({
      id: authData.user.id,
      full_name: invite.full_name,
      email: invite.email,
      role: invite.role,
      department_id: invite.department_id,
      title: invite.title,
    })

    if (profileErr) {
      // Rollback auth user
      await supabase.auth.admin.deleteUser(authData.user.id)
      return NextResponse.json({ error: profileErr.message }, { status: 500 })
    }

    // Mark invitation as accepted
    await supabase.from('invitations').update({ accepted_at: new Date().toISOString() }).eq('id', invite.id)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to activate account.' }, { status: 500 })
  }
}
