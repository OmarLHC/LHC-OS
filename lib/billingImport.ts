// Turning a spreadsheet export (an invoicing tool, an accounting tool or a bank statement)
// into invoice and payment rows. No React and no database here, so it can be checked alone.

export type ImportKind = 'invoices' | 'payments'
export type DateOrder = 'dmy' | 'mdy'

export const CURRENCY_CODES = ['EGP', 'USD', 'EUR', 'AED', 'SAR'] as const

/** Fields the user can map a column to, per kind. Order is the order shown on screen. */
export const FIELDS: Record<ImportKind, { key: string; label: string; required?: boolean; hints: string[] }[]> = {
  invoices: [
    { key: 'project', label: 'Project or client', hints: ['project', 'client', 'customer', 'job', 'site'] },
    { key: 'invoice_number', label: 'Invoice number', hints: ['invoice no', 'invoice number', 'invoice #', 'inv no', 'invoice', 'number', 'no.'] },
    { key: 'date', label: 'Issue date', required: true, hints: ['issue date', 'invoice date', 'date'] },
    { key: 'due_date', label: 'Due date', hints: ['due date', 'due'] },
    { key: 'amount', label: 'Amount', required: true, hints: ['total', 'amount', 'value', 'gross', 'net'] },
    { key: 'currency', label: 'Currency', hints: ['currency', 'ccy', 'cur'] },
    { key: 'kind', label: 'Type', hints: ['type', 'kind', 'category'] },
    { key: 'status', label: 'Status', hints: ['status', 'state'] },
    { key: 'notes', label: 'Description', hints: ['description', 'notes', 'memo', 'details'] },
  ],
  payments: [
    { key: 'project', label: 'Project or client', hints: ['project', 'client', 'customer', 'payer', 'job'] },
    { key: 'invoice_number', label: 'Invoice number', hints: ['invoice no', 'invoice number', 'invoice #', 'inv no', 'invoice'] },
    { key: 'date', label: 'Date received', required: true, hints: ['value date', 'received', 'payment date', 'transaction date', 'date'] },
    { key: 'amount', label: 'Amount received', required: true, hints: ['credit', 'deposit', 'amount', 'received', 'paid in', 'value'] },
    { key: 'currency', label: 'Currency', hints: ['currency', 'ccy', 'cur'] },
    { key: 'method', label: 'Method', hints: ['method', 'channel', 'mode', 'type'] },
    { key: 'reference', label: 'Reference', hints: ['reference', 'ref', 'transaction id', 'cheque no'] },
    { key: 'notes', label: 'Description', hints: ['description', 'narrative', 'details', 'memo', 'notes', 'particulars'] },
  ],
}

/** Reads CSV text exported by Excel, Google Sheets, a bank or an invoicing tool. Comma, semicolon or tab. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/, 1)[0] || ''
  const count = (ch: string) => first.split(ch).length - 1
  const delim = [',', ';', '\t'].reduce((best, d) => (count(d) > count(best) ? d : best), ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === delim) { row.push(cell.trim()); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell.trim()); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows.filter(r => r.some(c => c !== ''))
}

/** Picks the most likely column for each field from the header names. */
export function guessMapping(headers: string[], kind: ImportKind): Record<string, number | null> {
  const norm = headers.map(h => h.toLowerCase().replace(/[_\s]+/g, ' ').trim())
  const used = new Set<number>()
  const map: Record<string, number | null> = {}
  for (const f of FIELDS[kind]) {
    let hit: number | null = null
    for (const hint of f.hints) {
      const exact = norm.findIndex((h, i) => !used.has(i) && h === hint)
      if (exact >= 0) { hit = exact; break }
    }
    if (hit == null) {
      for (const hint of f.hints) {
        const part = norm.findIndex((h, i) => !used.has(i) && h.includes(hint))
        if (part >= 0) { hit = part; break }
      }
    }
    if (hit != null) used.add(hit)
    map[f.key] = hit
  }
  return map
}

