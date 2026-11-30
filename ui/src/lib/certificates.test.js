import test from 'node:test'
import assert from 'node:assert/strict'
import {
  KWH_PER_CERTIFICATE,
  buildSerial,
  resetSerialSequence,
  issue,
  transfer,
  retire,
  summarize,
  byPanel,
  ensureSequenceAtLeast,
  activeCertificates,
} from './certificates.js'

const AT = new Date('2026-05-01T10:00:00Z')

test('serials are zero-padded and deterministic', () => {
  assert.equal(buildSerial(2026, 7), 'REC-2026-000007')
  assert.equal(buildSerial(2026, 1234567), 'REC-2026-1234567')
})

test('issue mints whole megawatt-hours and carries the remainder', () => {
  resetSerialSequence()
  const { issued, remainderWh } = issue({ panelId: 1, productionWh: 2500, owner: 'alice', issueDate: AT })
  assert.equal(issued.length, 2)
  assert.equal(issued[0].energyMWh, 1)
  assert.equal(issued[0].status, 'active')
  assert.equal(issued[0].owner, 'alice')
  assert.equal(issued[0].serial, 'REC-2026-000001')
  assert.equal(issued[1].serial, 'REC-2026-000002')
  assert.equal(remainderWh, 500)
})

test('issue never rounds fractional production up', () => {
  resetSerialSequence()
  assert.equal(issue({ panelId: 1, productionWh: KWH_PER_CERTIFICATE - 1, owner: 'a' }).issued.length, 0)
  assert.equal(issue({ panelId: 1, productionWh: 999, owner: 'a' }).remainderWh, 999)
  assert.equal(issue({ panelId: 1, productionWh: 'nope', owner: 'a' }).issued.length, 0)
})

test('transfer moves ownership and appends history', () => {
  resetSerialSequence()
  const { issued } = issue({ panelId: 1, productionWh: 1000, owner: 'alice', issueDate: AT })
  const moved = transfer(issued, issued[0].id, 'bob', AT)
  assert.equal(moved[0].owner, 'bob')
  assert.equal(moved[0].history.length, 2)
  assert.deepEqual(moved[0].history[1], {
    action: 'transferred',
    from: 'alice',
    to: 'bob',
    at: AT.toISOString(),
  })
})

test('retirement is terminal: retired certificates cannot be transferred', () => {
  resetSerialSequence()
  const { issued } = issue({ panelId: 2, productionWh: 1000, owner: 'alice', issueDate: AT })
  const retired = retire(issued, issued[0].id, 'alice', AT)
  assert.equal(retired[0].status, 'retired')
  assert.equal(retired[0].history.at(-1).action, 'retired')

  const after = transfer(retired, retired[0].id, 'bob')
  assert.equal(after[0].owner, 'alice')
  assert.equal(after[0].status, 'retired')
})

test('surviving certificates sequence across storage reloads', () => {
  resetSerialSequence()
  const first = issue({ panelId: 1, productionWh: 1000, owner: 'a', issueDate: AT }).issued
  ensureSequenceAtLeast(first)
  const second = issue({ panelId: 1, productionWh: 1000, owner: 'a', issueDate: AT }).issued
  assert.notEqual(first[0].serial, second[0].serial)
  assert.equal(second[0].serial, 'REC-2026-000002')
})

test('summary and per-panel breakdown', () => {
  resetSerialSequence()
  const a = issue({ panelId: 1, productionWh: 3000, owner: 'alice', issueDate: AT }).issued
  const b = issue({ panelId: 2, productionWh: 1000, owner: 'bob', issueDate: AT }).issued
  const all = retire([...a, ...b], a[0].id, 'alice', AT)

  assert.equal(activeCertificates(all).length, 3)
  const s = summarize(all)
  assert.equal(s.total, 4)
  assert.equal(s.active, 3)
  assert.equal(s.retired, 1)
  assert.equal(s.activeMWh, 3)
  assert.equal(s.retiredMWh, 1)

  const rows = byPanel(all)
  const panel1 = rows.find((r) => r.panelId === 1)
  assert.equal(panel1.issuedMWh, 3)
  assert.equal(panel1.retiredMWh, 1)
  assert.equal(panel1.certificates, 3)
})
