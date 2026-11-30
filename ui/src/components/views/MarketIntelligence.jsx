/**
 * MarketIntelligence.jsx — Market Intelligence view
 *
 * Feature: Energy Exchange & Settlement Infrastructure — AI/analytics layer
 * See docs/MARKET_INTELLIGENCE_DESIGN.md and docs/COMPETITORS.md (feature #5).
 *
 * Off-chain, read-only heuristics computed over recent EnergyOracle /
 * EnergyMarket history:
 *   - Next-slot supply/demand forecast with a confidence band
 *   - Recency-weighted "suggested fair price" banner
 *   - Production anomaly alerts (statistical outliers per panel)
 *   - Countdown to the auction close and a shortcut to trade the suggestion
 *
 * Mirrors the EnergyMarket.jsx pattern: live contract reads when available,
 * representative mock data in demo mode.
 */

import { useState, useEffect, useCallback } from 'react';
import { ethers } from 'ethers';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useWeb3 } from '../../context/Web3Context';
import { formatDuration } from '../../lib/marketDepth';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SLOT_DURATION = 3600; // 1 hour in seconds
const LOOKBACK_SLOTS = 12;
const MAX_LIVE_PANELS = 5;

function currentSlot() {
  return Math.floor(Date.now() / 1000 / SLOT_DURATION) * SLOT_DURATION;
}

// ---------------------------------------------------------------------------
// Pure heuristics (display-oriented: operate on plain numbers, not bigint —
// mirrors sdk/src/index.ts's computeForecast / computeAnomalies /
// computeWeightedPrice, kept independent since the UI doesn't depend on the
// SDK package)
// ---------------------------------------------------------------------------

function computeForecast(history) {
  const n = history.length;
  if (n === 0) return { predicted: 0, confidence: 0, band: 0 };
  if (n === 1) return { predicted: history[0], confidence: 0.3, band: 0 };

  const avg = (arr) => (arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length);
  const mid = Math.floor(n / 2);
  const firstAvg = avg(history.slice(0, mid));
  const secondAvg = avg(history.slice(mid));
  const trend = secondAvg - firstAvg;

  const predicted = Math.max(0, secondAvg + trend);

  const overallUp = trend >= 0;
  let consistent = 0;
  for (let i = 1; i < n; i++) {
    const stepUp = history[i] >= history[i - 1];
    if (stepUp === overallUp) consistent++;
  }
  const confidence = Math.round((consistent / (n - 1)) * 100) / 100;

  // 80% band from the sample standard deviation (±1.28σ).
  const mean = avg(history);
  const variance = history.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const band = Math.sqrt(variance) * 1.28;

  return { predicted, confidence, band };
}

function computeAnomalies(values, zThreshold = 2) {
  if (values.length < 3) return [];
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const std = Math.sqrt(variance);
  if (std === 0) return [];

  const points = [];
  values.forEach((v, index) => {
    const zScore = (v - mean) / std;
    if (Math.abs(zScore) > zThreshold) {
      points.push({ index, zScore: Math.round(zScore * 100) / 100 });
    }
  });
  return points;
}

function computeWeightedPrice(prices) {
  if (prices.length === 0) return 0;
  let weightedSum = 0;
  let totalWeight = 0;
  prices.forEach((p, i) => {
    const weight = i + 1;
    weightedSum += p * weight;
    totalWeight += weight;
  });
  return weightedSum / totalWeight;
}

function severityFromZ(zScore) {
  const abs = Math.abs(zScore);
  if (abs >= 3.5) return 'high';
  if (abs >= 2.5) return 'medium';
  return 'low';
}

// ---------------------------------------------------------------------------
// Mock data for demo / no-contract mode
// ---------------------------------------------------------------------------

