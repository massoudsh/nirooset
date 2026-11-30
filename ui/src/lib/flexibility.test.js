import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assetCapacity,
  eventDurationHours,
  eventState,
  settleEvent,
  totalPledged,
  pledgedByAsset,
  deliveryFactor,
} from './flexibility.js'

const event = (overrides = {}) => ({
  id: 'e1',
  title: 'test',
  startAt: '2026-05-01T10:00:00Z',
  endAt: '2026-05-01T11:00:00Z',
  targetKw: 100,
  status: 'scheduled',
  ...overrides,
})

test('curtailable load capacity scales with the shed share', () => {
  assert.equal(assetCapacity({ kind: 'load', powerKw: 180, shedPct: 40 }), 72)
  assert.equal(assetCapacity({ kind: 'load', powerKw: 180, shedPct: 0 }), 0)
})

test('storage capacity is limited by power and by usable energy', () => {
  const battery = { kind: 'storage', powerKw: 120, capacityKwh: 480, socPct: 50 }
  // 240 kWh usable: 1h -> 120 kW (power-bound), 4h -> 60 kW (energy-bound)
  assert.equal(assetCapacity(battery, 1), 120)
  assert.equal(assetCapacity(battery, 4), 60)
  assert.equal(assetCapacity(battery, 0), 0)
  assert.equal(assetCapacity({ kind: 'storage', powerKw: 100, capacityKwh: 50, socPct: 0 }), 0)
})

test('event duration and state derive from the clock', () => {
  assert.equal(eventDurationHours(event()), 1)
  assert.equal(eventDurationHours(event({ endAt: '2026-05-01T09:00:00Z' })), 0)

  const start = new Date('2026-05-01T10:00:00Z').getTime()
  const end = new Date('2026-05-01T11:00:00Z').getTime()
  assert.equal(eventState(event(), start - 1000), 'scheduled')
  assert.equal(eventState(event(), start + 1000), 'dispatched')
  assert.equal(eventState(event({ status: 'dispatched' }), end + 1000), 'awaiting-settlement')
  assert.equal(eventState(event({ status: 'settled' }), end + 1000), 'settled')
})

test('commitment totals are per event and per asset', () => {
  const pledges = [
    { eventId: 'e1', assetId: 'a1', kw: 60 },
    { eventId: 'e1', assetId: 'a2', kw: 80 },
    { eventId: 'e2', assetId: 'a1', kw: 999 },
  ]
  assert.equal(totalPledged(pledges, 'e1'), 140)
  assert.equal(totalPledged(pledges, 'missing'), 0)
  assert.deepEqual([...pledgedByAsset(pledges, 'e1')], [['a1', 60], ['a2', 80]])
})

test('delivery factor is deterministic and bounded', () => {
  const a = deliveryFactor('e1:a1')
  assert.equal(a, deliveryFactor('e1:a1'))
  assert.ok(a >= 0.6 && a <= 1)
  assert.notEqual(deliveryFactor('e1:a1'), deliveryFactor('e1:a2'))
})

test('settlement pays delivered energy and penalises shortfall', () => {
  const pledges = [
    { eventId: 'e1', assetId: 'a1', kw: 60 },
    { eventId: 'e1', assetId: 'a2', kw: 80 },
  ]
  const result = settleEvent({ event: event(), pledges, pricePerKwh: 0.12, tolerancePct: 85 })

  const expectedKw = 60 * deliveryFactor('e1:a1') + 80 * deliveryFactor('e1:a2')
  assert.equal(result.committedKw, 140)
  assert.ok(Math.abs(result.deliveredKw - expectedKw) < 0.02)
  assert.equal(result.deliveredKwh, result.deliveredKw) // one-hour event
  assert.ok(result.payout > 0)
  assert.ok(result.performancePct > 0 && result.performancePct <= 100)

  const requiredKw = 140 * 0.85
  if (result.deliveredKw < requiredKw) {
    assert.ok(result.penalty > 0, 'shortfall below tolerance must be penalised')
  } else {
    assert.equal(result.penalty, 0)
  }
  assert.equal(result.netPayout, Math.round((result.payout - result.penalty) * 100) / 100)
  assert.equal(result.lines.length, 2)
})

test('settling an event with no pledges is empty, not an error', () => {
  const result = settleEvent({ event: event(), pledges: [] })
  assert.equal(result.committedKw, 0)
  assert.equal(result.deliveredKwh, 0)
  assert.equal(result.netPayout, 0)
  assert.equal(result.performancePct, 0)
})
