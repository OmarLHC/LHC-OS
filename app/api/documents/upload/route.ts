import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createClient as createServerClient } from '@/lib/supabase/server'
import { pick } from '@/lib/auth'
import { sendTaskCompletedEmail } from '@/lib/notify'

export async function POST(request: Request) {
  // Verify user is authenticated first
  const userSupabase = await createServerClient()
  const { data: { user }, error: authError } = await userSupabase.auth.getUser()
  if (!user || authError) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const raw = await request.json().catch(() => ({}))
  // Only accept the fields the upload form sends; new documents always start as pending.
  const body = pick<Record<string, any>>(raw, ['project_id', 'task_id', 'name', 'description', 'category', 'file_name', 'file_size', 'file_type', 'storage_path'])
  if (!body.project_id || !body.name || typeof body.storage_path !== 'string' || !body.storage_path.startsWith(`documents/${body.project_id}/`)) {
    return NextResponse.json({ error: 'Missing or invalid document details' }, { status: 400 })
  }

  // Use service role to bypass RLS for the insert
  const adminSupabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const { data, error } = await adminSupabase.from('documents').insert({
    ...body,
    status: 'pending',
    uploaded_by: user.id,
  }).select().single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  // Auto-complete linked task if complete_on_upload is set
  if (body.task_id) {
    const { data: task } = await adminSupabase
      .from('tasks')
      .select('id, status, complete_on_upload')
      .eq('id', body.task_id)
      .single()

    if (task?.complete_on_upload && task.status !== 'done') {
      await adminSupabase.from('tasks').update({ status: 'done' }).eq('id', task.id)
      await sendTaskCompletedEmail(task.id).catch(() => {})
    }
  }

  return NextResponse.json({ data })
}
