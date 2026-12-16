import { NextResponse } from 'next/server'
import { adminClient, requireUser, MANAGEMENT } from '@/lib/auth'

// Deleting a project removes all its tasks, so only admins and managers can do it.
export async function POST(req: Request) {
  const auth = await requireUser(MANAGEMENT)
  if (!auth.ok) {
    if (auth.response.status === 403) {
      return NextResponse.json({ error: 'Only admins and managers can delete projects.' }, { status: 403 })
    }
    return auth.response
  }

  const { projectId } = await req.json().catch(() => ({}))
  if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 })

  const admin = adminClient()
  const { error: taskErr } = await admin.from('tasks').delete().eq('project_id', projectId)
  if (taskErr) return NextResponse.json({ error: taskErr.message }, { status: 400 })
  const { error } = await admin.from('projects').delete().eq('id', projectId)

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
