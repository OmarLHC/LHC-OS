'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { summarize, type BdRow, type Totals } from '@/lib/bd'
import { formatMoney } from '../projects/ProjectFormModal'

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planning', active: 'Active', on_hold: 'On Hold', completed: 'Completed', cancelled: 'Cancelled'
}

function Money({ totals, big }: { totals: Totals; big?: boolean }) {
  const entries = Object.entries(totals).filter(([, v]) => v > 0)
  if (entries.length === 0) return <span style={{ color: '#B4B4B5' }}>—</span>
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      {entries.sort(([a], [b]) => (a === 'EGP' ? -1 : b === 'EGP' ? 1 : a.localeCompare(b))).map(([c, v]) => (
        <span key={c} style={{ fontSize: big ? '20px' : '13px', fontWeight: 700 }}>{formatMoney(v, c)}</span>
      ))}
    </span>
  )
}

/** Bars for one currency at a time, so amounts in different currencies are never compared. */
function QuarterBars({ rows, currency }: { rows: { key: string; label: string; totals: Totals }[]; currency: string }) {
  const max = Math.max(1, ...rows.map(r => r.totals[currency] || 0))
  return (
    <div style={{ display: 'grid', gap: '8px' }}>
      {rows.map(r => {
        const v = r.totals[currency] || 0
        return (
          <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', gap: '10px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#505151', fontWeight: 600 }}>{r.label}</span>
            <div style={{ height: '10px', background: '#F0EEEB', borderRadius: '5px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(v / max) * 100}%`, background: '#FFCB1A', borderRadius: '5px' }} />
            </div>
            <span style={{ fontSize: '12px', fontWeight: 600, minWidth: '110px', textAlign: 'right' }}>{v ? formatMoney(v, currency) : '—'}</span>
          </div>
        )
      })}
    </div>
  )
}

export default function BdPage() {
  const supabase = createClient()
  const [rows, setRows] = useState<BdRow[]>([])
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [year, setYear] = useState<string>('all')

  useEffect(() => { load() }, [])

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    const ok = prof?.role === 'admin' || prof?.role === 'manager'
    setAllowed(ok)
    if (!ok) return
    const [{ data: projects }, { data: contracts }] = await Promise.all([
      supabase.from('projects').select('id, name, client, status, deadline').order('name'),
      supabase.from('project_contracts').select('project_id, contract_value, currency, signed_date'),
    ])
    const byId = new Map((contracts || []).map((c: any) => [c.project_id, c]))
    setRows((projects || []).map((p: any) => {
      const c: any = byId.get(p.id)
      return {
        ...p,
        contract_value: c?.contract_value != null ? Number(c.contract_value) : null,
        currency: c?.currency || 'EGP',
        signed_date: c?.signed_date || null,
      }
    }))
  }

  const years = useMemo(() => {
    const ys = new Set(rows.filter(r => r.signed_date).map(r => r.signed_date!.slice(0, 4)))
    return [...ys].sort().reverse()
  }, [rows])
  const scoped = useMemo(
    () => (year === 'all' ? rows : rows.filter(r => r.signed_date?.startsWith(year))),
    [rows, year]
  )
  const s = useMemo(() => summarize(scoped), [scoped])
  const currencies = useMemo(() => {
    const set = new Set<string>()
    s.quarters.forEach(q => Object.keys(q.totals).forEach(c => set.add(c)))
    s.handovers.forEach(q => Object.keys(q.totals).forEach(c => set.add(c)))
    return [...set].sort((a, b) => (a === 'EGP' ? -1 : b === 'EGP' ? 1 : a.localeCompare(b)))
  }, [s])

  if (allowed === null) return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Loading...</div>
  if (!allowed) return <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>The BD dashboard is for admins and managers.</div>

  const card = { background: '#fff', borderRadius: '12px', border: '0.5px solid #E8E6E3', padding: '18px 20px' }
  const kpiLabel = { fontSize: '11px', color: '#888', fontWeight: 600, letterSpacing: '0.05em', marginBottom: '6px' }
  const h2 = { fontSize: '14px', fontWeight: 700, margin: '0 0 14px' }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0 }}>Business development</h1>
          <p style={{ color: '#888', fontSize: '13px', marginTop: '4px' }}>Projects under contract, from the contract details on each project.</p>
        </div>
        <select value={year} onChange={e => setYear(e.target.value)}
          style={{ padding: '7px 12px', border: '0.5px solid #E8E6E3', borderRadius: '8px', fontSize: '13px', background: '#fff' }}>
          <option value="all">All years</option>
          {years.map(y => <option key={y} value={y}>Signed in {y}</option>)}
        </select>
      </div>

      <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}>
        <div style={card}><div style={kpiLabel}>UNDER CONTRACT</div><Money totals={s.underContract} big /></div>
        <div style={card}><div style={kpiLabel}>IN PROGRESS</div><Money totals={s.inProgress} big /></div>
        <div style={card}><div style={kpiLabel}>DELIVERED</div><Money totals={s.delivered} big /></div>
        <div style={card}><div style={kpiLabel}>CONTRACTS</div><span style={{ fontSize: '20px', fontWeight: 700 }}>{s.signedCount}</span></div>
      </div>

      {(s.missingValue.length > 0 || s.missingSignedDate.length > 0) && (
        <div style={{ ...card, background: '#FFF8E1', borderColor: '#F5DE8A', marginBottom: '16px', fontSize: '13px', color: '#5C4A00' }}>
          {s.missingValue.length > 0 && (
            <div>
              {s.missingValue.length} project{s.missingValue.length !== 1 ? 's have' : ' has'} no contract value yet, so {s.missingValue.length !== 1 ? 'they are' : 'it is'} left out of the totals:{' '}
              {s.missingValue.slice(0, 6).map((r, i) => (
                <span key={r.id}>{i > 0 && ', '}<Link href={`/dashboard/projects/${r.id}`} style={{ color: '#185FA5' }}>{r.name}</Link></span>
              ))}
              {s.missingValue.length > 6 && ` and ${s.missingValue.length - 6} more`}.
            </div>
          )}
          {s.missingSignedDate.length > 0 && (
            <div style={{ marginTop: s.missingValue.length ? '6px' : 0 }}>
              {s.missingSignedDate.length} contract{s.missingSignedDate.length !== 1 ? 's have' : ' has'} no signed date, so {s.missingSignedDate.length !== 1 ? 'they are' : 'it is'} missing from the quarters.
            </div>
          )}
        </div>
      )}

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
        <div style={card}>
          <h2 style={h2}>Signed by quarter</h2>
          {s.quarters.length === 0
            ? <div style={{ fontSize: '13px', color: '#B4B4B5' }}>Add a contract value and signed date on a project to see it here.</div>
            : currencies.filter(c => s.quarters.some(q => q.totals[c])).map(c => (
                <div key={c} style={{ marginBottom: '12px' }}>
                  {currencies.length > 1 && <div style={{ fontSize: '11px', color: '#888', marginBottom: '6px' }}>{c}</div>}
                  <QuarterBars rows={s.quarters} currency={c} />
                </div>
              ))}
        </div>
        <div style={card}>
          <h2 style={h2}>Handing over by quarter</h2>
          {s.handovers.length === 0
            ? <div style={{ fontSize: '13px', color: '#B4B4B5' }}>Live projects with a handover date and contract value show here.</div>
            : currencies.filter(c => s.handovers.some(q => q.totals[c])).map(c => (
                <div key={c} style={{ marginBottom: '12px' }}>
                  {currencies.length > 1 && <div style={{ fontSize: '11px', color: '#888', marginBottom: '6px' }}>{c}</div>}
                  <QuarterBars rows={s.handovers} currency={c} />
                </div>
              ))}
        </div>
      </div>

      <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', minWidth: '640px' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: '#888', fontSize: '11px', letterSpacing: '0.05em' }}>
              {['PROJECT', 'CLIENT', 'STATUS', 'CONTRACT VALUE', 'SIGNED', 'HANDOVER'].map(h => (
                <th key={h} style={{ padding: '12px 16px', borderBottom: '0.5px solid #E8E6E3', fontWeight: 600 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scoped.map(r => (
              <tr key={r.id} style={{ borderBottom: '0.5px solid #F0EEEB' }}>
                <td style={{ padding: '10px 16px' }}><Link href={`/dashboard/projects/${r.id}`} style={{ color: '#1A1A1A', fontWeight: 600, textDecoration: 'none' }}>{r.name}</Link></td>
                <td style={{ padding: '10px 16px', color: '#505151' }}>{r.client || '—'}</td>
                <td style={{ padding: '10px 16px', color: '#505151' }}>{STATUS_LABELS[r.status] || r.status}</td>
                <td style={{ padding: '10px 16px', fontWeight: 600 }}>{formatMoney(r.contract_value, r.currency)}</td>
                <td style={{ padding: '10px 16px', color: '#505151' }}>{r.signed_date ? format(new Date(r.signed_date), 'MMM d, yyyy') : '—'}</td>
                <td style={{ padding: '10px 16px', color: '#505151' }}>{r.deadline ? format(new Date(r.deadline), 'MMM d, yyyy') : '—'}</td>
              </tr>
            ))}
            {scoped.length === 0 && (
              <tr><td colSpan={6} style={{ padding: '30px', textAlign: 'center', color: '#B4B4B5' }}>No projects yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
