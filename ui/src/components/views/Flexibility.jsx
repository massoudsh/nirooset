/**
 * Flexibility.jsx — virtual power plant / demand-response events.
 *
 * Competitor feature #3 (see docs/COMPETITORS.md): announced reduction events,
 * per-asset commitments, dispatch windows, measured delivery and payout
 * settlement — modelled on Voltus, KrakenFlex and the IEE virtual power plant
 * board.
 *
 * The ledger is off-chain and stored in this browser; delivery is simulated
 * deterministically so settlement is reproducible. Labelled accordingly.
 */

import { useEffect, useMemo, useState } from 'react'
import { BatteryCharging, CalendarClock, PlugZap, Play, CheckCircle2, Plus } from 'lucide-react'
import { usePersistentState } from '../../lib/usePersistentState'
import {
  assetCapacity,
  eventDurationHours,
  eventState,
  settleEvent,
  totalPledged,
} from '../../lib/flexibility'

const STORAGE_KEY = 'nirooset-flexibility-v1'
const PRICE_PER_KWH = 0.12
const TOLERANCE_PCT = 85

const SEED_ASSETS = [
  {
    id: 'asset-1',
    name: 'Cold storage warehouse',
    kind: 'load',
    powerKw: 180,
    shedPct: 40,
  },
  {
    id: 'asset-2',
    name: 'Battery bank — site B',
    kind: 'storage',
    powerKw: 120,
    capacityKwh: 480,
    socPct: 72,
  },
]

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 3_600_000)
}

const SEED_EVENTS = [
  {
    id: 'event-1',
    title: 'Evening peak reduction',
    startAt: hoursFromNow(2).toISOString(),
    endAt: hoursFromNow(3).toISOString(),
    targetKw: 150,
    status: 'scheduled',
    result: null,
  },
  {
    id: 'event-2',
    title: 'Morning congestion relief',
    startAt: hoursFromNow(-26).toISOString(),
    endAt: hoursFromNow(-25).toISOString(),
    targetKw: 120,
    status: 'settled',
    result: {
      committedKw: 140,
      deliveredKw: 121.4,
      deliveredKwh: 121.4,
      performancePct: 86.7,
      payout: 14.57,
      penalty: 0.12,
      netPayout: 14.45,
      lines: [],
      settledAt: hoursFromNow(-25).toISOString(),
    },
  },
]

const SEED_PLEDGES = [
  { eventId: 'event-2', assetId: 'asset-1', kw: 60 },
  { eventId: 'event-2', assetId: 'asset-2', kw: 80 },
]

const stateStyles = {
  scheduled: 'border-energy-blue/40 bg-energy-blue/10 text-energy-blue',
  dispatched: 'border-energy-green/40 bg-energy-green/10 text-energy-green',
  'awaiting-settlement': 'border-amber-500/40 bg-amber-500/10 text-amber-400',
  settled: 'border-slate-600 text-slate-400',
  closed: 'border-slate-600 text-slate-400',
  cancelled: 'border-red-500/40 text-red-400',
  draft: 'border-slate-600 text-slate-400',
}