const MOCK_SUPPLY_HISTORY = [420, 460, 505, 480, 530, 560, 540, 590, 610, 580, 630, 660];
const MOCK_DEMAND_HISTORY = [400, 430, 470, 500, 520, 510, 540, 560, 550, 590, 600, 620];
const MOCK_PRICE_HISTORY  = [0.0110, 0.0112, 0.0115, 0.0113, 0.0118, 0.0121, 0.0119, 0.0124];
const MOCK_PANEL_PRODUCTION = [102, 98, 105, 101, 99, 340, 103, 100]; // index 5 is an injected anomaly

const MOCK_PANEL_SERIES = {
  1: MOCK_PANEL_PRODUCTION,
  2: [210, 205, 212, 208, 215, 60, 214, 219], // index 5: output collapse
  3: [88, 90, 91, 89, 92, 90, 93, 91],
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ConfidenceBadge({ confidence }) {
  const pct = Math.round(confidence * 100);
  const color =
    confidence >= 0.7 ? 'text-energy-green' : confidence >= 0.4 ? 'text-yellow-400' : 'text-red-400';
  return <span className={`font-mono ${color}`}>{pct}% confidence</span>;
}

function SeverityBadge({ severity }) {
  const styles = {
    high:   'bg-red-500/20 text-red-400 border-red-500/40',
    medium: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40',
    low:    'bg-slate-500/20 text-slate-300 border-slate-500/40',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${styles[severity]}`}>
      {severity}
    </span>
  );
}

function ForecastCard({ forecast }) {
  if (!forecast) return null;
  const gap = forecast.predictedSupply - forecast.predictedDemand;
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">Next-Slot Forecast</h2>
        <ConfidenceBadge confidence={forecast.confidence} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Predicted Supply</p>
          <p className="text-2xl font-bold text-energy-green">{Math.round(forecast.predictedSupply)} Wh</p>
          <p className="text-[11px] text-slate-500 font-mono">
            ±{Math.round(forecast.supplyBand ?? 0)} Wh (80% band)
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Predicted Demand</p>
          <p className="text-2xl font-bold text-blue-400">{Math.round(forecast.predictedDemand)} Wh</p>
          <p className="text-[11px] text-slate-500 font-mono">
            ±{Math.round(forecast.demandBand ?? 0)} Wh (80% band)
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400 uppercase tracking-wider">Supply − Demand</p>
          <p className={`text-2xl font-bold ${gap >= 0 ? 'text-energy-green' : 'text-red-400'}`}>
            {gap >= 0 ? '+' : ''}{Math.round(gap)} Wh
          </p>
          <p className="text-[11px] text-slate-500">
            {gap >= 0 ? 'surplus — expect softer prices' : 'deficit — expect firmer prices'}
          </p>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Based on the last {LOOKBACK_SLOTS} hourly slots — trend extrapolation, not a guarantee.
      </p>
    </div>
  );
}

function HistoryChart({ history }) {
  if (!history || history.length === 0) return null;
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 p-4">
      <h3 className="text-sm font-semibold text-white mb-3">Supply vs demand history</h3>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="miSupply" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.5} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="miDemand" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.5} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="slot" tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
            <Tooltip
              contentStyle={{ background: '#1e293b', border: '1px solid #334155', fontSize: 12 }}
            />
            <Area type="monotone" dataKey="supply" stroke="#10b981" fill="url(#miSupply)" name="Supply (Wh)" />
            <Area type="monotone" dataKey="demand" stroke="#3b82f6" fill="url(#miDemand)" name="Demand (Wh)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function PriceSuggestionBanner({ suggestion, onTrade, countdown }) {
  if (!suggestion) return null;
  return (
    <div className="rounded-xl border border-blue-500/40 bg-blue-500/10 p-4 flex flex-wrap items-center gap-3">
      <div className="text-3xl">🎯</div>
      <div className="flex-1 min-w-[12rem]">
        <p className="text-xs text-slate-400 uppercase tracking-wider">Suggested Fair Price</p>
        <p className="text-2xl font-bold text-blue-400">{suggestion.price.toFixed(4)} GRID</p>
        <p className="text-xs text-slate-400">{suggestion.basis}</p>
      </div>
      <div className="text-right">
        <p className="text-[11px] text-slate-400">Auction closes in</p>
        <p className="font-mono text-slate-200">
          {countdown && countdown.open ? formatDuration(countdown.seconds) : 'closed'}
        </p>
        {onTrade && (
          <button
            type="button"
            onClick={() => onTrade(suggestion.price)}
            className="mt-1 btn-secondary text-xs py-1 px-2"
          >
            Open trading terminal
          </button>
        )}
      </div>
    </div>
  );
}

function AnomalyList({ anomalies, panelSelector, selectedPanel, onSelectPanel }) {
  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
      <div className="px-4 py-3 bg-slate-700/50 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">Production Anomalies</h3>
        {panelSelector.length > 0 && (
          <select
            value={selectedPanel}
            onChange={(e) => onSelectPanel(e.target.value)}
            aria-label="Panel to analyse"
            className="input-field text-xs py-1"
          >
            <option value="all">All panels (aggregate)</option>
            {panelSelector.map((id) => (
              <option key={id} value={id}>Panel #{id}</option>
            ))}
          </select>
        )}
      </div>
      {anomalies.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500">No anomalies detected in the sampled window.</p>
      ) : (
        <ul className="divide-y divide-slate-700/50">
          {anomalies.map((a, i) => (
            <li key={i} className="px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-slate-200">Panel #{a.panelId} — slot #{a.index}</p>
                <p className="text-xs text-slate-500">{a.message}</p>
              </div>
              <SeverityBadge severity={a.severity} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function MarketIntelligence({ setActiveView }) {
  const { contracts } = useWeb3();

  const [forecast, setForecast]     = useState(null);
  const [priceSuggestion, setPriceSuggestion] = useState(null);
  const [anomalies, setAnomalies]   = useState([]);
  const [history, setHistory]       = useState([]);
  const [panelOptions, setPanelOptions] = useState([]);
  const [selectedPanel, setSelectedPanel] = useState('all');
  const [countdown, setCountdown]   = useState(null);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const isLive = Boolean(contracts?.energyOracle && contracts?.energyMarket);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const nowSlot = currentSlot();
      const slots = Array.from(
        { length: LOOKBACK_SLOTS },
        (_, i) => nowSlot - (LOOKBACK_SLOTS - 1 - i) * SLOT_DURATION
      );

      let supplyHistory = MOCK_SUPPLY_HISTORY;
      let demandHistory = MOCK_DEMAND_HISTORY;
      let clearedPrices = MOCK_PRICE_HISTORY;
      let panelSeries = MOCK_PANEL_SERIES;
      let panels = Object.keys(MOCK_PANEL_SERIES).map(Number);
      let auctionEnd = nowSlot + SLOT_DURATION;

      if (isLive) {
        supplyHistory = [];
        demandHistory = [];
        clearedPrices = [];
        panelSeries = {};

        for (const slot of slots) {
          const [production, auction] = await Promise.all([
            contracts.energyOracle.getTotalProductionInSlot(slot),
            contracts.energyMarket.getAuction(slot),
          ]);
          supplyHistory.push(Number(production));
          demandHistory.push(Number(auction.totalBidQuantity));
          if (auction.isCleared && auction.clearingPrice > 0n) {
            clearedPrices.push(parseFloat(ethers.formatEther(auction.clearingPrice)));
          }
          if (slot === nowSlot) auctionEnd = Number(auction.endTime ?? nowSlot + SLOT_DURATION);
        }

        // Per-panel history, capped so the view stays responsive.
        if (contracts.panelRegistry) {
          try {
            const ids = (await contracts.panelRegistry.getRegisteredPanels()).slice(0, MAX_LIVE_PANELS);
            panels = ids.map(Number);
            await Promise.all(
              panels.map(async (panelId) => {
                const reports = await Promise.all(
                  slots.map((slot) =>
                    contracts.energyOracle
                      .getProductionReport(panelId, slot)
                      .then((r) => Number(r.energyWh ?? 0))
                      .catch(() => 0)
                  )
                );
                panelSeries[panelId] = reports;
              })
            );
          } catch (e) {
            console.error('MarketIntelligence.panels:', e);
            panels = [];
          }
        }
      }

      const supplyForecast = computeForecast(supplyHistory);
      const demandForecast = computeForecast(demandHistory);
      setForecast({
        predictedSupply: supplyForecast.predicted,
        predictedDemand: demandForecast.predicted,
        supplyBand: supplyForecast.band,
        demandBand: demandForecast.band,
        confidence: Math.min(supplyForecast.confidence, demandForecast.confidence),
      });

      setHistory(
        slots.map((slot, i) => ({
          slot: `S-${i + 1}`,
          supply: supplyHistory[i] ?? 0,
          demand: demandHistory[i] ?? 0,
        }))
      );

      setPriceSuggestion({
        price: computeWeightedPrice(clearedPrices),
        basis: isLive
          ? clearedPrices.length > 0
            ? `Recency-weighted average of ${clearedPrices.length} recent cleared auction(s)`
            : 'No recent cleared auctions — insufficient data'
          : `Recency-weighted average of ${MOCK_PRICE_HISTORY.length} recent cleared auctions (demo data)`,
      });

      setPanelOptions(panels);
      setCountdown({
        seconds: Math.max(0, Math.floor(auctionEnd - Date.now() / 1000)),
        open: auctionEnd * 1000 > Date.now(),
      });

      const anomalySource =
        selectedPanel !== 'all' && panelSeries[selectedPanel]
          ? panelSeries[selectedPanel]
          : supplyHistory;
      const anomalyLabel = selectedPanel !== 'all' ? `Panel #${selectedPanel}` : 'Total slot';

      const anomalyPoints = computeAnomalies(anomalySource);
      setAnomalies(
        anomalyPoints.map((p) => ({
          panelId: selectedPanel !== 'all' ? selectedPanel : isLive ? '—' : 'aggregate',
          index: p.index,
          severity: severityFromZ(p.zScore),
          message: `${anomalyLabel} production of ${anomalySource[p.index]} Wh deviates ${Math.abs(
            p.zScore
          )}σ from baseline${isLive ? '' : ' (demo data)'}`,
        }))
      );
    } catch (e) {
      console.error('MarketIntelligence.refresh:', e);
      setError('Could not compute market intelligence. Check contract deployment.');
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [
    contracts?.energyOracle,
    contracts?.energyMarket,
    contracts?.panelRegistry,
    isLive,
    selectedPanel,
  ]);

  useEffect(() => {
    setLoading(true);
    refresh();
    const id = setInterval(refresh, 60_000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => {
      setCountdown((prev) =>
        prev ? { seconds: Math.max(0, prev.seconds - 1), open: prev.seconds - 1 > 0 } : prev
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Market Intelligence</h1>
          <p className="text-sm text-slate-400 mt-1">
            Heuristic supply/demand forecasting, price suggestion &amp; anomaly detection
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`text-xs px-2 py-1 rounded-full border ${
              isLive
                ? 'border-energy-green/40 bg-energy-green/10 text-energy-green'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
            }`}
          >
            {isLive ? 'Live contract data' : 'Demo data'}
          </span>
          <button
            onClick={refresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm text-slate-300 transition-colors"
          >
            <span className={refreshing ? 'animate-spin' : ''}>↻</span>
            Refresh
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {loading && !forecast ? (
        <p className="text-sm text-slate-500">Computing forecast…</p>
      ) : (
        <>
          <ForecastCard forecast={forecast} />
          <PriceSuggestionBanner
            suggestion={priceSuggestion}
            countdown={countdown}
            onTrade={setActiveView ? () => setActiveView('terminal') : null}
          />
          <HistoryChart history={history} />
          <AnomalyList
            anomalies={anomalies}
            panelSelector={panelOptions}
            selectedPanel={selectedPanel}
            onSelectPanel={setSelectedPanel}
          />
        </>
      )}
    </div>
  );
}
