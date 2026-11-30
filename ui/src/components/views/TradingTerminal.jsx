/**
 * TradingTerminal.jsx — market depth & price analytics.
 *
 * Competitor feature #1 (see docs/COMPETITORS.md): broker-grade order-book
 * depth, spread, imbalance, VWAP and clearing statistics, inspired by the Iran
 * Energy Exchange trading terminals and Powerledger's real-time local pricing.
 *
 * Live data comes from EnergyMarket.getOrderBook/getAuction when a wallet is
 * connected; otherwise a deterministic demo book is shown and labelled.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ethers } from 'ethers'
import { BarChart2, RefreshCw, ArrowUpDown } from 'lucide-react'
import { useWeb3 } from '../../context/Web3Context'
import {
  buildDepth,
  depthMetrics,
  vwap,
  clearingStats,
  auctionCountdown,
  formatDuration,
} from '../../lib/marketDepth'

const SLOT_DURATION = 3600
const HISTORY_SLOTS = 8
const REFRESH_MS = 15_000

const currentSlot = () => Math.floor(Date.now() / 1000 / SLOT_DURATION) * SLOT_DURATION

function slotLabel(slot) {
  return new Date(Number(slot) * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function toPrice(raw) {
  try {
    return parseFloat(ethers.formatEther(raw))
  } catch {
    return Number(raw)
  }
}

// ---------------------------------------------------------------------------
// Demo book — deterministic per slot so the view is stable while browsing
// ---------------------------------------------------------------------------

function demoBook(slot) {
  const drift = ((Math.floor(Number(slot) / SLOT_DURATION) % 7) - 3) * 0.0002
  const levels = [
    { price: 0.0120, qty: 5, filled: 1 },
    { price: 0.0115, qty: 10, filled: 0 },
    { price: 0.0111, qty: 7, filled: 2 },
    { price: 0.0108, qty: 12, filled: 0 },
    { price: 0.0104, qty: 6, filled: 0 },
  ]
  const bids = levels.map((l, i) => ({
    orderId: `b${i}`,
    trader: `0xDemo${i}…bid`,
    price: l.price + drift,
    quantity: l.qty,
    filledQuantity: l.filled,
    isActive: true,
    isBid: true,
  }))
  const asks = levels.map((l, i) => ({
    orderId: `a${i}`,
    trader: `0xDemo${i}…ask`,
    price: l.price + 0.0005 + drift,
    quantity: Math.max(2, l.qty - 1),
    filledQuantity: i === 0 ? 1 : 0,
    isActive: true,
    isBid: false,
  }))
  return { bids, asks }
}

function demoHistory(slot) {
  const base = 0.0118
  return Array.from({ length: HISTORY_SLOTS }, (_, i) => {
    const wobble = Math.sin((Number(slot) / SLOT_DURATION + i) * 1.3) * 0.0006
    return Math.round((base + wobble) * 10000) / 10000
  })
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Ladder({ ladder, side, maxCumulative }) {
  const isBid = side === 'bid'
  return (
    <div className="min-w-0">
      <div className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b border-slate-700 ${isBid ? 'text-energy-green' : 'text-red-400'}`}>
        {isBid ? 'Bids — cumulative demand' : 'Asks — cumulative supply'}
      </div>
      <table className="w-full text-xs" dir="ltr">
        <thead>
          <tr className="text-slate-500">
            <th className="px-3 py-2 text-left font-normal">Price</th>
            <th className="px-3 py-2 text-right font-normal">Qty (Wh)</th>
            <th className="px-3 py-2 text-right font-normal">Cumulative</th>
          </tr>
        </thead>
        <tbody>
          {ladder.map((row, i) => {
            const pct = maxCumulative > 0 ? Math.min(100, (row.cumulative / maxCumulative) * 100) : 0
            return (
              <tr key={`${row.price}-${i}`} className="relative">
                <td className="px-3 py-[6px] font-mono font-medium" style={{ color: isBid ? '#34d399' : '#f87171' }}>
                  {row.price.toFixed(4)}
                </td>
                <td className="px-3 py-[6px] text-right text-slate-300">{row.quantity}</td>
                <td className="px-3 py-[6px] text-right text-slate-400">
                  <span className="relative inline-block min-w-[3.5rem] text-right">
                    <span
                      className="absolute inset-y-0 right-0 opacity-20"
                      style={{ width: `${pct}%`, background: isBid ? '#10b981' : '#ef4444' }}
                      aria-hidden="true"
                    />
                    <span className="relative">{row.cumulative}</span>
                  </span>
                </td>
              </tr>
            )
          })}
          {ladder.length === 0 && (
            <tr>
              <td colSpan={3} className="px-3 py-6 text-center text-slate-500">
                No {isBid ? 'bid' : 'ask'} orders for this slot
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function Stat({ label, value, hint, tone = 'default' }) {
  const toneClass =
    tone === 'up' ? 'text-energy-green' : tone === 'down' ? 'text-red-400' : 'text-white'
  return (
    <div className="card p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`text-xl font-bold mt-1 font-mono ${toneClass}`} dir="ltr">{value}</p>
      {hint && <p className="text-[11px] text-slate-500 mt-1">{hint}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export default function TradingTerminal() {
  const { contracts } = useWeb3()
  const [slot, setSlot] = useState(currentSlot())
  const [bids, setBids] = useState([])
  const [asks, setAsks] = useState([])
  const [auction, setAuction] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())

  const isLive = Boolean(contracts?.energyMarket)

  const load = useCallback(async () => {
    setError('')
    try {
      if (!contracts?.energyMarket) {
        const demo = demoBook(slot)
        setBids(demo.bids)
        setAsks(demo.asks)
        setAuction({
          timeSlot: slot,
          endTime: slot + SLOT_DURATION,
          isCleared: false,
          clearingPrice: 0,
        })
        setHistory(demoHistory(slot))
        return
      }

      const book = await contracts.energyMarket.getOrderBook(slot)
      const auctionData = await contracts.energyMarket.getAuction(slot)
      setBids(
        (book.bids ?? []).map((o) => ({
          orderId: o.orderId,
          trader: o.trader,
          price: toPrice(o.price),
          quantity: Number(o.quantity),
          filledQuantity: Number(o.filledQuantity),
          isActive: o.isActive,
          isBid: true,
        }))
      )
      setAsks(
        (book.asks ?? []).map((o) => ({
          orderId: o.orderId,
          trader: o.trader,
          price: toPrice(o.price),
          quantity: Number(o.quantity),
          filledQuantity: Number(o.filledQuantity),
          isActive: o.isActive,
          isBid: false,
        }))
      )
      setAuction({
        timeSlot: slot,
        endTime: Number(auctionData.endTime),
        isCleared: auctionData.isCleared,
        clearingPrice: toPrice(auctionData.clearingPrice),
      })

      const slots = Array.from(
        { length: HISTORY_SLOTS },
        (_, i) => Number(slot) - (HISTORY_SLOTS - i) * SLOT_DURATION
      )
      const results = await Promise.all(
        slots.map((s) => contracts.energyMarket.getAuction(s).catch(() => null))
      )
      setHistory(
        results
          .filter((a) => a?.isCleared)
          .map((a) => toPrice(a.clearingPrice))
      )
    } catch (e) {
      console.error('TradingTerminal.load:', e)
      setError('Could not load the order book. Check the contract deployment and network.')
    } finally {
      setLoading(false)
    }
  }, [contracts?.energyMarket, slot])

  useEffect(() => {
    setLoading(true)
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const bidLadder = useMemo(() => buildDepth(bids, 'bid'), [bids])
  const askLadder = useMemo(() => buildDepth(asks, 'ask'), [asks])
  const metrics = useMemo(() => depthMetrics(bidLadder, askLadder), [bidLadder, askLadder])
  const bookVwap = useMemo(() => vwap([...bids, ...asks]), [bids, asks])
  const stats = useMemo(() => clearingStats(history), [history])
  const countdown = auctionCountdown(auction?.endTime, now)
  const maxCumulative = Math.max(
    bidLadder.at(-1)?.cumulative ?? 0,
    askLadder.at(-1)?.cumulative ?? 0
  )

  const imbalanceLabel =
    metrics.imbalance > 0.15 ? 'Demand-heavy' : metrics.imbalance < -0.15 ? 'Supply-heavy' : 'Balanced'
  const imbalanceTone = metrics.imbalance > 0.15 ? 'up' : metrics.imbalance < -0.15 ? 'down' : 'default'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <BarChart2 className="w-6 h-6 text-energy-green" />
            Trading Terminal
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Order-book depth, spread, imbalance and clearing statistics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-xs px-2 py-1 rounded-full border ${
              isLive
                ? 'border-energy-green/40 bg-energy-green/10 text-energy-green'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
            }`}
          >
            {isLive ? 'Live contract data' : 'Demo book'}
          </span>
          <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1">
            <button
              type="button"
              onClick={() => setSlot((s) => s - SLOT_DURATION)}
              className="px-2 py-1 text-xs rounded hover:bg-slate-700 text-slate-300"
              aria-label="Previous time slot"
            >
              ◀
            </button>
            <button
              type="button"
              onClick={() => setSlot(currentSlot())}
              className="px-2 py-1 text-xs rounded hover:bg-slate-700 text-slate-200"
              title="Jump to the current slot"
            >
              {slotLabel(slot)}
            </button>
            <button
              type="button"
              onClick={() => setSlot((s) => s + SLOT_DURATION)}
              className="px-2 py-1 text-xs rounded hover:bg-slate-700 text-slate-300"
              aria-label="Next time slot"
            >
              ▶
            </button>
          </div>
          <button
            type="button"
            onClick={load}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm text-slate-300"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Stat
          label="Mid price"
          value={metrics.mid != null ? `${metrics.mid.toFixed(4)}` : '—'}
          hint="GRID per Wh"
        />
        <Stat
          label="Spread"
          value={metrics.spread != null ? `${metrics.spread.toFixed(4)}` : '—'}
          hint={metrics.spreadPct != null ? `${metrics.spreadPct.toFixed(2)}% of mid` : 'no two-sided book'}
        />
        <Stat
          label="Book imbalance"
          value={metrics.totalLiquidity > 0 ? `${(metrics.imbalance * 100).toFixed(0)}%` : '—'}
          hint={imbalanceLabel}
          tone={imbalanceTone}
        />
        <Stat
          label="Book VWAP"
          value={bookVwap > 0 ? bookVwap.toFixed(4) : '—'}
          hint="quantity-weighted across both sides"
        />
        <Stat
          label="Last clearing"
          value={stats.last != null ? stats.last.toFixed(4) : '—'}
          hint={
            stats.changePct != null
              ? `${stats.changePct >= 0 ? '+' : ''}${stats.changePct.toFixed(1)}% over ${stats.count} slots`
              : 'no cleared auctions yet'
          }
          tone={stats.changePct == null ? 'default' : stats.changePct >= 0 ? 'up' : 'down'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card p-0 overflow-hidden lg:col-span-2">
          <div className="px-4 py-3 border-b border-slate-700 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">Market depth</h2>
            <span className="text-xs text-slate-500">
              microprice{' '}
              <span className="font-mono text-slate-300" dir="ltr">
                {metrics.microprice != null ? metrics.microprice.toFixed(4) : '—'}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-700">
            <Ladder ladder={askLadder} side="ask" maxCumulative={maxCumulative} />
            <Ladder ladder={bidLadder} side="bid" maxCumulative={maxCumulative} />
          </div>
          <div className="px-4 py-2 border-t border-slate-700 text-[11px] text-slate-500" dir="ltr">
            best bid {metrics.bestBid ? metrics.bestBid.price.toFixed(4) : '—'} · best ask{' '}
            {metrics.bestAsk ? metrics.bestAsk.price.toFixed(4) : '—'} · depth{' '}
            {metrics.bidQty} Wh bid / {metrics.askQty} Wh ask
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-4">
            <p className="text-xs text-slate-400">Auction window</p>
            <p className="text-2xl font-bold text-white mt-1 font-mono" dir="ltr">
              {auction?.isCleared ? 'Cleared' : countdown.open ? formatDuration(countdown.seconds) : 'Closed'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {auction?.isCleared
                ? `clearing price ${Number(auction.clearingPrice).toFixed(4)} GRID/Wh`
                : `slot ends ${auction?.endTime ? slotLabel(auction.endTime) : '—'}`}
            </p>
          </div>

          <div className="card p-4">
            <p className="text-xs text-slate-400 mb-2 flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3" /> Clearing prices (last {HISTORY_SLOTS} slots)
            </p>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">No cleared auction in the lookback window.</p>
            ) : (
              <ul className="space-y-1 text-xs font-mono" dir="ltr">
                {history.map((price, i) => {
                  const width = stats.max ? Math.max(6, (price / stats.max) * 100) : 0
                  return (
                    <li key={i} className="flex items-center gap-2">
                      <span className="text-slate-500 w-10">S-{history.length - i}</span>
                      <span className="flex-1 h-2 bg-slate-700/40 rounded">
                        <span
                          className="block h-2 rounded bg-energy-blue/70"
                          style={{ width: `${width}%` }}
                        />
                      </span>
                      <span className="text-slate-300 w-14 text-right">{price.toFixed(4)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="mt-3 pt-2 border-t border-slate-700/60 grid grid-cols-3 gap-2 text-[11px] text-slate-500">
              <span>
                avg <span className="text-slate-300 font-mono">{stats.avg != null ? stats.avg.toFixed(4) : '—'}</span>
              </span>
              <span>
                min <span className="text-slate-300 font-mono">{stats.min != null ? stats.min.toFixed(4) : '—'}</span>
              </span>
              <span>
                max <span className="text-slate-300 font-mono">{stats.max != null ? stats.max.toFixed(4) : '—'}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
