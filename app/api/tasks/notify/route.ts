import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { sendTaskCompletedEmail } from '@/lib/notify'

export async function POST(req: Request) {
  const auth = await requireUser()
  if (!auth.ok) return auth.response

  const { taskId } = await req.json().catch(() => ({}))
  if (!taskId || typeof taskId !== 'string') return NextResponse.json({ error: 'Missing taskId' }, { status: 400 })

  // The caller must be able to see the task under their own permissions.
  const supabase = await createClient()
  const { data: visible } = await supabase.from('tasks').select('id').eq('id', taskId).maybeSingle()
  if (!visible) return NextResponse.json({ error: 'Task not found' }, { status: 404 })

  const { sent } = await sendTaskCompletedEmail(taskId)
  return NextResponse.json({ ok: true, notified: sent })
}
