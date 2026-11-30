/**
 * Certificates.jsx — renewable energy certificate registry.
 *
 * Competitor feature #2 (see docs/COMPETITORS.md): serial-numbered issuance
 * against measured production, ownership transfer, and permanent retirement —
 * modelled on Powerledger traceability, Energy Web / I-REC registries and the
 * IEE green board.
 *
 * The ledger is off-chain and stored in this browser. Every surface is labelled
 * so it is never mistaken for on-chain state.
 */

import { useEffect, useMemo, useState } from 'react'
import { ethers } from 'ethers'
import { BadgeCheck, Leaf, Send, Trash2, Plus } from 'lucide-react'
import { useWeb3 } from '../../context/Web3Context'
import { usePersistentState } from '../../lib/usePersistentState'
import {
  KWH_PER_CERTIFICATE,
  issue,
  transfer,
  retire,
  summarize,
  byPanel,
  ensureSequenceAtLeast,
} from '../../lib/certificates'

const STORAGE_KEY = 'nirooset-certificates-v1'

const DEMO_PANELS = [
  { id: 1, name: 'Rooftop cluster A', productionWh: 12_400 },
  { id: 2, name: 'Field array B', productionWh: 28_600 },
  { id: 3, name: 'Carport array C', productionWh: 7_900 },
]

function shortAddress(value) {
  if (!value) return '—'
  if (value.length <= 14) return value
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso ?? '—'
  }
}

