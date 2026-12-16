import { NextResponse } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'

export type Role = 'admin' | 'manager' | 'employee'
export const ROLES: Role[] = ['admin', 'manager', 'employee']
export const MANAGEMENT: Role[] = ['admin', 'manager']

export type Profile = {
  id: string
  role: Role
  is_active: boolean | null
  full_name: string | null
  email: string | null
  department_id: string | null
}

/** Server-only client with the service role key. Never import into client components. */
export function adminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
}

type AuthResult =
  | { ok: true; userId: string; profile: Profile }
  | { ok: false; response: NextResponse }

/**
 * Checks the caller is logged in, has an active profile and, if `roles` is given,
 * holds one of those roles. Use at the top of every API route that touches data.
 */
export async function requireUser(roles?: Role[]): Promise<AuthResult> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const { data: profile } = await adminClient()
    .from('profiles')
    .select('id, role, is_active, full_name, email, department_id')
    .eq('id', user.id)
    .single()

  if (!profile || profile.is_active === false) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  if (roles && !roles.includes(profile.role as Role)) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  }
  return { ok: true, userId: user.id, profile: profile as Profile }
}

export function isManagement(profile: Profile) {
  return MANAGEMENT.includes(profile.role)
}

/** Escape text before putting it into an HTML email. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value) && value.length <= 254
}

/** Keep only the listed keys from an object sent by the browser. */
export function pick<T extends Record<string, unknown>>(obj: unknown, keys: readonly string[]): Partial<T> {
  const out: Record<string, unknown> = {}
  if (!obj || typeof obj !== 'object') return out as Partial<T>
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = (obj as Record<string, unknown>)[k]
  }
  return out as Partial<T>
}
