'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Department, ProjectContract } from '@/lib/types'

export const CURRENCIES = ['EGP', 'USD', 'EUR', 'AED', 'SAR'] as const

export function formatMoney(value: number | string | null | undefined, currency = 'EGP') {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return `${currency} ${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
}

const dateOnly = (v?: string | null) => (v ? v.split('T')[0] : '')

/**
 * One form for creating and editing a project, used on the projects list and on a project page.
 * Contract fields show for admins and managers only; the database also blocks everyone else.
 */
export default function ProjectFormModal({ project, contract, departments, isManagement, onClose, onSaved }: {
  project?: any
  contract?: ProjectContract | null
  departments: Department[]
  isManagement: boolean
  onClose: () => void
  onSaved: (projectId: string) => void
}) {
  const isEdit = !!project
  const supabase = createClient()
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: project?.name || '',
    client: project?.client || '',
    location: project?.location || '',
    client_contact_name: project?.client_contact_name || '',
    client_contact_phone: project?.client_contact_phone || '',
    client_contact_email: project?.client_contact_email || '',
    description: project?.description || '',
    department_id: project?.department_id || '',
    priority: project?.priority || 'medium',
    status: project?.status || 'planning',
    start_date: dateOnly(project?.start_date),
    deadline: dateOnly(project?.deadline),
  })
  const [money, setMoney] = useState({
    contract_value: contract?.contract_value != null ? String(contract.contract_value) : '',
    currency: contract?.currency || 'EGP',
    signed_date: dateOnly(contract?.signed_date),
    payment_terms: contract?.payment_terms || '',
  })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<any>) => setForm(p => ({ ...p, [k]: e.target.value }))
  const setM = (k: keyof typeof money) => (e: React.ChangeEvent<any>) => setMoney(p => ({ ...p, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const value = money.contract_value.replace(/,/g, '').trim()
    if (value && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
      alert('Contract value must be a number.')
      return
    }
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      client: form.client.trim() || null,
      location: form.location.trim() || null,
      client_contact_name: form.client_contact_name.trim() || null,
      client_contact_phone: form.client_contact_phone.trim() || null,
      client_contact_email: form.client_contact_email.trim() || null,
      description: form.description.trim() || null,
      department_id: form.department_id || null,
      priority: form.priority,
      status: form.status,
      start_date: form.start_date || null,
      deadline: form.deadline || null,
    }

    let projectId: string = project?.id
    if (isEdit) {
      const res = await fetch('/api/projects/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, payload }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        alert('Save failed: ' + (err.error || 'Unknown error'))
        setSaving(false)
        return
      }
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      const { data, error } = await supabase.from('projects')
        .insert({ ...payload, owner_id: user?.id }).select('id').single()
      if (error || !data) {
        alert('Could not create the project: ' + (error?.message || 'Unknown error'))
        setSaving(false)
        return
      }
      projectId = data.id
    }

    const hasMoney = value || money.signed_date || money.payment_terms.trim()
    if (isManagement && (hasMoney || contract)) {
      const { error } = await supabase.from('project_contracts').upsert({
        project_id: projectId,
        contract_value: value ? Number(value) : null,
        currency: money.currency,
        signed_date: money.signed_date || null,
        payment_terms: money.payment_terms.trim() || null,
      })
      if (error) {
        alert('The project saved, but the contract details did not: ' + error.message)
      }
    }

    onSaved(projectId)
  }

  const input = { width: '100%', padding: '9px 12px', border: '0.5px solid #E8E6E3', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' as const, fontFamily: 'inherit', background: '#fff' }
  const label = { display: 'block' as const, fontSize: '12px', fontWeight: 500 as const, color: '#505151', marginBottom: '6px' }
  const section = { fontSize: '11px', fontWeight: 700 as const, color: '#888', letterSpacing: '0.06em', margin: '22px 0 12px' }
  const field = (l: string, el: React.ReactNode) => <div><label style={label}>{l}</label>{el}</div>

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{ background: '#fff', borderRadius: '16px', width: '100%', maxWidth: '600px', maxHeight: '92vh', overflow: 'auto' }}>
        <form onSubmit={submit}>
          <div style={{ padding: '22px 24px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>{isEdit ? 'Edit project' : 'New project'}</h2>
            <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#888' }}>×</button>
          </div>

          <div style={{ padding: '8px 24px 20px' }}>
            <div style={section}>PROJECT</div>
            <div style={{ display: 'grid', gap: '14px' }}>
              {field('Project name *', <input required value={form.name} onChange={set('name')} style={input} />)}
              <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                {field('Location', <input value={form.location} onChange={set('location')} placeholder="e.g. New Cairo, 5th Settlement" style={input} />)}
                {field('Department', (
                  <select value={form.department_id} onChange={set('department_id')} style={input}>
                    <option value="">None</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                ))}
                {field('Status', (
                  <select value={form.status} onChange={set('status')} style={input}>
                    <option value="planning">Planning</option>
                    <option value="active">Active</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                ))}
                {field('Priority', (
                  <select value={form.priority} onChange={set('priority')} style={input}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                ))}
                {field('Start date', <input type="date" value={form.start_date} onChange={set('start_date')} style={input} />)}
                {field('Handover date', <input type="date" value={form.deadline} onChange={set('deadline')} style={input} />)}
              </div>
              {field('Description', <textarea rows={3} value={form.description} onChange={set('description')} style={{ ...input, resize: 'vertical' }} />)}
            </div>

            <div style={section}>CLIENT</div>
            <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              {field('Client', <input value={form.client} onChange={set('client')} placeholder="Company or owner" style={input} />)}
              {field('Contact person', <input value={form.client_contact_name} onChange={set('client_contact_name')} style={input} />)}
              {field('Contact phone', <input type="tel" inputMode="tel" value={form.client_contact_phone} onChange={set('client_contact_phone')} style={input} />)}
              {field('Contact email', <input type="email" value={form.client_contact_email} onChange={set('client_contact_email')} style={input} />)}
            </div>

            {isManagement && (
              <>
                <div style={section}>CONTRACT · ADMINS AND MANAGERS ONLY</div>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                  {field('Contract value', (
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <select value={money.currency} onChange={setM('currency')} style={{ ...input, width: '84px', flex: 'none' }}>
                        {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                      <input inputMode="decimal" value={money.contract_value} onChange={setM('contract_value')} placeholder="0" style={input} />
                    </div>
                  ))}
                  {field('Contract signed', <input type="date" value={money.signed_date} onChange={setM('signed_date')} style={input} />)}
                </div>
                <div style={{ marginTop: '14px' }}>
                  {field('Payment terms', <textarea rows={2} value={money.payment_terms} onChange={setM('payment_terms')} placeholder="e.g. 30% advance, monthly progress invoices, 5% retention" style={{ ...input, resize: 'vertical' }} />)}
                </div>
              </>
            )}
          </div>

          <div style={{ padding: '14px 24px', borderTop: '0.5px solid #E8E6E3', display: 'flex', justifyContent: 'flex-end', gap: '10px', position: 'sticky', bottom: 0, background: '#fff' }}>
            <button type="button" onClick={onClose}
              style={{ padding: '9px 18px', border: '0.5px solid #E8E6E3', borderRadius: '8px', background: '#fff', fontSize: '14px', cursor: 'pointer' }}>Cancel</button>
            <button type="submit" disabled={saving}
              style={{ padding: '9px 24px', background: '#FFCB1A', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 700, cursor: 'pointer', color: '#000' }}>
              {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