/** "1,234.50", "EGP 1,234", "(500)", "500-" → numbers. Blank or unreadable → null. */
export function parseAmount(raw: string | undefined): number | null {
  if (raw == null) return null
  let s = raw.trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, '') }
  if (/^\s*-/.test(s.replace(/^[^\d-]+/, ''))) neg = true
  s = s.replace(/[^\d.,]/g, '')
  if (!s) return null
  // 1.234,56 (European) vs 1,234.56: the last separator is the decimal one when followed by 1–2 digits.
  if (/,\d{1,2}$/.test(s) && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.')
  else s = s.replace(/,/g, '')
  const v = Number(s)
  if (!isFinite(v)) return null
  return Math.round((neg ? -v : v) * 100) / 100
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}
const monthOf = (w: string): number | undefined => MONTHS[w.slice(0, 4).toLowerCase()] ?? MONTHS[w.slice(0, 3).toLowerCase()]
const pad = (n: number) => String(n).padStart(2, '0')
function valid(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Dates as banks and Excel write them → YYYY-MM-DD. Day/month order is the user's choice (Egypt: day first). */
export function parseDate(raw: string | undefined, order: DateOrder = 'dmy'): string | null {
  if (raw == null) return null
  const s = raw.trim()
  if (!s) return null
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/)
  if (m) return order === 'dmy' ? valid(+m[3], +m[2], +m[1]) : valid(+m[3], +m[1], +m[2])
  m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,})[\s,-]+(\d{2,4})/)
  if (m && monthOf(m[2])) return valid(+m[3], monthOf(m[2])!, +m[1])
  m = s.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{2,4})/)
  if (m && monthOf(m[1])) return valid(+m[3], monthOf(m[1])!, +m[2])
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel serial date (days since 1899-12-30)
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000)
    return valid(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
  }
  return null
}

export function normCurrency(raw: string | undefined, fallback: string): string | null {
  const s = (raw || '').trim().toUpperCase()
  if (!s) return fallback
  if (s === 'LE' || s === 'L.E' || s === 'L.E.' || s.includes('EGYPT') || s === 'جنيه' || s === 'ج.م') return 'EGP'
  if (s === '$' || s === 'US$') return 'USD'
  if (s === '€') return 'EUR'
  const code = CURRENCY_CODES.find(c => s.includes(c))
  return code || null
}

export function normKind(raw: string | undefined): string {
  const s = (raw || '').toLowerCase()
  if (s.includes('advance') || s.includes('down')) return 'advance'
  if (s.includes('final')) return 'final'
  if (s.includes('variation') || s.includes('change order') || s.includes('extra')) return 'variation'
  if (s.includes('retention')) return 'retention'
  if (s.includes('progress') || s.includes('interim') || s.includes('ipc')) return 'progress'
  return s ? 'other' : 'progress'
}

export function normStatus(raw: string | undefined): 'draft' | 'issued' | 'cancelled' {
  const s = (raw || '').toLowerCase()
  if (s.includes('draft')) return 'draft'
  if (s.includes('void') || s.includes('cancel') || s.includes('delet')) return 'cancelled'
  return 'issued'
}

export function normMethod(raw: string | undefined): string {
  const s = (raw || '').toLowerCase()
  if (s.includes('cheque') || s.includes('check') || s.includes('chq')) return 'cheque'
  if (s.includes('cash')) return 'cash'
  if (!s || s.includes('transfer') || s.includes('bank') || s.includes('wire') || s.includes('trf') || s.includes('swift') || s.includes('instapay') || s.includes('ach')) return 'bank_transfer'
  return 'other'
}

/** No method column (bank statements): read it from the description, else assume a transfer. */
export function guessMethod(notes: string | null): string {
  const m = normMethod(notes || '')
  return m === 'cheque' || m === 'cash' ? m : 'bank_transfer'
}

export type ProjectRef = { id: string; name: string; client: string | null }
export type InvoiceRef = { id: string; project_id: string; invoice_number: string | null; currency: string }

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim()

/** Finds the project a row belongs to by project name, then client name. Only a single clear match counts. */
export function matchProject(raw: string | undefined, projects: ProjectRef[]): string | null {
  const s = clean(raw || '')
  if (!s) return null
  const exact = projects.filter(p => clean(p.name) === s || (p.client && clean(p.client) === s))
  if (exact.length === 1) return exact[0].id
  if (exact.length > 1) return null
  const part = projects.filter(p => {
    const n = clean(p.name)
    const c = p.client ? clean(p.client) : ''
    return (n.length > 2 && (s.includes(n) || n.includes(s))) || (c.length > 2 && (s.includes(c) || c.includes(s)))
  })
  return part.length === 1 ? part[0].id : null
}

