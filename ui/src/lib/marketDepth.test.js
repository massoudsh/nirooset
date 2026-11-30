import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeOrders,
  buildDepth,
  depthMetrics,
  vwap,
  clearingStats,
  auctionCountdown,
  formatDuration,
} from './marketDepth.js'

const order = (price, quantity, { filled = 0, isBid = true, isActive = true } = {}) => ({
  price,
  quantity,
  filledQuantity: filled,
  isBid,
  isActive,
})

test('normalizeOrders drops filled, inactive and malformed orders', () => {
  const rows = normalizeOrders([
    order(0.01, 10, { filled: 10 }), // fully filled
    order(0.01, 10, { isActive: false }),
    order(0, 5),
    { price: 'x', quantity: 1 },
    order(0.02, 4, { filled: 1 }),
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].remaining, 3)
})

test('buildDepth sorts and accumulates outward from the touch', () => {
  const bids = buildDepth(
    [
      order(0.010, 5),
      order(0.012, 2),
      order(0.011, 3),
    ],
    'bid'
  )
  assert.deepEqual(bids.map((r) => r.price), [0.012, 0.011, 0.01])
  assert.deepEqual(bids.map((r) => r.cumulative), [2, 5, 10])

  const asks = buildDepth(
    [
      order(0.014, 4, { isBid: false }),
      order(0.013, 1, { isBid: false }),
    ],
    'ask'
  )
  assert.deepEqual(asks.map((r) => r.price), [0.013, 0.014])
  assert.deepEqual(asks.map((r) => r.cumulative), [1, 5])
})

test('buildDepth merges orders sitting at the same price level', () => {
  const ladder = buildDepth([order(0.01, 2), order(0.01, 3), order(0.009, 1)], 'bid')
  assert.equal(ladder.length, 2)
  assert.equal(ladder[0].quantity, 5)
  assert.equal(ladder[0].orders, 2)
  assert.equal(ladder[1].cumulative, 6)
})

test('depthMetrics reports spread, mid, microprice and imbalance', () => {
  const bids = buildDepth([order(0.010, 10)], 'bid')
  const asks = buildDepth([order(0.012, 10, { isBid: false })], 'ask')
  const m = depthMetrics(bids, asks)
  assert.equal(m.bestBid.price, 0.01)
  assert.equal(m.bestAsk.price, 0.012)
  assert.equal(m.spread.toFixed(4), '0.0020')
  assert.equal(m.mid.toFixed(4), '0.0110')
  assert.equal(m.imbalance, 0)
  // Balanced size => microprice equals mid.
  assert.equal(m.microprice.toFixed(4), '0.0110')
})

test('depthMetrics leans towards the heavier side', () => {
  const bids = buildDepth([order(0.010, 30)], 'bid')
  const asks = buildDepth([order(0.012, 10, { isBid: false })], 'ask')
  const m = depthMetrics(bids, asks)
  assert.ok(m.imbalance > 0)
  assert.ok(m.microprice > m.mid)
  assert.ok(m.microprice < 0.012)
})

test('depthMetrics handles an empty or one-sided book', () => {
  const empty = depthMetrics([], [])
  assert.equal(empty.spread, null)
  assert.equal(empty.mid, null)
  assert.equal(empty.microprice, null)
  assert.equal(empty.imbalance, 0)

  const oneSided = depthMetrics(buildDepth([order(0.01, 5)], 'bid'), [])
  assert.equal(oneSided.spread, null)
  assert.equal(oneSided.bestBid.price, 0.01)
})

test('vwap is quantity weighted, ignoring filled quantity', () => {
  const rows = [order(0.01, 10), order(0.02, 10, { filled: 5 })]
  // (0.01*10 + 0.02*5) / (10 + 5)
  assert.equal(vwap(rows).toFixed(6), '0.013333')
  assert.equal(vwap([]), 0)
})

test('clearingStats summarises only positive prices', () => {
  const stats = clearingStats([0.01, 0.02, 0, 0.03])
  assert.equal(stats.count, 3)
  assert.equal(stats.last, 0.03)
  assert.equal(stats.avg.toFixed(4), '0.0200')
  assert.equal(stats.min, 0.01)
  assert.equal(stats.max, 0.03)
  assert.equal(stats.changePct.toFixed(0), '200')

  const none = clearingStats([])
  assert.equal(none.count, 0)
  assert.equal(none.last, null)
})

test('auctionCountdown and formatDuration', () => {
  const now = 1_700_000_000_000
  assert.equal(auctionCountdown(now / 1000 + 90, now).seconds, 90)
  assert.equal(auctionCountdown(now / 1000 - 10, now).open, false)
  assert.equal(formatDuration(90), '1m 30s')
  assert.equal(formatDuration(3725), '1h 02m')
  assert.equal(formatDuration(0), '0s')
})
