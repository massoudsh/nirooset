/**
 * Settlement.jsx — settlement records with audit trail and export.
 *
 * Competitor feature #4 (see docs/COMPETITORS.md): every settlement exposes its
 * workflow stages, the calculation lines behind the final payment, and can be
 * exported to CSV — modelled on IEE clearing transparency and Kraken-style bill
 * explainability.
 *
 * `getSettlement(slot)` is read from SettlementEngine when a wallet is
 * connected; the history list is demo data in every mode.
 */

import { useMemo, useState } from 'react'
import {
  CheckCircle,
  Clock,
  AlertCircle,
  FileText,
  Search,
  Download,
  ChevronRight,
  X,
  History,
} from 'lucide-react'
import { useWeb3 } from '../../context/Web3Context'
import { downloadFile } from '../../lib/usePersistentState'
import {
  buildAuditTrail,
  calculationLines,
  toCsv,
  exportFilename,
  summarizeSettlements,
} from '../../lib/settlementReport'

const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString()

const MOCK_SETTLEMENTS = [
  {
    slotId: 12457, status: 'completed', netPosition: 45.2, clearingPrice: 0.0712,
    fee: 0.02, payment: 3.03, grossPayment: 3.05, timestamp: hoursAgo(2),
    approvedBy: '0x9fE4…a6e0',
    stageTimes: { validation: hoursAgo(2.2), calculation: hoursAgo(2.1), approval: hoursAgo(2.05), settlement: hoursAgo(2) },
  },
  {
    slotId: 12456, status: 'completed', netPosition: -32.1, clearingPrice: 0.0698,
    fee: 0.02, payment: -2.15, grossPayment: -2.13, timestamp: hoursAgo(26),
    approvedBy: '0x9fE4…a6e0',
    stageTimes: { validation: hoursAgo(26.2), calculation: hoursAgo(26.1), approval: hoursAgo(26.05), settlement: hoursAgo(26) },
  },
  {
    slotId: 12455, status: 'pending', netPosition: 0, clearingPrice: 0.0700,
    fee: 0, payment: 0, grossPayment: 0, timestamp: hoursAgo(50),
    approvedBy: null,
    stageTimes: { validation: hoursAgo(50.2), calculation: hoursAgo(50.1) },
  },
  {
    slotId: 12454, status: 'completed', netPosition: 18.7, clearingPrice: 0.0741,
    fee: 0.01, payment: 1.38, grossPayment: 1.39, timestamp: hoursAgo(74),
    approvedBy: '0xCf7E…0Fc9',
    stageTimes: { validation: hoursAgo(74.2), calculation: hoursAgo(74.1), approval: hoursAgo(74.05), settlement: hoursAgo(74) },
  },
  {
    slotId: 12453, status: 'failed', netPosition: 0, clearingPrice: 0,
    fee: 0, payment: 0, grossPayment: 0, timestamp: hoursAgo(98),
    approvedBy: null,
    stageTimes: { validation: hoursAgo(98) },
    failure: 'Oracle production total below consensus threshold — settlement blocked.',
  },
  {
    slotId: 12452, status: 'completed', netPosition: -9.4, clearingPrice: 0.0655,
    fee: 0.01, payment: -0.63, grossPayment: -0.62, timestamp: hoursAgo(122),
    approvedBy: '0xCf7E…0Fc9',
    stageTimes: { validation: hoursAgo(122.2), calculation: hoursAgo(122.1), approval: hoursAgo(122.05), settlement: hoursAgo(122) },
  },
]

function StatusIcon({ status }) {
  if (status === 'completed') return <CheckCircle className="w-5 h-5 text-energy-green" />
  if (status === 'pending') return <Clock className="w-5 h-5 text-energy-yellow" />
  return <AlertCircle className="w-5 h-5 text-red-400" />
}

