/**
 * marketDepth.js — pure order-book analytics for the Trading Terminal.
 *
 * Operates on plain numbers (the component converts contract bigint/wei values
 * before calling in), so every helper here is unit-testable without a DOM.
 */

const isPositive = (n) => Number.isFinite(n) && n > 0

/** Keep only live orders with a usable price and remaining quantity. */
export function normalizeOrders(orders) {
  if (!Array.isArray(orders)) return []
  return orders
    .filter((o) => o && (o.isActive === undefined || o.isActive))
    .map((o) => {
      const quantity = Number(o.quantity)
      const filled = Number(o.filledQuantity ?? 0)
      return {
        orderId: o.orderId,
        trader: o.trader,
        price: Number(o.price),
        quantity,
        remaining: Math.max(0, quantity - filled),
        isBid: Boolean(o.isBid),
      }
    })
    .filter((o) => isPositive(o.price) && o.remaining > 0)
}

/**
 * Cumulative depth ladder.
 * Bids are sorted high→low, asks low→high, so `cumulative` always grows from
 * the top of the book outward.
 */
export function buildDepth(orders, side) {
  const rows = normalizeOrders(orders).filter((o) =>
    side === 'bid' ? o.isBid : !o.isBid
  )
  rows.sort((a, b) => (side === 'bid' ? b.price - a.price : a.price - b.price))

  let cumulative = 0
  const ladder = rows.map((o) => {
    cumulative += o.remaining
    return {
      price: o.price,
      quantity: o.remaining,
      cumulative,
      orders: 1,
      isBid: side === 'bid',
    }
  })

  // Merge equal price levels (an order book shows one row per price).
  const merged = []
  for (const row of ladder) {
    const last = merged[merged.length - 1]
    if (last && last.price === row.price) {
      last.quantity += row.quantity
      last.orders += row.orders
      last.cumulative = row.cumulative
    } else {
      merged.push({ ...row })
    }
  }
  return merged
}

/** Best bid/ask, spread, mid price, microprice and book imbalance. */
export function depthMetrics(bidLadder, askLadder) {
  const bestBid = bidLadder[0] ?? null
  const bestAsk = askLadder[0] ?? null

  const spread =
    bestBid && bestAsk ? Math.max(0, bestAsk.price - bestBid.price) : null

  const mid =
    bestBid && bestAsk ? (bestBid.price + bestAsk.price) / 2 : null

  // Microprice weights each side by the opposite side's size: a large bid
  // relative to the ask pool pushes the expected price up.
  const microprice =
    bestBid && bestAsk && bestBid.quantity + bestAsk.quantity > 0
      ? (bestBid.price * bestAsk.quantity + bestAsk.price * bestBid.quantity) /
        (bestBid.quantity + bestAsk.quantity)
      : null

  const bidQty = bidLadder.reduce((sum, r) => sum + r.quantity, 0)
  const askQty = askLadder.reduce((sum, r) => sum + r.quantity, 0)
  const total = bidQty + askQty
  const imbalance = total > 0 ? (bidQty - askQty) / total : 0

  return {
    bestBid,
    bestAsk,
    spread,
    spreadPct: mid && mid > 0 && spread != null ? (spread / mid) * 100 : null,
    mid,
    microprice,
    bidQty,
    askQty,
    imbalance,
    totalLiquidity: total,
  }
}

/** Quantity-weighted average price across a list of orders. */
export function vwap(orders) {
  const rows = normalizeOrders(orders)
  const volume = rows.reduce((sum, o) => sum + o.remaining, 0)
  if (volume === 0) return 0
  const notional = rows.reduce((sum, o) => sum + o.price * o.remaining, 0)
  return notional / volume
}

/** Summary statistics for a series of clearing prices. */
export function clearingStats(prices) {
  const series = (prices ?? []).map(Number).filter((p) => Number.isFinite(p) && p > 0)
  if (series.length === 0) {
    return { count: 0, last: null, avg: null, min: null, max: null, changePct: null }
  }
  const sum = series.reduce((a, b) => a + b, 0)
  const first = series[0]
  const last = series[series.length - 1]
  return {
    count: series.length,
    last,
    avg: sum / series.length,
    min: Math.min(...series),
    max: Math.max(...series),
    changePct: first > 0 ? ((last - first) / first) * 100 : null,
  }
}

/** Milliseconds remaining until an auction closes. */
export function auctionCountdown(endTime, now = Date.now()) {
  const end = Number(endTime) * 1000
  if (!Number.isFinite(end)) return { seconds: 0, open: false }
  const seconds = Math.max(0, Math.floor((end - now) / 1000))
  return { seconds, open: seconds > 0 }
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`
  return `${sec}s`
}
