import { NextResponse } from 'next/server'
import { adminClient, requireUser } from '@/lib/auth'
import { attachmentPath } from '@/lib/attachments'
import { createClient } from '@/lib/supabase/server'

/** Opens a task's attachment: checks the caller can see the task, then redirects to a 5-minute signed link. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser()
  if (!auth.ok) return auth.response

  const { id } = await params
  const supabase = await createClient()
  const { data: task } = await supabase.from('tasks').select('attachment_url').eq('id', id).maybeSingle()
  const path = attachmentPath(task?.attachment_url)
  if (!path) {
    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 })
  }

  const { data, error } = await adminClient().storage.from('lhc-documents').createSignedUrl(path, 300)
  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 })
  }
  return NextResponse.redirect(data.signedUrl, 302)
}
