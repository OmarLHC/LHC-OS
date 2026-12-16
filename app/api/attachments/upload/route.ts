import { NextResponse } from 'next/server'
import { adminClient, requireUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const MAX_BYTES = 50 * 1024 * 1024

export async function POST(request: Request) {
  const auth = await requireUser()
  if (!auth.ok) return auth.response

  const form = await request.formData()
  const file = form.get('file')
  const projectId = String(form.get('projectId') || '')
  if (!(file instanceof File) || !file.size) {
    return NextResponse.json({ error: 'Choose a file to attach.' }, { status: 400 })
  }
  if (!/^[A-Za-z0-9-]+$/.test(projectId)) {
    return NextResponse.json({ error: 'Missing project.' }, { status: 400 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File is larger than 50 MB.' }, { status: 400 })
  }

  // The caller must be able to see the project under the normal database rules.
  const supabase = await createClient()
  const { data: project } = await supabase.from('projects').select('id').eq('id', projectId).maybeSingle()
  if (!project) {
    return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  }

  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin'
  const path = `tasks/${projectId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`

  const { error } = await adminClient().storage
    .from('lhc-documents')
    .upload(path, Buffer.from(await file.arrayBuffer()), {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    })
  if (error) {
    return NextResponse.json({ error: 'Upload failed. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ path })
}
