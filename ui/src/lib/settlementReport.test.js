import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAuditTrail,
  calculationLines,
  toCsv,
  exportFilename,
  summarizeSettlements,
  AUDIT_STAGES,
} from './settlementReport.js'

const record = {
  slotId: 12457,
  status: 'completed',
  netPosition: 45.2,
  clearingPrice: 0.0712,
  fee: 0.02,
  payment: 3.03,
  grossPayment: 3.05,
  timestamp: '2026-05-01T10:00:00Z',
  approvedBy: '0xabc',
}

test('audit trail marks reached stages and keeps order', () => {
  const trail = buildAuditTrail(record)
  assert.deepEqual(trail.map((s) => s.stage), AUDIT_STAGES)
  assert.ok(trail.every((s) => s.done))
  assert.equal(trail[2].actor, '0xabc')
})

test('pending and failed records do not claim settlement', () => {
  const pending = buildAuditTrail({ ...record, status: 'pending', approvedBy: null })
  assert.equal(pending.find((s) => s.stage === 'settlement').done, false)

  const failed = buildAuditTrail({ ...record, status: 'failed', approvedBy: null })
  assert.equal(failed.find((s) => s.stage === 'validation').done, false)
  assert.ok(failed.slice(1).every((s) => !s.done))
})

test('calculation lines reconcile the payment', () => {
  const lines = calculationLines(record)
  assert.equal(lines.length, 5)
  assert.equal(lines[4].value, '3.03 GRID')
  assert.match(lines[0].value, /45\.2 kWh/)
})

test('csv has a BOM, CRLF rows and quoted cells', () => {
  const csv = toCsv([record])
  assert.ok(csv.startsWith('﻿'))
  const rows = csv.replace(/^﻿/, '').trimEnd().split('\r\n')
  assert.equal(rows.length, 2)
  assert.ok(rows[0].startsWith('"Slot"'))
  assert.ok(rows[1].includes('"12457"'))
  assert.ok(rows[1].includes('"completed"'))
})

test('csv neutralises spreadsheet formula injection', () => {
  const csv = toCsv([{ ...record, status: '=HYPERLINK("http://evil")' }])
  assert.ok(csv.includes(`"'=HYPERLINK`))
  assert.ok(!csv.includes(`,=HYPERLINK`))
})

test('csv escapes embedded quotes', () => {
  const csv = toCsv([{ ...record, status: 'say "hi"' }])
  assert.ok(csv.includes(`"say ""hi"""`))
})

test('export filename is date-stamped and safe', () => {
  assert.equal(exportFilename('settlements', new Date('2026-05-01T23:00:00Z')), 'settlements-2026-05-01.csv')
  assert.equal(exportFilename('settlement-1', new Date('2026-12-31T00:00:00Z')), 'settlement-1-2026-12-31.csv')
})

test('summary counts statuses and nets completed payments', () => {
  const rows = [
    { status: 'completed', payment: 3.03 },
    { status: 'completed', payment: -2.15 },
    { status: 'pending', payment: 0 },
    { status: 'failed', payment: 0 },
  ]
  const s = summarizeSettlements(rows)
  assert.equal(s.total, 4)
  assert.equal(s.completed, 2)
  assert.equal(s.pending, 1)
  assert.equal(s.failed, 1)
  assert.equal(s.netPayment, 0.88)
})