function formatTime(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

export default function Settlement() {
  const { contracts } = useWeb3()
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [lookupSlot, setLookupSlot] = useState('')
  const [lookupResult, setLookupResult] = useState(null)
  const [lookupError, setLookupError] = useState('')
  const [exported, setExported] = useState('')

  const filtered = useMemo(() => {
    const term = search.trim()
    return MOCK_SETTLEMENTS.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (term && !String(r.slotId).includes(term)) return false
      return true
    })
  }, [statusFilter, search])

  const stats = useMemo(() => summarizeSettlements(MOCK_SETTLEMENTS), [])

  const handleExport = () => {
    if (filtered.length === 0) return
    const csv = toCsv(filtered)
    const name = exportFilename('settlements')
    downloadFile(name, csv)
    setExported(`Exported ${filtered.length} settlement${filtered.length === 1 ? '' : 's'} to ${name}.`)
  }

  const handleLookup = async () => {
    setLookupError('')
    setLookupResult(null)
    const slot = Number(lookupSlot)
    if (!Number.isInteger(slot) || slot < 0) {
      setLookupError('Enter a valid time slot number.')
      return
    }
    if (!contracts?.settlementEngine) {
      setLookupError('SettlementEngine is not available — connect a wallet on a deployed network.')
      return
    }
    try {
      const result = await contracts.settlementEngine.getSettlement(slot)
      setLookupResult({
        slot,
        settled: Boolean(result.settled),
        totalSettled: Number(result.totalSettled ?? 0),
      })
    } catch (e) {
      console.error('Settlement.lookup:', e)
      setLookupError('The settlement could not be read from chain.')
    }
  }

  const audit = selected ? buildAuditTrail(selected) : []
  const lines = selected ? calculationLines(selected) : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Settlement Engine</h1>
          <p className="text-sm text-slate-400 mt-1">
            Review settlement status, inspect calculations, follow the audit trail, export records.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="btn-secondary flex items-center gap-2 text-sm py-2 px-3 disabled:opacity-40"
        >
          <Download className="w-4 h-4" />
          Export CSV ({filtered.length})
        </button>
      </div>

      {exported && (
        <div className="rounded-lg border border-energy-green/40 bg-energy-green/10 px-4 py-2 text-sm text-slate-200">
          {exported}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="metric-card">
          <p className="text-xs text-slate-400">Records</p>
          <p className="text-2xl font-bold text-white mt-1">{stats.total}</p>
          <p className="text-[11px] text-slate-500">{stats.completed} completed</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Pending</p>
          <p className="text-2xl font-bold text-energy-yellow mt-1">{stats.pending}</p>
          <p className="text-[11px] text-slate-500">awaiting approval or chain write</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Failed</p>
          <p className="text-2xl font-bold text-red-400 mt-1">{stats.failed}</p>
          <p className="text-[11px] text-slate-500">blocked by validation</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Net payments</p>
          <p className={`text-2xl font-bold mt-1 ${stats.netPayment >= 0 ? 'text-energy-green' : 'text-red-400'}`}>
            {stats.netPayment >= 0 ? '+' : ''}
            {stats.netPayment.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500">GRID across completed records</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card lg:col-span-2 p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-200">Settlement history</h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Slot"
                  aria-label="Filter by time slot"
                  className="input-field text-xs py-1 pl-7 w-24"
                  dir="ltr"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="input-field text-xs py-1"
              >
                <option value="all">All statuses</option>
                <option value="completed">Completed</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              No settlement matches the current filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 border-b border-slate-700">
                    <th className="px-4 py-2 text-left font-normal">Slot</th>
                    <th className="px-4 py-2 text-left font-normal">Status</th>
                    <th className="px-4 py-2 text-right font-normal">Net position</th>
                    <th className="px-4 py-2 text-right font-normal">Payment</th>
                    <th className="px-4 py-2 text-right font-normal" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((record) => (
                    <tr
                      key={record.slotId}
                      className="border-b border-slate-700/50 hover:bg-slate-700/20 cursor-pointer"
                      onClick={() => setSelected(record)}
                    >
                      <td className="px-4 py-3">
                        <span className="text-slate-200 font-medium">#{record.slotId}</span>
                        <p className="text-[11px] text-slate-500">{formatTime(record.timestamp)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2 text-xs text-slate-300">
                          <StatusIcon status={record.status} />
                          {record.status}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono ${
                          record.netPosition >= 0 ? 'text-energy-green' : 'text-red-400'
                        }`}
                        dir="ltr"
                      >
                        {record.netPosition >= 0 ? '+' : ''}
                        {record.netPosition} kWh
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono ${
                          record.payment >= 0 ? 'text-energy-green' : 'text-red-400'
                        }`}
                        dir="ltr"
                      >
                        {record.payment >= 0 ? '+' : ''}
                        {record.payment.toFixed(2)} GRID
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ChevronRight className="w-4 h-4 text-slate-500 inline" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="card">
            <h3 className="text-sm font-semibold text-slate-200 mb-3">On-chain lookup</h3>
            <div className="flex gap-2">
              <input
                value={lookupSlot}
                onChange={(e) => setLookupSlot(e.target.value)}
                placeholder="Time slot"
                className="input-field w-full text-sm"
                dir="ltr"
                aria-label="Time slot to look up"
              />
              <button type="button" onClick={handleLookup} className="btn-primary text-sm py-2 px-3">
                Read
              </button>
            </div>
            {lookupError && <p className="text-xs text-red-400 mt-2">{lookupError}</p>}
            {lookupResult && (
              <div className="mt-3 text-xs space-y-1">
                <p className="flex justify-between">
                  <span className="text-slate-500">Slot</span>
                  <span className="text-slate-200 font-mono">#{lookupResult.slot}</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Settled</span>
                  <span className={lookupResult.settled ? 'text-energy-green' : 'text-energy-yellow'}>
                    {lookupResult.settled ? 'yes' : 'no'}
                  </span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-500">Total</span>
                  <span className="text-slate-200 font-mono">{lookupResult.totalSettled} GRID</span>
                </p>
              </div>
            )}
          </div>

          <div className="card">
            <h3 className="text-sm font-semibold text-slate-200 mb-3">Dispute resolution</h3>
            <div className="p-3 bg-slate-900/60 rounded-lg flex items-start gap-2">
              <FileText className="w-4 h-4 text-slate-400 mt-0.5" />
              <div>
                <p className="text-sm text-slate-200">No active disputes</p>
                <p className="text-xs text-slate-500">
                  Settled records can be challenged for the dispute window.
                </p>
              </div>
            </div>
            <button type="button" className="w-full btn-secondary mt-3 text-sm">
              Raise dispute
            </button>
          </div>
        </div>
      </div>

      {/* Detail drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settlement-detail-title"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-xl h-full bg-slate-800 border-l border-slate-700 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-slate-800 border-b border-slate-700 px-5 py-3 flex items-center justify-between">
              <h2 id="settlement-detail-title" className="text-sm font-semibold text-slate-200">
                Settlement #{selected.slotId}
              </h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 rounded hover:bg-slate-700 text-slate-400"
                aria-label="Close settlement details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-6">
              <div className="flex items-center gap-2">
                <StatusIcon status={selected.status} />
                <span className="text-sm text-slate-300 capitalize">{selected.status}</span>
                <span className="text-xs text-slate-500 ml-auto">{formatTime(selected.timestamp)}</span>
              </div>

              {selected.failure && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {selected.failure}
                </div>
              )}

              <section>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                  <History className="w-3.5 h-3.5" /> Audit trail
                </h3>
                <ol className="space-y-2">
                  {audit.map((step) => (
                    <li key={step.stage} className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-full text-[10px] flex items-center justify-center border ${
                          step.done
                            ? 'border-energy-green text-energy-green'
                            : 'border-slate-600 text-slate-500'
                        }`}
                      >
                        {step.done ? '✓' : step.index}
                      </span>
                      <div className="flex-1">
                        <p className="text-sm text-slate-200">{step.label}</p>
                        <p className="text-[11px] text-slate-500">
                          {step.at ? formatTime(step.at) : step.done ? 'recorded' : 'not reached'}
                          {step.actor ? ` · ${step.actor}` : ''}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section>
                <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">
                  Calculation lines
                </h3>
                <table className="w-full text-xs">
                  <tbody>
                    {lines.map((line) => (
                      <tr key={line.label} className="border-b border-slate-700/50">
                        <td className="py-2 pr-2">
                          <p className="text-slate-300">{line.label}</p>
                          <p className="text-[10px] text-slate-500">{line.note}</p>
                        </td>
                        <td className="py-2 text-right font-mono text-slate-200" dir="ltr">
                          {line.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <button
                type="button"
                onClick={() => {
                  downloadFile(exportFilename(`settlement-${selected.slotId}`), toCsv([selected]))
                  setExported(`Exported settlement #${selected.slotId}.`)
                }}
                className="btn-secondary w-full flex items-center justify-center gap-2 text-sm"
              >
                <Download className="w-4 h-4" />
                Export this record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