export default function Certificates() {
  const { account, contracts } = useWeb3()
  const [certificates, setCertificates] = usePersistentState(STORAGE_KEY, [])

  const [panelSource, setPanelSource] = useState('demo')
  const [panelId, setPanelId] = useState(String(DEMO_PANELS[0].id))
  const [productionWh, setProductionWh] = useState(String(DEMO_PANELS[0].productionWh))
  const [owner, setOwner] = useState(account || 'demo-owner')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')
  const [transferTargets, setTransferTargets] = useState({})

  const [livePanels, setLivePanels] = useState([])
  const [loadingPanels, setLoadingPanels] = useState(false)

  useEffect(() => {
    ensureSequenceAtLeast(certificates)
  }, [certificates])

  useEffect(() => {
    if (account) setOwner(account)
  }, [account])

  // Live panel list when the registry contract is available.
  useEffect(() => {
    let cancelled = false
    if (!contracts?.panelRegistry) {
      setLivePanels([])
      return undefined
    }
    setLoadingPanels(true)
    ;(async () => {
      try {
        const ids = await contracts.panelRegistry.getRegisteredPanels()
        const records = await Promise.all(
          (ids ?? []).map((id) =>
            contracts.panelRegistry
              .getPanelRecord(id)
              .then((r) => ({ id: Number(id), productionWh: Number(r.totalEnergyProduced ?? 0) }))
              .catch(() => null)
          )
        )
        if (!cancelled) setLivePanels(records.filter(Boolean))
      } catch (e) {
        console.error('Certificates.loadPanels:', e)
        if (!cancelled) setLivePanels([])
      } finally {
        if (!cancelled) setLoadingPanels(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [contracts?.panelRegistry])

  const panels = panelSource === 'live' && livePanels.length > 0 ? livePanels : DEMO_PANELS
  const isLivePanels = panelSource === 'live' && livePanels.length > 0

  const stats = useMemo(() => summarize(certificates), [certificates])
  const panelRows = useMemo(() => byPanel(certificates), [certificates])
  const visible = useMemo(
    () => (filter === 'all' ? certificates : certificates.filter((c) => c.status === filter)),
    [certificates, filter]
  )

  const handleIssue = () => {
    setNotice('')
    const wh = Number(productionWh)
    if (!Number.isFinite(wh) || wh < KWH_PER_CERTIFICATE) {
      setNotice(`Production must be at least ${KWH_PER_CERTIFICATE} Wh to mint one certificate.`)
      return
    }
    const { issued, remainderWh } = issue({
      panelId: Number(panelId),
      productionWh: wh,
      owner,
    })
    if (issued.length === 0) {
      setNotice('No certificate could be issued for this production figure.')
      return
    }
    setCertificates((prev) => [...issued, ...prev])
    setNotice(
      `Issued ${issued.length} certificate${issued.length === 1 ? '' : 's'} for panel ${panelId}. ` +
        `Remainder ${Math.round(remainderWh)} Wh is carried forward, not minted.`
    )
  }

  const handleTransfer = (certificate) => {
    const to = (transferTargets[certificate.id] ?? '').trim()
    if (!to) {
      setNotice('Enter a recipient before transferring.')
      return
    }
    setCertificates((prev) => transfer(prev, certificate.id, to))
    setTransferTargets((prev) => ({ ...prev, [certificate.id]: '' }))
    setNotice(`Certificate ${certificate.serial} transferred to ${shortAddress(to)}.`)
  }

  const handleRetire = (certificate) => {
    setCertificates((prev) => retire(prev, certificate.id, owner))
    setNotice(`Certificate ${certificate.serial} retired — it can no longer be transferred.`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Leaf className="w-6 h-6 text-energy-green" />
            Renewable Certificates
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Issue 1 MWh certificates from measured production, transfer ownership, retire claims.
          </p>
        </div>
        <span className="text-xs px-2 py-1 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-400">
          Simulated ledger — stored in this browser
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="metric-card">
          <p className="text-xs text-slate-400">Certificates issued</p>
          <p className="text-2xl font-bold text-white mt-1">{stats.total}</p>
          <p className="text-[11px] text-slate-500">1 MWh each</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Active</p>
          <p className="text-2xl font-bold text-energy-green mt-1">{stats.activeMWh} MWh</p>
          <p className="text-[11px] text-slate-500">{stats.active} certificates circulating</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Retired</p>
          <p className="text-2xl font-bold text-slate-200 mt-1">{stats.retiredMWh} MWh</p>
          <p className="text-[11px] text-slate-500">{stats.retired} claims consumed</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-slate-400">Panels with issuance</p>
          <p className="text-2xl font-bold text-energy-blue mt-1">{panelRows.length}</p>
          <p className="text-[11px] text-slate-500">across all certificates</p>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-energy-blue/40 bg-energy-blue/10 px-4 py-3 text-sm text-slate-200 flex items-start gap-2">
          <BadgeCheck className="w-4 h-4 mt-0.5 text-energy-blue shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Issue form */}
        <div className="card space-y-4">
          <h2 className="text-sm font-semibold text-slate-200">Issue from production</h2>

          <label className="block text-xs text-slate-400">
            Panel source
            <select
              value={panelSource}
              onChange={(e) => setPanelSource(e.target.value)}
              className="input-field w-full mt-1 text-sm"
            >
              <option value="demo">Demo panels</option>
              <option value="live" disabled={livePanels.length === 0}>
                {livePanels.length === 0 ? 'Panel registry (not deployed)' : 'Panel registry (live)'}
              </option>
            </select>
          </label>

          <label className="block text-xs text-slate-400">
            Panel
            <select
              value={panelId}
              onChange={(e) => {
                setPanelId(e.target.value)
                const selected = panels.find((p) => String(p.id) === e.target.value)
                if (selected) setProductionWh(String(selected.productionWh ?? ''))
              }}
              className="input-field w-full mt-1 text-sm"
            >
              {panels.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} {p.name ? `— ${p.name}` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-slate-400">
            Measured production (Wh)
            <input
              type="number"
              min={KWH_PER_CERTIFICATE}
              step="100"
              value={productionWh}
              onChange={(e) => setProductionWh(e.target.value)}
              className="input-field w-full mt-1 text-sm"
              dir="ltr"
            />
          </label>

          <label className="block text-xs text-slate-400">
            Owner
            <input
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="input-field w-full mt-1 text-sm font-mono"
              dir="ltr"
            />
          </label>

          <p className="text-[11px] text-slate-500">
            {isLivePanels
              ? 'Production values come from PanelRegistry.totalEnergyProduced.'
              : 'Demo production values — connect to a deployed registry to use measured data.'}{' '}
            Whole megawatt-hours only; remaining watt-hours are carried forward.
          </p>

          <button
            type="button"
            onClick={handleIssue}
            disabled={loadingPanels}
            className="btn-primary w-full flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Issue certificates
          </button>
        </div>

        {/* Certificate table */}
        <div className="card p-0 lg:col-span-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-200">Certificate ledger</h2>
            <div className="flex gap-1 text-xs">
              {['all', 'active', 'retired'].map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-2 py-1 rounded ${
                    filter === id ? 'bg-energy-green text-white' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {id === 'all' ? 'All' : id === 'active' ? 'Active' : 'Retired'}
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              No certificates yet. Issue the first one from a panel&apos;s measured production.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 border-b border-slate-700">
                    <th className="px-4 py-2 text-left font-normal">Serial</th>
                    <th className="px-4 py-2 text-left font-normal">Panel</th>
                    <th className="px-4 py-2 text-left font-normal">Owner</th>
                    <th className="px-4 py-2 text-left font-normal">Status</th>
                    <th className="px-4 py-2 text-right font-normal">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((certificate) => (
                    <tr key={certificate.id} className="border-b border-slate-700/50 align-top">
                      <td className="px-4 py-3 font-mono text-xs text-slate-200" dir="ltr">
                        {certificate.serial}
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {formatDateTime(certificate.issuedAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-300">#{certificate.panelId}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300" dir="ltr">
                        {shortAddress(certificate.owner)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full border ${
                            certificate.status === 'active'
                              ? 'border-energy-green/40 text-energy-green'
                              : 'border-slate-600 text-slate-400'
                          }`}
                        >
                          {certificate.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {certificate.status === 'active' ? (
                          <div className="flex flex-col items-end gap-1">
                            <div className="flex gap-1">
                              <input
                                value={transferTargets[certificate.id] ?? ''}
                                onChange={(e) =>
                                  setTransferTargets((prev) => ({
                                    ...prev,
                                    [certificate.id]: e.target.value,
                                  }))
                                }
                                placeholder="recipient"
                                className="input-field w-32 text-xs py-1 font-mono"
                                dir="ltr"
                                aria-label={`Recipient for ${certificate.serial}`}
                              />
                              <button
                                type="button"
                                onClick={() => handleTransfer(certificate)}
                                className="p-1.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200"
                                title="Transfer"
                                aria-label={`Transfer ${certificate.serial}`}
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRetire(certificate)}
                                className="p-1.5 rounded bg-slate-700 hover:bg-red-500/30 text-slate-200"
                                title="Retire"
                                aria-label={`Retire ${certificate.serial}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-right text-[11px] text-slate-500">
                            retired {formatDateTime(certificate.retiredAt)}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {panelRows.length > 0 && (
        <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-700">
            <h2 className="text-sm font-semibold text-slate-200">Issuance by panel</h2>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-700">
                <th className="px-4 py-2 text-left font-normal">Panel</th>
                <th className="px-4 py-2 text-right font-normal">Issued (MWh)</th>
                <th className="px-4 py-2 text-right font-normal">Active (MWh)</th>
                <th className="px-4 py-2 text-right font-normal">Retired (MWh)</th>
                <th className="px-4 py-2 text-right font-normal">Certificates</th>
              </tr>
            </thead>
            <tbody>
              {panelRows.map((row) => (
                <tr key={row.panelId} className="border-b border-slate-700/50">
                  <td className="px-4 py-2 text-slate-300">#{row.panelId}</td>
                  <td className="px-4 py-2 text-right font-mono text-slate-200">{row.issuedMWh}</td>
                  <td className="px-4 py-2 text-right font-mono text-energy-green">{row.activeMWh}</td>
                  <td className="px-4 py-2 text-right font-mono text-slate-400">{row.retiredMWh}</td>
                  <td className="px-4 py-2 text-right text-slate-300">{row.certificates}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
