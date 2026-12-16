'use client'
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import {
  billingTotals, invoiceState, paidOn, INVOICE_KINDS, PAYMENT_METHODS, STATE_LABELS,
  type Invoice, type Payment, type Totals,
} from '@/lib/billing'
import { CURRENCIES, formatMoney } from './ProjectFormModal'

const today = () => new Date().toISOString().slice(0, 10)
const fmtDate = (d: string | null) => (d ? format(new Date(d), 'MMM d, yyyy') : '—')

function MoneyList({ totals, color }: { totals: Totals; color?: string }) {
  const e = Object.entries(totals).filter(([, v]) => v > 0)
  if (!e.length) return <span style={{ color: '#B4B4B5', fontSize: '16px', fontWeight: 700 }}>—</span>
  return <>{e.map(([c, v]) => <div key={c} style={{ fontSize: '16px', fontWeight: 700, color }}>{formatMoney(v, c)}</div>)}</>
}

/** Invoices and payments for one project. Shown to admins and managers only; the database enforces the same. */
export default function BillingPanel({ projectId, contract }: { projectId: string; contract: any }) {
  const supabase = createClient()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [editInvoice, setEditInvoice] = useState<Partial<Invoice> | null>(null)
  const [editPayment, setEditPayment] = useState<Partial<Payment> | null>(null)

  useEffect(() => { load() }, [projectId])

  async function load() {
    const [{ data: inv, error: e1 }, { data: pay, error: e2 }] = await Promise.all([
      supabase.from('project_invoices').select('*').eq('project_id', projectId).order('issue_date', { ascending: false }),
      supabase.from('project_payments').select('*').eq('project_id', projectId).order('received_date', { ascending: false }),
    ])
    if (e1 || e2) alert('Could not load billing: ' + (e1 || e2)!.message)
    setInvoices((inv || []) as Invoice[])
    setPayments((pay || []) as Payment[])
    setLoading(false)
  }

  async function removePayment(p: Payment) {
    if (!confirm(`Delete the payment of ${formatMoney(p.amount, p.currency)} received ${fmtDate(p.received_date)}?`)) return
    const { error } = await supabase.from('project_payments').delete().eq('id', p.id)
    if (error) { alert('Delete failed: ' + error.message); return }
    load()
  }

  async function cancelInvoice(i: Invoice) {
    if (!confirm(`Cancel invoice ${i.invoice_number || ''} for ${formatMoney(i.amount, i.currency)}? It stays on record but stops counting as billed.`)) return
    const { error } = await supabase.from('project_invoices').update({ status: 'cancelled' }).eq('id', i.id)
    if (error) { alert('Could not cancel: ' + error.message); return }
    load()
  }

  if (loading) return <div style={{ padding: '30px', textAlign: 'center', color: '#888' }}>Loading billing...</div>

  const t = billingTotals(invoices, payments)
  const cv = contract?.contract_value != null ? Number(contract.contract_value) : null
  const cc = contract?.currency || 'EGP'
  const billedPct = cv ? Math.round(((t.billed[cc] || 0) / cv) * 100) : null
  const card = { background: '#fff', borderRadius: '12px', border: '0.5px solid #E8E6E3', padding: '16px 18px' }
  const label = { fontSize: '11px', color: '#888', fontWeight: 600, letterSpacing: '0.05em', marginBottom: '6px' }
  const th = { padding: '10px 14px', borderBottom: '0.5px solid #E8E6E3', fontWeight: 600, fontSize: '11px', color: '#888', textAlign: 'left' as const, letterSpacing: '0.05em' }
  const td = { padding: '10px 14px', borderBottom: '0.5px solid #F0EEEB', fontSize: '13px' }
  const btn = { padding: '7px 14px', background: '#FFCB1A', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', color: '#000' }
  const small = { padding: '3px 8px', background: '#fff', border: '0.5px solid #E8E6E3', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', color: '#505151' }

  return (
    <div>
      <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
        <div style={card}>
          <div style={label}>CONTRACT</div>
          <MoneyList totals={cv != null ? { [cc]: cv } : {}} />
          {billedPct != null && <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>{billedPct}% billed</div>}
        </div>
        <div style={card}><div style={label}>BILLED</div><MoneyList totals={t.billed} /></div>
        <div style={card}><div style={label}>RECEIVED</div><MoneyList totals={t.received} color="#0F6E56" /></div>
        <div style={card}>
          <div style={label}>OUTSTANDING</div><MoneyList totals={t.outstanding} />
          {Object.values(t.overdue).some(v => v > 0) && (
            <div style={{ fontSize: '12px', color: '#A32D2D', marginTop: '4px' }}>
              {Object.entries(t.overdue).filter(([, v]) => v > 0).map(([c, v]) => formatMoney(v, c)).join(' · ')} overdue
            </div>
          )}
        </div>
      </div>

      <div style={{ ...card, padding: 0, marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>Invoices</h3>
          <button style={btn} onClick={() => setEditInvoice({ currency: cc })}>+ Invoice</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '680px' }}>
            <thead><tr>{['NUMBER', 'TYPE', 'ISSUED', 'DUE', 'AMOUNT', 'PAID', 'STATUS', ''].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {invoices.map(i => {
                const st = invoiceState(i, payments)
                const [lbl, bg, fg] = STATE_LABELS[st]
                return (
                  <tr key={i.id} style={{ opacity: i.status === 'cancelled' ? 0.55 : 1 }}>
                    <td style={{ ...td, fontWeight: 600 }}>{i.invoice_number || '—'}</td>
                    <td style={td}>{INVOICE_KINDS[i.kind] || i.kind}</td>
                    <td style={td}>{fmtDate(i.issue_date)}</td>
                    <td style={td}>{fmtDate(i.due_date)}</td>
                    <td style={{ ...td, fontWeight: 600 }}>{formatMoney(i.amount, i.currency)}</td>
                    <td style={td}>{formatMoney(paidOn(i, payments), i.currency)}</td>
                    <td style={td}><span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600, background: bg, color: fg }}>{lbl}</span></td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      {i.status !== 'cancelled' && <>
                        {st !== 'paid' && i.status === 'issued' && (
                          <button style={{ ...small, marginRight: '4px' }}
                            onClick={() => setEditPayment({ invoice_id: i.id, currency: i.currency, amount: Math.max(0, Number(i.amount) - paidOn(i, payments)) })}>
                            Record payment
                          </button>
                        )}
                        <button style={{ ...small, marginRight: '4px' }} onClick={() => setEditInvoice(i)}>Edit</button>
                        <button style={{ ...small, color: '#A32D2D' }} onClick={() => cancelInvoice(i)}>Cancel</button>
                      </>}
                    </td>
                  </tr>
                )
              })}
              {invoices.length === 0 && <tr><td colSpan={8} style={{ ...td, textAlign: 'center', color: '#B4B4B5', padding: '24px' }}>No invoices yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ ...card, padding: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
          <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700 }}>Payments received</h3>
          <button style={btn} onClick={() => setEditPayment({ currency: cc })}>+ Payment</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '600px' }}>
            <thead><tr>{['RECEIVED', 'AMOUNT', 'AGAINST INVOICE', 'METHOD', 'REFERENCE', ''].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {payments.map(p => (
                <tr key={p.id}>
                  <td style={td}>{fmtDate(p.received_date)}</td>
                  <td style={{ ...td, fontWeight: 600, color: '#0F6E56' }}>{formatMoney(p.amount, p.currency)}</td>
                  <td style={td}>{invoices.find(i => i.id === p.invoice_id)?.invoice_number || (p.invoice_id ? 'Invoice' : '—')}</td>
                  <td style={td}>{PAYMENT_METHODS[p.method] || p.method}</td>
                  <td style={td}>{p.reference || '—'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <button style={{ ...small, marginRight: '4px' }} onClick={() => setEditPayment(p)}>Edit</button>
                    <button style={{ ...small, color: '#A32D2D' }} onClick={() => removePayment(p)}>Delete</button>
                  </td>
                </tr>
              ))}
              {payments.length === 0 && <tr><td colSpan={6} style={{ ...td, textAlign: 'center', color: '#B4B4B5', padding: '24px' }}>No payments recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {editInvoice && <InvoiceModal projectId={projectId} invoice={editInvoice} onClose={() => setEditInvoice(null)} onSaved={() => { setEditInvoice(null); load() }} />}
      {editPayment && <PaymentModal projectId={projectId} payment={editPayment} invoices={invoices.filter(i => i.status === 'issued')} onClose={() => setEditPayment(null)} onSaved={() => { setEditPayment(null); load() }} />}
    </div>
  )
}

const input = { width: '100%', padding: '9px 12px', border: '0.5px solid #E8E6E3', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' as const, fontFamily: 'inherit', background: '#fff' }
const lbl = { display: 'block' as const, fontSize: '12px', fontWeight: 500 as const, color: '#505151', marginBottom: '6px' }

function Shell({ title, onClose, onSubmit, saving, children }: { title: string; onClose: () => void; onSubmit: (e: React.FormEvent) => void; saving: boolean; children: React.ReactNode }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <form onSubmit={onSubmit} style={{ background: '#fff', borderRadius: '16px', width: '100%', maxWidth: '520px', maxHeight: '92vh', overflow: 'auto' }}>
        <div style={{ padding: '20px 24px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>{title}</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#888' }}>×</button>
        </div>
        <div style={{ padding: '16px 24px', display: 'grid', gap: '14px' }}>{children}</div>
        <div style={{ padding: '14px 24px', borderTop: '0.5px solid #E8E6E3', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="button" onClick={onClose} style={{ padding: '9px 18px', border: '0.5px solid #E8E6E3', borderRadius: '8px', background: '#fff', fontSize: '14px', cursor: 'pointer' }}>Cancel</button>
          <button type="submit" disabled={saving} style={{ padding: '9px 24px', background: '#FFCB1A', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 700, cursor: 'pointer', color: '#000' }}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </form>
    </div>
  )
}

function parseAmount(v: string) {
  const n = Number(String(v).replace(/,/g, '').trim())
  return Number.isFinite(n) ? n : NaN
}

function InvoiceModal({ projectId, invoice, onClose, onSaved }: { projectId: string; invoice: Partial<Invoice>; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient()
  const [saving, setSaving] = useState(false)
  const [f, setF] = useState({
    invoice_number: invoice.invoice_number || '',
    kind: invoice.kind || 'progress',
    issue_date: invoice.issue_date || today(),
    due_date: invoice.due_date || '',
    amount: invoice.amount != null ? String(invoice.amount) : '',
    currency: invoice.currency || 'EGP',
    status: (invoice.status || 'issued') as Invoice['status'],
    notes: invoice.notes || '',
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => setF(p => ({ ...p, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseAmount(f.amount)
    if (!(amount >= 0)) { alert('Amount must be a number.'); return }
    setSaving(true)
    const row = {
      invoice_number: f.invoice_number.trim() || null, kind: f.kind, issue_date: f.issue_date,
      due_date: f.due_date || null, amount, currency: f.currency, status: f.status, notes: f.notes.trim() || null,
    }
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = invoice.id
      ? await supabase.from('project_invoices').update(row).eq('id', invoice.id)
      : await supabase.from('project_invoices').insert({ ...row, project_id: projectId, created_by: user?.id })
    if (error) { alert('Could not save the invoice: ' + error.message); setSaving(false); return }
    onSaved()
  }

  return (
    <Shell title={invoice.id ? 'Edit invoice' : 'New invoice'} onClose={onClose} onSubmit={submit} saving={saving}>
      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        <div><label style={lbl}>Invoice number</label><input value={f.invoice_number} onChange={set('invoice_number')} style={input} /></div>
        <div><label style={lbl}>Type</label>
          <select value={f.kind} onChange={set('kind')} style={input}>{Object.entries(INVOICE_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label style={lbl}>Issue date *</label><input required type="date" value={f.issue_date} onChange={set('issue_date')} style={input} /></div>
        <div><label style={lbl}>Due date</label><input type="date" value={f.due_date} onChange={set('due_date')} style={input} /></div>
        <div><label style={lbl}>Amount *</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <select value={f.currency} onChange={set('currency')} style={{ ...input, width: '84px', flex: 'none' }}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
            <input required inputMode="decimal" value={f.amount} onChange={set('amount')} style={input} />
          </div></div>
        <div><label style={lbl}>Status</label>
          <select value={f.status} onChange={set('status')} style={input}>
            <option value="issued">Issued</option><option value="draft">Draft</option><option value="cancelled">Cancelled</option>
          </select></div>
      </div>
      <div><label style={lbl}>Notes</label><textarea rows={2} value={f.notes} onChange={set('notes')} style={{ ...input, resize: 'vertical' }} /></div>
    </Shell>
  )
}

function PaymentModal({ projectId, payment, invoices, onClose, onSaved }: { projectId: string; payment: Partial<Payment>; invoices: Invoice[]; onClose: () => void; onSaved: () => void }) {
  const supabase = createClient()
  const [saving, setSaving] = useState(false)
  const [f, setF] = useState({
    invoice_id: payment.invoice_id || '',
    received_date: payment.received_date || today(),
    amount: payment.amount != null ? String(payment.amount) : '',
    currency: payment.currency || 'EGP',
    method: payment.method || 'bank_transfer',
    reference: payment.reference || '',
    notes: payment.notes || '',
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => setF(p => ({ ...p, [k]: e.target.value }))

  function pickInvoice(id: string) {
    const inv = invoices.find(i => i.id === id)
    setF(p => ({ ...p, invoice_id: id, currency: inv?.currency || p.currency }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseAmount(f.amount)
    if (!(amount > 0)) { alert('Amount must be more than zero.'); return }
    const inv = invoices.find(i => i.id === f.invoice_id)
    if (inv && inv.currency !== f.currency) { alert(`That invoice is in ${inv.currency}. Record the payment in ${inv.currency}, or leave the invoice blank.`); return }
    setSaving(true)
    const row = {
      invoice_id: f.invoice_id || null, received_date: f.received_date, amount, currency: f.currency,
      method: f.method, reference: f.reference.trim() || null, notes: f.notes.trim() || null,
    }
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = payment.id
      ? await supabase.from('project_payments').update(row).eq('id', payment.id)
      : await supabase.from('project_payments').insert({ ...row, project_id: projectId, created_by: user?.id })
    if (error) { alert('Could not save the payment: ' + error.message); setSaving(false); return }
    onSaved()
  }

  return (
    <Shell title={payment.id ? 'Edit payment' : 'Record payment'} onClose={onClose} onSubmit={submit} saving={saving}>
      <div><label style={lbl}>Against invoice</label>
        <select value={f.invoice_id} onChange={e => pickInvoice(e.target.value)} style={input}>
          <option value="">Not linked to an invoice</option>
          {invoices.map(i => <option key={i.id} value={i.id}>{(i.invoice_number || 'No number')} · {formatMoney(i.amount, i.currency)} · {fmtDate(i.issue_date)}</option>)}
        </select></div>
      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
        <div><label style={lbl}>Received on *</label><input required type="date" value={f.received_date} onChange={set('received_date')} style={input} /></div>
        <div><label style={lbl}>Amount *</label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <select value={f.currency} onChange={set('currency')} style={{ ...input, width: '84px', flex: 'none' }}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
            <input required inputMode="decimal" value={f.amount} onChange={set('amount')} style={input} />
          </div></div>
        <div><label style={lbl}>Method</label>
          <select value={f.method} onChange={set('method')} style={input}>{Object.entries(PAYMENT_METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label style={lbl}>Reference</label><input value={f.reference} onChange={set('reference')} placeholder="Transfer or cheque number" style={input} /></div>
      </div>
      <div><label style={lbl}>Notes</label><textarea rows={2} value={f.notes} onChange={set('notes')} style={{ ...input, resize: 'vertical' }} /></div>
    </Shell>
  )
}
