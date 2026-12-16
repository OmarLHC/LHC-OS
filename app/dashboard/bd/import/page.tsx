'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { formatMoney } from '../../projects/ProjectFormModal'
import {
  FIELDS, CURRENCY_CODES, parseCsv, guessMapping, buildRows,
  type ImportKind, type DateOrder, type ProjectRef, type InvoiceRef,
} from '@/lib/billingImport'

const TABLE: Record<ImportKind, string> = { invoices: 'project_invoices', payments: 'project_payments' }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'csv'

/** Bring invoices or payments in from a CSV export (invoicing tool, accounting tool or bank statement). */
export default function BillingImportPage() {
  const supabase = createClient()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [projects, setProjects] = useState<ProjectRef[]>([])
  const [invoices, setInvoices] = useState<InvoiceRef[]>([])

  const [kind, setKind] = useState<ImportKind>('payments')
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Record<string, number | null>>({})
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy')
  const [currency, setCurrency] = useState('EGP')
  const [projectForAll, setProjectForAll] = useState('')
  const [overrides, setOverrides] = useState<Record<number, string>>({})
  const [sourceLabel, setSourceLabel] = useState('')
  const [existing, setExisting] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => { load() }, [])

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    const ok = prof?.role === 'admin' || prof?.role === 'manager'
    setAllowed(ok)
    if (!ok) return
    const [{ data: p }, { data: i }] = await Promise.all([
      supabase.from('projects').select('id, name, client').order('name'),
      supabase.from('project_invoices').select('id, project_id, invoice_number, currency').neq('status', 'cancelled'),
    ])
    setProjects((p || []) as ProjectRef[])
    setInvoices((i || []) as InvoiceRef[])
  }

  function readFile(f: File | undefined) {
    if (!f) return
    setDone(null)
    setOverrides({})
    setFileName(f.name)
    if (!sourceLabel) setSourceLabel(f.name.replace(/\.[^.]+$/, '').replace(/[-_ ]*\d{4}.*$/, '') || 'csv')
    const reader = new FileReader()
    reader.onload = () => {
      const rows = parseCsv(String(reader.result || ''))
      setTable(rows)
      if (rows.length) setMapping(guessMapping(rows[0], kind))
    }
    reader.readAsText(f)
  }

  function switchKind(k: ImportKind) {
    setKind(k)
    setOverrides({})
    setDone(null)
    if (table.length) setMapping(guessMapping(table[0], k))
  }

  const source = slug(sourceLabel)
  const headers = table[0] || []
  const preview = useMemo(() => {
    if (table.length < 2) return []
    return buildRows(table.slice(1), {
      kind, mapping, dateOrder, defaultCurrency: currency, projects, invoices,
      projectOverride: overrides, projectForAll: projectForAll || null,
    })
  }, [table, kind, mapping, dateOrder, currency, projects, invoices, overrides, projectForAll])

  const readyIds = useMemo(() => preview.filter(r => r.state === 'ok').map(r => r.external_id), [preview])

  useEffect(() => {
    let stop = false
    async function check() {
      const found = new Set<string>()
      for (let i = 0; i < readyIds.length; i += 200) {
        const { data } = await supabase.from(TABLE[kind]).select('external_id')
          .eq('source', source).in('external_id', readyIds.slice(i, i + 200))
        ;(data || []).forEach((d: any) => found.add(d.external_id))
      }
      if (!stop) setExisting(found)
    }
    if (readyIds.length) check(); else setExisting(new Set())
    return () => { stop = true }
  }, [readyIds.join('\n'), kind, source])

  const toImport = preview.filter(r => r.state === 'ok' && !existing.has(r.external_id))
  const needFix = preview.filter(r => r.state === 'error')
  const skipped = preview.filter(r => r.state === 'skip')
  const totals: Record<string, number> = {}
  toImport.forEach(r => { totals[r.record.currency] = (totals[r.record.currency] || 0) + r.record.amount })
  const missingRequired = FIELDS[kind].filter(f => f.required && mapping[f.key] == null)

  async function runImport() {
    if (!toImport.length) return
    const what = kind === 'invoices' ? 'invoices' : 'payments'
    if (!confirm(`Import ${toImport.length} ${what}? Rows that need fixing or were already imported are left out.`)) return
    setBusy(true)
    const rows = toImport.map(r => ({ ...r.record, source, external_id: r.external_id, created_by: userId }))
    let added = 0
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200)
      const { error } = await supabase.from(TABLE[kind]).upsert(chunk, { onConflict: 'source,external_id', ignoreDuplicates: true })
      if (error) {
        setBusy(false)
        alert(`Stopped after ${added} rows: ${error.message}`)
        setDone(`${added} ${what} imported before an error. Fix the file and import again; rows already in are skipped.`)
        return
      }
      added += chunk.length
    }
    setBusy(false)
    setDone(`${added} ${what} imported.`)
    setExisting(new Set([...existing, ...rows.map(r => r.external_id)]))
    if (kind === 'invoices') load()
  }

  if (allowed === null) return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Loading...</div>
  if (!allowed) return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Importing billing is for admins and managers.</div>

  const card = { background: '#fff', borderRadius: '12px', border: '0.5px solid #E8E6E3', padding: '18px 20px', marginBottom: '16px' }
  const h2 = { fontSize: '14px', fontWeight: 700, margin: '0 0 12px' }
  const lbl = { fontSize: '11px', color: '#888', fontWeight: 600, letterSpacing: '0.05em', marginBottom: '5px', display: 'block' }
  const input = { width: '100%', padding: '8px 10px', border: '0.5px solid #E8E6E3', borderRadius: '8px', fontSize: '13px', background: '#fff', boxSizing: 'border-box' as const }
  const th = { padding: '8px 10px', borderBottom: '0.5px solid #E8E6E3', fontWeight: 600, fontSize: '11px', color: '#888', textAlign: 'left' as const }
  const td = { padding: '8px 10px', borderBottom: '0.5px solid #F0EEEB', fontSize: '12px', verticalAlign: 'top' as const }
  const tab = (on: boolean) => ({
    padding: '7px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer',
    border: '0.5px solid ' + (on ? '#000' : '#E8E6E3'), background: on ? '#000' : '#fff', color: on ? '#fff' : '#505151',
  })

  return (
    <div>
      <Link href="/dashboard/bd" style={{ fontSize: '13px', color: '#888', textDecoration: 'none' }}>← Business development</Link>
      <h1 style={{ fontSize: '22px', fontWeight: 700, margin: '8px 0 4px' }}>Import invoices and payments</h1>
      <p style={{ color: '#888', fontSize: '13px', margin: '0 0 20px' }}>
        From an invoicing tool, accounting system or bank statement. Save it as CSV first (in Excel: File, Save As, CSV).
      </p>

      <div style={card}>
        <h2 style={h2}>1. What's in the file</h2>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
          <button style={tab(kind === 'payments')} onClick={() => switchKind('payments')}>Money received</button>
          <button style={tab(kind === 'invoices')} onClick={() => switchKind('invoices')}>Invoices</button>
        </div>
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <span style={lbl}>CSV FILE</span>
            <input type="file" accept=".csv,.txt,text/csv" onChange={e => readFile(e.target.files?.[0])} style={{ fontSize: '13px' }} />
            {fileName && <div style={{ fontSize: '12px', color: '#888', marginTop: '4px' }}>{fileName} · {Math.max(table.length - 1, 0)} rows</div>}
          </div>
          <div>
            <span style={lbl}>WHERE IT'S FROM</span>
            <input style={input} value={sourceLabel} onChange={e => setSourceLabel(e.target.value)} placeholder="Bank or invoicing tool name" />
            <div style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>Keep the same name each time, so rows already imported are skipped.</div>
          </div>
        </div>
      </div>

      {headers.length > 0 && (
        <div style={card}>
          <h2 style={h2}>2. Match the columns</h2>
          <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            {FIELDS[kind].map(f => (
              <div key={f.key}>
                <span style={lbl}>{f.label.toUpperCase()}{f.required ? ' *' : ''}</span>
                <select style={input} value={mapping[f.key] ?? ''}
                  onChange={e => setMapping({ ...mapping, [f.key]: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">Not in file</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
            <div>
              <span style={lbl}>DATES ARE WRITTEN</span>
              <select style={input} value={dateOrder} onChange={e => setDateOrder(e.target.value as DateOrder)}>
                <option value="dmy">Day first (16/12/2026)</option>
                <option value="mdy">Month first (12/16/2026)</option>
              </select>
            </div>
            <div>
              <span style={lbl}>CURRENCY IF NOT SHOWN</span>
              <select style={input} value={currency} onChange={e => setCurrency(e.target.value)}>
                {CURRENCY_CODES.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <span style={lbl}>PROJECT FOR UNMATCHED ROWS</span>
              <select style={input} value={projectForAll} onChange={e => setProjectForAll(e.target.value)}>
                <option value="">Pick per row</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          {kind === 'payments' && (
            <p style={{ fontSize: '12px', color: '#888', margin: '12px 0 0' }}>
              For a bank statement, match the amount to the credit (money in) column. Money going out is left out.
              Projects and invoice numbers are picked up from the description when they appear there.
            </p>
          )}
        </div>
      )}

      {preview.length > 0 && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' }}>
            <h2 style={{ ...h2, margin: 0 }}>3. Check and import</h2>
            <button onClick={runImport} disabled={busy || !toImport.length || missingRequired.length > 0}
              style={{ padding: '8px 16px', background: toImport.length && !missingRequired.length ? '#FFCB1A' : '#F0EEEB', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 700, cursor: toImport.length ? 'pointer' : 'default', color: '#000' }}>
              {busy ? 'Importing...' : `Import ${toImport.length} rows`}
            </button>
          </div>
          {missingRequired.length > 0 && (
            <div style={{ fontSize: '13px', color: '#A32D2D', marginBottom: '10px' }}>
              Match a column for {missingRequired.map(f => f.label.toLowerCase()).join(' and ')} first.
            </div>
          )}
          <div style={{ fontSize: '13px', color: '#505151', marginBottom: '12px', lineHeight: 1.6 }}>
            <b>{toImport.length}</b> ready{Object.keys(totals).length > 0 && <> ({Object.entries(totals).map(([c, v]) => formatMoney(v, c)).join(', ')})</>}
            {' · '}<b>{needFix.length}</b> need a fix · <b>{existing.size}</b> already imported · <b>{skipped.length}</b> left out
          </div>
          {done && <div style={{ background: '#E1F5EE', color: '#0F6E56', borderRadius: '8px', padding: '10px 12px', fontSize: '13px', marginBottom: '12px' }}>{done} <Link href="/dashboard/bd" style={{ color: '#0F6E56', fontWeight: 600 }}>See the BD dashboard</Link></div>}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
              <thead><tr>
                <th style={th}>LINE</th><th style={th}>DATE</th><th style={th}>AMOUNT</th>
                <th style={th}>PROJECT</th><th style={th}>DETAILS</th><th style={th}>STATUS</th>
              </tr></thead>
              <tbody>
                {preview.slice(0, 300).map(r => {
                  const already = r.state === 'ok' && existing.has(r.external_id)
                  const status = already ? 'Already imported' : r.state === 'ok' ? (r.message || 'Ready') : r.message
                  const color = already || r.state === 'skip' ? '#888' : r.state === 'error' ? '#A32D2D' : '#0F6E56'
                  const rec = r.record
                  return (
                    <tr key={r.line} style={{ opacity: r.state === 'skip' || already ? 0.55 : 1 }}>
                      <td style={td}>{r.line}</td>
                      <td style={td}>{rec.issue_date || rec.received_date || '—'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{rec.amount != null ? formatMoney(rec.amount, rec.currency) : '—'}</td>
                      <td style={td}>
                        {r.state === 'skip' ? '—' : (
                          <select value={overrides[r.line] || r.project_id || ''} onChange={e => setOverrides({ ...overrides, [r.line]: e.target.value })}
                            style={{ ...input, padding: '4px 6px', fontSize: '12px', minWidth: '150px', borderColor: r.project_id ? '#E8E6E3' : '#A32D2D' }}>
                            <option value="">Pick a project</option>
                            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        )}
                        {r.projectText && <div style={{ fontSize: '11px', color: '#888', marginTop: '2px' }}>File: {r.projectText}</div>}
                      </td>
                      <td style={{ ...td, maxWidth: '260px' }}>
                        {rec.invoice_number && <div style={{ fontWeight: 600 }}>{rec.invoice_number}</div>}
                        {rec.reference && <div>{rec.reference}</div>}
                        {rec.notes && <div style={{ color: '#888' }}>{rec.notes}</div>}
                      </td>
                      <td style={{ ...td, color, fontWeight: 600 }}>{status}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {preview.length > 300 && <div style={{ fontSize: '12px', color: '#888', marginTop: '8px' }}>Showing the first 300 of {preview.length} rows. All ready rows are imported.</div>}
        </div>
      )}
    </div>
  )
}