export type PreviewRow = {
  line: number
  /** 'ok' rows import; 'skip' rows are left out on purpose (money out, blank); 'error' rows need a fix. */
  state: 'ok' | 'skip' | 'error'
  message: string | null
  project_id: string | null
  projectText: string
  external_id: string
  record: Record<string, any>
}

export type BuildOptions = {
  kind: ImportKind
  mapping: Record<string, number | null>
  dateOrder: DateOrder
  defaultCurrency: string
  projects: ProjectRef[]
  invoices: InvoiceRef[]
  /** Project chosen by hand, per line (overrides matching), or for every row. */
  projectOverride?: Record<number, string>
  projectForAll?: string | null
}

/** Turns data rows (header row removed) into preview rows. Line numbers count the header as line 1. */
export function buildRows(data: string[][], o: BuildOptions): PreviewRow[] {
  const get = (r: string[], key: string) => {
    const i = o.mapping[key]
    return i == null ? undefined : r[i]
  }
  const invByNo = new Map<string, InvoiceRef[]>()
  for (const i of o.invoices) {
    if (!i.invoice_number) continue
    const k = clean(i.invoice_number)
    invByNo.set(k, [...(invByNo.get(k) || []), i])
  }
  const seen = new Map<string, number>()
  return data.map((r, idx) => {
    const line = idx + 2
    const projectText = get(r, 'project') || ''
    const amount = parseAmount(get(r, 'amount'))
    const date = parseDate(get(r, 'date'), o.dateOrder)
    const currency = normCurrency(get(r, 'currency'), o.defaultCurrency)
    const invNo = (get(r, 'invoice_number') || '').trim()
    const notes = (get(r, 'notes') || '').trim() || null
    // Bank statements rarely have a project column: fall back to names and invoice numbers in the description.
    let project_id = o.projectOverride?.[line] || matchProject(projectText, o.projects)
      || (!projectText && notes ? matchProject(notes, o.projects) : null) || null
    let invoice: InvoiceRef | null = null
    if (o.kind === 'payments') {
      let hits: InvoiceRef[] = invNo ? invByNo.get(clean(invNo)) || [] : []
      if (!invNo && notes) {
        const text = ' ' + clean(notes) + ' '
        hits = [...invByNo.entries()].filter(([k]) => k.length >= 4 && text.includes(' ' + k + ' ')).flatMap(([, v]) => v)
      }
      const inProject = project_id ? hits.filter(h => h.project_id === project_id) : hits
      if (inProject.length === 1) invoice = inProject[0]
      if (!project_id && invoice) project_id = invoice.project_id
    }
    if (!project_id && o.projectForAll) project_id = o.projectForAll

    const ref = (get(r, 'reference') || '').trim()
    let base = o.kind === 'invoices'
      ? (invNo ? `inv:${clean(invNo)}` : `inv:${date}|${amount}|${currency}|${clean(projectText)}`)
      : `pay:${date}|${amount}|${currency}|${clean(ref || notes || '')}`
    const n = (seen.get(base) || 0) + 1
    seen.set(base, n)
    const external_id = n > 1 ? `${base}#${n}` : base

    const out = (state: PreviewRow['state'], message: string | null, record: Record<string, any> = {}): PreviewRow =>
      ({ line, state, message, project_id, projectText, external_id, record })

    if (amount == null && !date) return out('skip', 'Blank row')
    if (o.kind === 'payments' && (amount == null || amount <= 0)) return out('skip', 'Money out or no amount')
    if (amount == null) return out('error', 'No amount')
    if (amount < 0) return out('error', 'Negative amount')
    if (!date) return out('error', `Can't read the date "${get(r, 'date') || ''}"`)
    if (!currency) return out('error', `Unknown currency "${get(r, 'currency') || ''}"`)
    if (invoice && invoice.currency !== currency) invoice = null

    const record = o.kind === 'invoices'
      ? {
          project_id, invoice_number: invNo || null, kind: normKind(get(r, 'kind')),
          issue_date: date, due_date: parseDate(get(r, 'due_date'), o.dateOrder), amount, currency,
          status: normStatus(get(r, 'status')), notes,
        }
      : {
          project_id, invoice_id: invoice?.id || null, received_date: date, amount, currency,
          method: o.mapping.method != null ? normMethod(get(r, 'method')) : guessMethod(notes), reference: ref || null, notes,
        }
    if (!project_id) return out('error', 'Pick a project', record)
    return out('ok', invoice ? 'Linked to invoice ' + (invoice.invoice_number || '') : null, record)
  })
}
