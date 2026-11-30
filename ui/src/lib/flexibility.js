/**
 * flexibility.js — demand-response / VPP event logic (off-chain, demo).
 *
 * Mirrors how virtual power plant operators run flexibility: announce an event
 * with a dispatch window, accept per-asset commitments, measure delivery during
 * the window, then settle performance against the pledged amount.
 *
 * Delivery is simulated deterministically so results are reproducible and
 * testable. See docs/COMPETITORS.md for why this is not on chain yet.
 */

/** Deterministic pseudo-random factor in [0.6, 1.0] from a stable seed. */
export function deliveryFactor(seed) {
  const text = String(seed ?? '')
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const unit = ((hash >>> 0) % 1000) / 1000
  return 0.6 + unit * 0.4
}

/** Deliverable capacity of an asset for an event duration. */
export function assetCapacity(asset, durationHours = 1) {
  const powerKw = Number(asset?.powerKw) || 0
  const hours = Number(durationHours) || 0
  if (asset?.kind === 'storage') {
    const usableKwh = (Number(asset.capacityKwh) || 0) * (Number(asset.socPct) || 0) / 100
    const byEnergy = hours > 0 ? usableKwh / hours : 0
    return Math.max(0, Math.min(powerKw, byEnergy))
  }
  // Curtailable load can shed a fraction of its draw.
  const shedPct = (Number(asset?.shedPct) || 0) / 100
  return Math.max(0, powerKw * shedPct)
}

export function eventDurationHours(event) {
  if (!event?.startAt || !event?.endAt) return 0
  const ms = new Date(event.endAt).getTime() - new Date(event.startAt).getTime()
  return ms > 0 ? ms / 3_600_000 : 0
}

/** Sum of committed kW per asset for an event. */
export function pledgedByAsset(pledges, eventId) {
  const map = new Map()
  for (const p of pledges ?? []) {
    if (p.eventId !== eventId) continue
    map.set(p.assetId, (map.get(p.assetId) ?? 0) + Number(p.kw || 0))
  }
  return map
}

/** Total committed resource for an event. */
export function totalPledged(pledges, eventId) {
  let total = 0
  for (const p of pledges ?? []) {
    if (p.eventId === eventId) total += Number(p.kw || 0)
  }
  return total
}

/**
 * Settle a dispatched event: compare committed vs delivered energy, price the
 * shortfall below delivery tolerance, and pay for delivered energy.
 */
export function settleEvent({ event, pledges, pricePerKwh = 0.12, tolerancePct = 85, at = new Date() }) {
  const hours = eventDurationHours(event)
  const byAsset = pledgedByAsset(pledges, event.id)
  const lines = []

  for (const [assetId, pledgedKw] of byAsset) {
    const deliveredKw = pledgedKw * deliveryFactor(`${event.id}:${assetId}`)
    const deliveredKwh = deliveredKw * hours
    lines.push({
      assetId,
      pledgedKw,
      deliveredKw: round(deliveredKw, 2),
      deliveredKwh: round(deliveredKwh, 2),
      payout: round(deliveredKwh * pricePerKwh, 2),
    })
  }

  const committedKw = [...byAsset.values()].reduce((a, b) => a + b, 0)
  const deliveredKw = lines.reduce((a, l) => a + l.deliveredKw, 0)
  const performancePct = committedKw > 0 ? (deliveredKw / committedKw) * 100 : 0
  const deliveredKwh = deliveredKw * hours
  const payout = round(deliveredKwh * pricePerKwh, 2)

  // Shortfall penalty only applies to the fraction below the tolerance band.
  const requiredKw = committedKw * (tolerancePct / 100)
  const shortfallKwh = Math.max(0, requiredKw - deliveredKw) * hours
  const penalty = round(shortfallKwh * pricePerKwh * 0.5, 2)

  return {
    eventId: event.id,
    assetCount: lines.length,
    committedKw: round(committedKw, 2),
    deliveredKw: round(deliveredKw, 2),
    deliveredKwh: round(deliveredKwh, 2),
    performancePct: round(performancePct, 1),
    payout,
    penalty,
    netPayout: round(payout - penalty, 2),
    settledAt: new Date(at).toISOString(),
    lines,
  }
}

/** Human-readable event state, derived from the clock rather than stored. */
export function eventState(event, now = Date.now()) {
  const start = new Date(event?.startAt).getTime()
  const end = new Date(event?.endAt).getTime()
  if (event?.status === 'settled') return 'settled'
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'draft'
  if (event.status === 'cancelled') return 'cancelled'
  if (now < start) return 'scheduled'
  if (now <= end) return 'dispatched'
  if (event.status === 'dispatched') return 'awaiting-settlement'
  return 'closed'
}

function round(value, digits = 2) {
  const f = 10 ** digits
  return Math.round(Number(value) * f) / f
}

export { round }
