// Billing numbers: what was invoiced and what came in. No React here, so it can be checked alone.

export type Invoice = {
  id: string
  project_id: string
  invoice_number: string | null
  kind: string
  issue_date: string
  due_date: string | null
  amount: number
  currency: string
  status: 'draft' | 'issued' | 'cancelled'
  notes: string | null
}

export type Payment = {
  id: string
  project_id: string
  invoice_id: string | null
  received_date: string
  amount: number
  currency: string
  method: string
  reference: string | null
  notes: string | null
}

export type Totals = Record<string, number>

export const INVOICE_KINDS: Record<string, string> = {
  advance: 'Advance', progress: 'Progress', final: 'Final', variation: 'Variation', retention: 'Retention', other: 'Other',
}
export const PAYMENT_METHODS: Record<string, string> = {
  bank_transfer: 'Bank transfer', cheque: 'Cheque', cash: 'Cash', other: 'Other',
}

const add = (t: Totals, c: string, v: number) => { t[c] = (t[c] || 0) + v }
const round = (v: number) => Math.round(v * 100) / 100

/** Only issued invoices count as billed. Drafts and cancelled ones don't. */
export const counts = (i: Invoice) => i.status === 'issued'

export function paidOn(invoice: Invoice, payments: Payment[]) {
  return round(payments
    .filter(p => p.invoice_id === invoice.id && p.currency === invoice.currency)
    .reduce((s, p) => s + Number(p.amount), 0))
}

export type InvoiceState = 'draft' | 'cancelled' | 'paid' | 'part_paid' | 'overdue' | 'open'

export function invoiceState(invoice: Invoice, payments: Payment[], today = new Date().toISOString().slice(0, 10)): InvoiceState {
  if (invoice.status !== 'issued') return invoice.status
  const paid = paidOn(invoice, payments)
  if (paid >= Number(invoice.amount) && Number(invoice.amount) > 0) return 'paid'
  if (invoice.due_date && invoice.due_date < today) return 'overdue'
  if (paid > 0) return 'part_paid'
  return 'open'
}

export const STATE_LABELS: Record<InvoiceState, [string, string, string]> = {
  draft:     ['Draft',     '#F5F4F1', '#505151'],
  cancelled: ['Cancelled', '#F5F4F1', '#888'],
  paid:      ['Paid',      '#E1F5EE', '#0F6E56'],
  part_paid: ['Part paid', '#E6F1FB', '#185FA5'],
  overdue:   ['Overdue',   '#FCEBEB', '#A32D2D'],
  open:      ['Unpaid',    '#FAEEDA', '#854F0B'],
}

/** Billed, received and outstanding per currency. Outstanding never goes below zero. */
export function billingTotals(invoices: Invoice[], payments: Payment[]) {
  const billed: Totals = {}
  const received: Totals = {}
  const overdue: Totals = {}
  for (const i of invoices) {
    if (!counts(i)) continue
    add(billed, i.currency, Number(i.amount))
    if (invoiceState(i, payments) === 'overdue') add(overdue, i.currency, round(Number(i.amount) - paidOn(i, payments)))
  }
  for (const p of payments) add(received, p.currency, Number(p.amount))
  const outstanding: Totals = {}
  for (const c of new Set([...Object.keys(billed), ...Object.keys(received)])) {
    outstanding[c] = Math.max(0, round((billed[c] || 0) - (received[c] || 0)))
  }
  return { billed, received, outstanding, overdue }
}

/** Payments received per quarter, oldest first. */
export function receivedByQuarter(payments: Payment[]) {
  const m = new Map<string, Totals>()
  for (const p of payments) {
    const [y, mo] = p.received_date.split('-').map(Number)
    const k = `${y}-Q${Math.floor((mo - 1) / 3) + 1}`
    const t = m.get(k) || {}
    add(t, p.currency, Number(p.amount))
    m.set(k, t)
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, totals]) => ({ key, label: `${key.split('-')[1]} ${key.split('-')[0]}`, totals }))
}
