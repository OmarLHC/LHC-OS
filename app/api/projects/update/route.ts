import { NextResponse } from 'next/server'
import { adminClient, requireUser, isManagement, pick } from '@/lib/auth'

// Fields the app is allowed to change on a project. Anything else in the request is ignored.
const EDITABLE = ['name', 'client', 'location', 'client_contact_name', 'client_contact_phone', 'client_contact_email', 'description', 'status', 'priority', 'department_id', 'deadline', 'start_date'] as const
const STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled']

export async function POST(req: Request) {
  const auth = await requireUser()
  if (!auth.ok) return auth.response

  const { projectId, payload } = await req.json().catch(() => ({}))
  if (!projectId || !payload) return NextResponse.json({ error: 'Missing data' }, { status: 400 })

  const admin = adminClient()
  const { data: project } = await admin
    .from('projects').select('id, owner_id, department_id').eq('id', projectId).maybeSingle()
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  // Same rule as the database: management, the project owner, or the project's department.
  const allowed = isManagement(auth.profile)
    || project.owner_id === auth.userId
    || (!!project.department_id && project.department_id === auth.profile.department_id)
  if (!allowed) return NextResponse.json({ error: 'You do not have permission to edit this project.' }, { status: 403 })

  const update = pick<Record<string, unknown>>(payload, EDITABLE)
  if ('status' in update && !STATUSES.includes(String(update.status))) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
  }
  // Only management can move a project to another department.
  if ('department_id' in update && update.department_id !== project.department_id && !isManagement(auth.profile)) {
    delete update.department_id
  }
  if ('name' in update && !String(update.name ?? '').trim()) {
    return NextResponse.json({ error: 'Project name is required' }, { status: 400 })
  }
  if (Object.keys(update).length === 0) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })

  const { error } = await admin.from('projects').update(update).eq('id', projectId)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
