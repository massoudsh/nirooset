/**
 * settlementReport.js — settlement audit trail and CSV export helpers.
 *
 * Keeps the settlement workflow explicit (validate → calculate → approve →
 * settle) and turns records into spreadsheet-safe CSV without a dependency.
 */

export const AUDIT_STAGES = ['validation', 'calculation', 'approval', 'settlement']

export const AUDIT_LABELS = {
  validation: 'Validation',
  calculation: 'Calculation',
  approval: 'Approval',
  settlement: 'On-chain settlement',
}

/**
 * Build the audit trail for a settlement record.
 * Stages that have not happened yet are returned with `done: false` so the UI
 * can show progress without inventing timestamps.
 */
export function buildAuditTrail(record) {
  if (!record) return []
  const status = record.status
  const done = {
    validation: status !== 'failed',
    calculation: status === 'completed' || status === 'pending',
    approval: status === 'completed' || record.approvedBy != null,
    settlement: status === 'completed',
  }

  return AUDIT_STAGES.map((stage, index) => ({
    stage,
    index: index + 1,
    label: AUDIT_LABELS[stage],
    done: Boolean(done[stage]),
    actor: stage === 'approval' ? record.approvedBy ?? null : null,
    at: record.stageTimes?.[stage] ?? null,
  }))
}

/**
 * The calculation lines a reviewer needs to trust a settlement:
 * delivered energy × clearing price = gross, minus fees = net.
 */
export function calculationLines(record) {
  if (!record) return []
  const slot = record.slotId ?? '—'
  const net = Number(record.netPosition) || 0
  const price = Number(record.clearingPrice) || 0
  const fee = Number(record.fee) || 0
  const gross = Number(record.grossPayment ?? net * price)
  return [
    { label: `Net position, slot ${slot}`, value: `${net} kWh`, note: 'delivered − consumed' },
    { label: 'Clearing price', value: `${price} GRID/kWh`, note: 'batch auction result' },
    { label: 'Gross payment', value: `${round(gross)} GRID`, note: 'net position × clearing price' },
    { label: 'Protocol fee', value: `− ${round(fee)} GRID`, note: 'settlement engine fee' },
    { label: 'Net payment', value: `${round(gross - fee)} GRID`, note: 'paid to / by the participant' },
  ]
}

const CSV_COLUMNS = [
  ['slotId', 'Slot'],
  ['status', 'Status'],
  ['netPosition', 'Net position (kWh)'],
  ['clearingPrice', 'Clearing price (GRID/kWh)'],
  ['fee', 'Fee (GRID)'],
  ['payment', 'Payment (GRID)'],
  ['timestamp', 'Timestamp'],
]

function csvCell(value) {
  const text = value == null ? '' : String(value)
  // Neutralise spreadsheet formula injection and always quote.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel renders non-ASCII text correctly. */
export function toCsv(records, { columns = CSV_COLUMNS, bom = true } = {}) {
  const rows = [columns.map(([, label]) => csvCell(label)).join(',')]
  for (const record of records ?? []) {
    rows.push(columns.map(([key]) => csvCell(record[key])).join(','))
  }
  return `${bom ? '﻿' : ''}${rows.join('\r\n')}\r\n`
}

/** Safe download filename for an export. */
export function exportFilename(prefix = 'settlements', at = new Date()) {
  const stamp = new Date(at).toISOString().slice(0, 10)
  return `${prefix}-${stamp}.csv`
}

export function summarizeSettlements(records) {
  const rows = records ?? []
  const completed = rows.filter((r) => r.status === 'completed')
  return {
    total: rows.length,
    completed: completed.length,
    pending: rows.filter((r) => r.status === 'pending').length,
    failed: rows.filter((r) => r.status === 'failed').length,
    netPayment: round(completed.reduce((sum, r) => sum + (Number(r.payment) || 0), 0)),
  }
}

function round(value, digits = 4) {
  const f = 10 ** digits
  return Math.round(Number(value) * f) / f
}
