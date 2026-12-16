/**
 * Task attachments live in the private "lhc-documents" bucket under tasks/<projectId>/.
 * tasks.attachment_url holds the storage path. Older rows may hold a full
 * public URL, which never opened because the bucket is private, so both forms
 * are read here.
 */
export function attachmentPath(stored: string | null | undefined): string | null {
  if (!stored) return null
  let path = stored
  const m = stored.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/lhc-documents\/([^?#]+)/)
  if (m) path = decodeURIComponent(m[1])
  else if (/^https?:\/\//i.test(stored)) return null
  if (!path.startsWith('tasks/') || path.includes('..')) return null
  return path
}

/** Link that opens a task's attachment through a short-lived signed URL. */
export function attachmentHref(taskId: string) {
  return `/api/attachments/task/${taskId}`
}

/**
 * Uploads a task attachment from the browser through the server and returns
 * the storage path to save on the task, or throws with a readable message.
 */
export async function uploadTaskAttachment(projectId: string, file: File): Promise<string> {
  const body = new FormData()
  body.append('file', file)
  body.append('projectId', projectId)
  const res = await fetch('/api/attachments/upload', { method: 'POST', body })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.path) throw new Error(json.error || 'Upload failed')
  return json.path as string
}
