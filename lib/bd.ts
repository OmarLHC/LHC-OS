// Numbers for the BD dashboard. Kept free of React so they can be checked on their own.

export type BdRow = {
  id: string
  name: string
  client: string | null
  status: string
  deadline: string | null
  contract_value: number | null
  currency: string
  signed_date: string | null
}

/** Money per currency. Values in different currencies are never added together. */
export type Totals = Record<string, number>

const LIVE = ['planning', 'active', 'on_hold']

export function quarterKey(date: string): string {
  const [y, m] = date.split('T')[0].split('-').map(Number)
  return `${y}-Q${Math.floor((m - 1) / 3) + 1}`
}

export function quarterLabel(key: string): string {
  const [y, q] = key.split('-')
  return `${q} ${y}`
}

function add(t: Totals, currency: string, value: number) {
  t[currency] = (t[currency] || 0) + value
}

export function summarize(rows: BdRow[]) {
  const signed = rows.filter(r => r.contract_value != null && r.status !== 'cancelled')
  const underContract: Totals = {}
  const inProgress: Totals = {}
  const delivered: Totals = {}
  for (const r of signed) {
    add(underContract, r.currency, Number(r.contract_value))
    if (LIVE.includes(r.status)) add(inProgress, r.currency, Number(r.contract_value))
    if (r.status === 'completed') add(delivered, r.currency, Number(r.contract_value))
  }

  // Signed value by the quarter the contract was signed.
  const byQuarter = new Map<string, { totals: Totals; count: number }>()
  for (const r of signed) {
    if (!r.signed_date) continue
    const k = quarterKey(r.signed_date)
    const q = byQuarter.get(k) || { totals: {}, count: 0 }
    add(q.totals, r.currency, Number(r.contract_value))
    q.count++
    byQuarter.set(k, q)
  }
  const quarters = [...byQuarter.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({ key, label: quarterLabel(key), ...v }))

  // Value due to hand over by quarter, for live projects with a handover date.
  const byHandover = new Map<string, Totals>()
  for (const r of signed) {
    if (!r.deadline || !LIVE.includes(r.status)) continue
    const k = quarterKey(r.deadline)
    const t = byHandover.get(k) || {}
    add(t, r.currency, Number(r.contract_value))
    byHandover.set(k, t)
  }
  const handovers = [...byHandover.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, totals]) => ({ key, label: quarterLabel(key), totals }))

  const missingValue = rows.filter(r => r.contract_value == null && r.status !== 'cancelled')
  const missingSignedDate = signed.filter(r => !r.signed_date)

  return { signedCount: signed.length, underContract, inProgress, delivered, quarters, handovers, missingValue, missingSignedDate }
}