function toLocalInput(date) {
  const d = new Date(date)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatWindow(event) {
  const start = new Date(event.startAt)
  const end = new Date(event.endAt)
  return `${start.toLocaleString()} → ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

export default function Flexibility() {
  const [assets, setAssets] = usePersistentState(`${STORAGE_KEY}:assets`, SEED_ASSETS)
  const [events, setEvents] = usePersistentState(`${STORAGE_KEY}:events`, SEED_EVENTS)
  const [pledges, setPledges] = usePersistentState(`${STORAGE_KEY}:pledges`, SEED_PLEDGES)

  const [now, setNow] = useState(Date.now())
  const [selectedId, setSelectedId] = useState(SEED_EVENTS[0].id)
  const [notice, setNotice] = useState('')
  const [assetForm, setAssetForm] = useState({
    name: '',
    kind: 'load',
    powerKw: '50',
    capacityKwh: '100',
    socPct: '80',
    shedPct: '30',
  })
  const [eventForm, setEventForm] = useState({
    title: '',
    startAt: toLocalInput(Date.now() + 3_600_000),
    durationHours: '1',
    targetKw: '100',
  })

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  const selected = events.find((e) => e.id === selectedId) ?? events[0] ?? null
  const duration = selected ? eventDurationHours(selected) : 0
  const pledged = selected ? totalPledged(pledges, selected.id) : 0
  const state = selected ? eventState(selected, now) : 'draft'

  const totals = useMemo(() => {
    const settled = events.filter((e) => e.result)
    return {
      events: events.length,
      settled: settled.length,
      deliveredKwh: settled.reduce((s, e) => s + (e.result.deliveredKwh || 0), 0),
      netPayout: settled.reduce((s, e) => s + (e.result.netPayout || 0), 0),
      capacityKw: assets.reduce((s, a) => s + Number(a.powerKw || 0), 0),
    }
  }, [events, assets])

  const handleAddAsset = () => {
    const powerKw = Number(assetForm.powerKw)
    if (!assetForm.name.trim() || !Number.isFinite(powerKw) || powerKw <= 0) {
      setNotice('An asset needs a name and a positive rated power.')
      return
    }
    const asset = {
      id: `asset-${Date.now()}`,
      name: assetForm.name.trim(),
      kind: assetForm.kind,
      powerKw,
      ...(assetForm.kind === 'storage'
        ? { capacityKwh: Number(assetForm.capacityKwh) || 0, socPct: Number(assetForm.socPct) || 0 }
        : { shedPct: Number(assetForm.shedPct) || 0 }),
    }
    setAssets((prev) => [...prev, asset])
    setAssetForm((f) => ({ ...f, name: '' }))
    setNotice(`Asset “${asset.name}” enrolled.`)
  }

  const handleCreateEvent = () => {
    const start = new Date(eventForm.startAt)
    const hours = Number(eventForm.durationHours)
    const targetKw = Number(eventForm.targetKw)
    if (!eventForm.title.trim() || Number.isNaN(start.getTime()) || !(hours > 0)) {
      setNotice('An event needs a title, a start time and a positive duration.')
      return
    }
    const event = {
      id: `event-${Date.now()}`,
      title: eventForm.title.trim(),
      startAt: start.toISOString(),
      endAt: new Date(start.getTime() + hours * 3_600_000).toISOString(),
      targetKw: Number.isFinite(targetKw) ? targetKw : 0,
      status: 'scheduled',
      result: null,
    }
    setEvents((prev) => [event, ...prev])
    setSelectedId(event.id)
    setEventForm((f) => ({ ...f, title: '' }))
    setNotice(`Event “${event.title}” announced to enrolled assets.`)
  }

  const handlePledge = (asset, kw) => {
    if (!selected) return
    const amount = Number(kw)
    const max = assetCapacity(asset, duration)
    if (!Number.isFinite(amount) || amount <= 0) {
      setNotice('Enter a positive commitment.')
      return
    }
    if (amount > max) {
      setNotice(`Commitment exceeds deliverable capacity (${max.toFixed(1)} kW for this event).`)
      return
    }
    setPledges((prev) => [
      ...prev.filter((p) => !(p.eventId === selected.id && p.assetId === asset.id)),
      { eventId: selected.id, assetId: asset.id, kw: amount },
    ])
    setNotice(`Committed ${amount} kW from “${asset.name}”.`)
  }

  const handleDispatchNow = () => {
    if (!selected) return
    const start = new Date()
    const end = new Date(start.getTime() + 3_600_000)
    setEvents((prev) =>
      prev.map((e) =>
        e.id === selected.id
          ? { ...e, startAt: start.toISOString(), endAt: end.toISOString(), status: 'dispatched' }
          : e
      )
    )
    setNotice('Event dispatched now for one hour. Settle it after the window closes.')
  }

  const handleSettle = () => {
    if (!selected) return
    const result = settleEvent({
      event: selected,
      pledges,
      pricePerKwh: PRICE_PER_KWH,
      tolerancePct: TOLERANCE_PCT,
    })
    setEvents((prev) =>
      prev.map((e) => (e.id === selected.id ? { ...e, status: 'settled', result } : e))
    )
    setNotice(
      `Settled: ${result.deliveredKwh} kWh delivered (${result.performancePct}% of commitments), ` +
        `net payout ${result.netPayout} GRID.`
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <PlugZap className="w-6 h-6 text-energy-green" />
            Flexibility &amp; Storage
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Enroll flexible assets, commit capacity to reduction events, settle measured delivery.
          </p>
        </div>
        <span className="text-xs px-2 py-1 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-400">
          Simulated dispatch — stored in this browser
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="metric-card">
          <p className="text-xs text-slate-400">Enrolled capacity</p>
          <p className="text-2xl font-bold text-white mt-1">{totals.capacityKw} kW</p>
          <p className="text-[11px] text-slate-500">{assets.length} assets</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Events</p>
          <p className="text-2xl font-bold text-white mt-1">{totals.events}</p>
          <p className="text-[11px] text-slate-500">{totals.settled} settled</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Delivered</p>
          <p className="text-2xl font-bold text-energy-green mt-1">
            {totals.deliveredKwh.toFixed(1)} kWh
          </p>
          <p className="text-[11px] text-slate-500">across settled events</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Net payouts</p>
          <p className="text-2xl font-bold text-energy-blue mt-1">
            {totals.netPayout.toFixed(2)} GRID
          </p>
          <p className="text-[11px] text-slate-500">after shortfall penalties</p>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-energy-blue/40 bg-energy-blue/10 px-4 py-3 text-sm text-slate-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Events list */}
        <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700">
            <h2 className="text-sm font-semibold text-slate-200">Events</h2>
          </div>
          <ul className="divide-y divide-slate-700/60 max-h-[22rem] overflow-y-auto">
            {events.map((event) => {
              const s = eventState(event, now)
              return (
                <li key={event.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(event.id)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-700/40 ${
                      selected?.id === event.id ? 'bg-slate-700/50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-slate-200">{event.title}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${stateStyles[s]}`}>
                        {s}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">{formatWindow(event)}</p>
                    <p className="text-[11px] text-slate-500">
                      target {event.targetKw} kW · committed {totalPledged(pledges, event.id)} kW
                    </p>
                  </button>
                </li>
              )
            })}
            {events.length === 0 && (
              <li className="px-4 py-8 text-center text-sm text-slate-500">No events yet.</li>
            )}
          </ul>
        </div>

        {/* Selected event detail */}
        <div className="card xl:col-span-2 space-y-4">
          {!selected ? (
            <p className="text-sm text-slate-500">Select or create an event.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-white">{selected.title}</h2>
                  <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" /> {formatWindow(selected)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {state === 'scheduled' && (
                    <button
                      type="button"
                      onClick={handleDispatchNow}
                      className="btn-secondary flex items-center gap-1 text-sm py-1.5 px-3"
                    >
                      <Play className="w-3.5 h-3.5" /> Dispatch now
                    </button>
                  )}
                  {(state === 'dispatched' || state === 'awaiting-settlement') && (
                    <button
                      type="button"
                      onClick={handleSettle}
                      className="btn-primary flex items-center gap-1 text-sm py-1.5 px-3"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Settle
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="bg-slate-900/60 rounded-lg p-3">
                  <p className="text-slate-500">Target</p>
                  <p className="text-slate-200 font-mono text-base">{selected.targetKw} kW</p>
                </div>
                <div className="bg-slate-900/60 rounded-lg p-3">
                  <p className="text-slate-500">Committed</p>
                  <p className="text-energy-green font-mono text-base">{pledged} kW</p>
                </div>
                <div className="bg-slate-900/60 rounded-lg p-3">
                  <p className="text-slate-500">Coverage</p>
                  <p className="text-slate-200 font-mono text-base">
                    {selected.targetKw > 0 ? Math.round((pledged / selected.targetKw) * 100) : 0}%
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">
                  Asset commitments
                </h3>
                <div className="space-y-2">
                  {assets.map((asset) => {
                    const max = assetCapacity(asset, duration || 1)
                    const current = pledges.find(
                      (p) => p.eventId === selected.id && p.assetId === asset.id
                    )
                    const settledLine = selected.result?.lines?.find((l) => l.assetId === asset.id)
                    return (
                      <div
                        key={asset.id}
                        className="flex flex-wrap items-center gap-3 bg-slate-900/50 rounded-lg px-3 py-2"
                      >
                        <div className="flex-1 min-w-[12rem]">
                          <p className="text-sm text-slate-200 flex items-center gap-1.5">
                            {asset.kind === 'storage' ? (
                              <BatteryCharging className="w-4 h-4 text-energy-blue" />
                            ) : (
                              <PlugZap className="w-4 h-4 text-energy-yellow" />
                            )}
                            {asset.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {asset.powerKw} kW rated ·{' '}
                            {asset.kind === 'storage'
                              ? `${asset.capacityKwh} kWh at ${asset.socPct}% SoC`
                              : `${asset.shedPct}% curtailable`}{' '}
                            · deliverable {max.toFixed(1)} kW for {duration || 1}h
                          </p>
                        </div>
                        {settledLine ? (
                          <p className="text-xs text-slate-400 font-mono" dir="ltr">
                            {settledLine.pledgedKw} kW → {settledLine.deliveredKw} kW
                          </p>
                        ) : (
                          <PledgeControl
                            current={current?.kw ?? ''}
                            max={max}
                            onCommit={(kw) => handlePledge(asset, kw)}
                            state={state}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {selected.result && (
                <div className="rounded-lg border border-slate-700 bg-slate-900/40 p-4 text-xs">
                  <p className="text-slate-400 uppercase tracking-wider mb-2">Settlement</p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <Metric label="Delivered" value={`${selected.result.deliveredKwh} kWh`} />
                    <Metric label="Performance" value={`${selected.result.performancePct}%`} />
                    <Metric label="Payout" value={`${selected.result.payout} GRID`} />
                    <Metric label="Net" value={`${selected.result.netPayout} GRID`} tone="text-energy-green" />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">
                    Shortfall penalty {selected.result.penalty} GRID applied below the{' '}
                    {TOLERANCE_PCT}% delivery tolerance.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* New event */}
        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-slate-200">Announce an event</h2>
          <input
            value={eventForm.title}
            onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="Event title"
            className="input-field w-full text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-400">
              Starts
              <input
                type="datetime-local"
                value={eventForm.startAt}
                onChange={(e) => setEventForm((f) => ({ ...f, startAt: e.target.value }))}
                className="input-field w-full mt-1 text-sm"
              />
            </label>
            <label className="text-xs text-slate-400">
              Duration (hours)
              <input
                type="number"
                min="0.25"
                step="0.25"
                value={eventForm.durationHours}
                onChange={(e) => setEventForm((f) => ({ ...f, durationHours: e.target.value }))}
                className="input-field w-full mt-1 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs text-slate-400">
            Target reduction (kW)
            <input
              type="number"
              min="0"
              value={eventForm.targetKw}
              onChange={(e) => setEventForm((f) => ({ ...f, targetKw: e.target.value }))}
              className="input-field w-full mt-1 text-sm"
            />
          </label>
          <button type="button" onClick={handleCreateEvent} className="btn-primary w-full flex items-center justify-center gap-2">
            <CalendarClock className="w-4 h-4" /> Announce event
          </button>
        </div>

        {/* Enroll asset */}
        <div className="card space-y-3">
          <h2 className="text-sm font-semibold text-slate-200">Enroll an asset</h2>
          <input
            value={assetForm.name}
            onChange={(e) => setAssetForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Asset name"
            className="input-field w-full text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-400">
              Type
              <select
                value={assetForm.kind}
                onChange={(e) => setAssetForm((f) => ({ ...f, kind: e.target.value }))}
                className="input-field w-full mt-1 text-sm"
              >
                <option value="load">Curtailable load</option>
                <option value="storage">Battery storage</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Rated power (kW)
              <input
                type="number"
                min="1"
                value={assetForm.powerKw}
                onChange={(e) => setAssetForm((f) => ({ ...f, powerKw: e.target.value }))}
                className="input-field w-full mt-1 text-sm"
              />
            </label>
            {assetForm.kind === 'storage' ? (
              <>
                <label className="text-xs text-slate-400">
                  Capacity (kWh)
                  <input
                    type="number"
                    min="1"
                    value={assetForm.capacityKwh}
                    onChange={(e) => setAssetForm((f) => ({ ...f, capacityKwh: e.target.value }))}
                    className="input-field w-full mt-1 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  State of charge (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={assetForm.socPct}
                    onChange={(e) => setAssetForm((f) => ({ ...f, socPct: e.target.value }))}
                    className="input-field w-full mt-1 text-sm"
                  />
                </label>
              </>
            ) : (
              <label className="text-xs text-slate-400 col-span-2">
                Curtailable share (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={assetForm.shedPct}
                  onChange={(e) => setAssetForm((f) => ({ ...f, shedPct: e.target.value }))}
                  className="input-field w-full mt-1 text-sm"
                />
              </label>
            )}
          </div>
          <button type="button" onClick={handleAddAsset} className="btn-secondary w-full flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Enroll asset
          </button>
        </div>
      </div>
    </div>
  )
}

function PledgeControl({ current, max, onCommit, state }) {
  const [draft, setDraft] = useState(current === '' ? '' : String(current))
  const disabled = state === 'settled' || state === 'closed' || max <= 0
  return (
    <div className="flex items-center gap-1">
      <input
        type="number"
        min="0"
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={`≤ ${max.toFixed(0)}`}
        disabled={disabled}
        aria-label="Commitment in kW"
        className="input-field w-24 text-xs py-1"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => onCommit(draft)}
        className="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs text-slate-200 disabled:opacity-40"
      >
        Commit
      </button>
    </div>
  )
}

function Metric({ label, value, tone = 'text-slate-200' }) {
  return (
    <div>
      <p className="text-slate-500">{label}</p>
      <p className={`font-mono ${tone}`} dir="ltr">{value}</p>
    </div>
  )
}
