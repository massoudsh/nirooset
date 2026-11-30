# Competitor analysis & feature roadmap

Research date: 2026-11-25. This document records which platforms نیروست is
benchmarked against, what they do well, and which five capabilities were added
to the app as a result.

## Scope

نیروست is a blockchain energy protocol: batch auctions per time slot, oracle
attested production, stake-backed penalties, and on-chain settlement. The
comparison therefore focuses on platforms that either trade energy, certify it,
or coordinate flexibility — not generic exchanges.

## Iranian platforms

| Platform | What it is | Notable capabilities |
|---|---|---|
| **Iran Energy Exchange (IEE / بورس انرژی ایران)** | Regulated exchange for electricity, energy carriers and energy-backed securities | Order-book trading with price/time priority, hourly packages, auction-based price discovery, clearing and settlement, parallel forward contracts (سلف موازی) with 100% prepayment |
| **IEE green board (تابلوی برق سبز)** | Dedicated board for renewable electricity | Renewable supply/demand matching, renewable certificates (گواهی برق تجدیدپذیر), virtual power plant aggregation rules |
| **SATBA (ساتبا)** | Renewable energy & energy efficiency organisation | Renewable production data, guaranteed purchase frameworks, energy-saving certificates (گواهی صرفه‌جویی انرژی) usable as tradable financial instruments |
| **Broker trading terminals (e.g. Seavolex, Mofid EasyTrader)** | Retail/professional access to IEE | Real-time order entry, market depth, portfolio and position views, trade history |

Sources: [Iran Energy Exchange overview](https://hormuz.group/companies/iran-energy-exchange),
[IEE mechanics](https://learning.emofid.com/introduction-to-the-energy-exchange/),
[broker energy desk](https://seavolex.ir/energypage),
[green certificates on the exchange](https://donya-e-eqtesad.com/%D8%A8%D8%AE%D8%B4-%D8%A8%D9%88%D8%B1%D8%B3-%DA%A9%D8%A7%D9%84%D8%A7-13/4228013-%DA%AF%D9%88%D8%A7%D9%87%DB%8C-%D8%B3%D8%A8%D8%B2-%D8%A8%D9%87-%D8%AA%D8%A7%D8%A8%D9%84%D9%88%DB%8C-%D8%A8%D9%88%D8%B1%D8%B3-%D8%B1%D8%B3%DB%8C%D8%AF),
[VPP aggregation rules](https://horinex.ir/%D8%AF%D8%B3%D8%AA%D9%88%D8%B1%D8%A7%D9%84%D8%B9%D9%85%D9%84-%D8%B9%D8%B1%D8%B6%D9%87-%D9%88-%D8%AA%D8%A8%D8%A7%D8%AF%D9%84-%D8%A8%D8%B1%D9%82-%D8%AA%D8%AC%D8%AF%DB%8C%D8%AF%D9%BE%D8%B0%DB%8C%D8%B1),
[SATBA](https://www.satba.gov.ir/).

## International platforms

| Platform | What it is | Notable capabilities |
|---|---|---|
| **Powerledger (xGrid)** | P2P energy trading and traceability infrastructure | Real-time local pricing, peer matching, energy traceability records per kWh (origin, timestamp, counterparty), battery/storage participation, environmental commodity registry |
| **Energy Web** | Open-source energy blockchain stack | Verifiable renewable certificate registry, book-and-claim, self-sovereign credentials for assets and market participants |
| **Octopus Energy / Kraken (KrakenFlex)** | Utility customer platform + flexibility engine | Tariff and billing transparency, device scheduling (EVs, batteries, heat pumps), automated demand shifting, customer-facing usage insight |
| **Voltus** | Virtual power plant / demand response operator | Flexibility events with dispatch windows, participant enrollment, measured delivery, performance settlement and payouts |
| **Xpansiv / I-REC registry** | Environmental commodity market infrastructure | Certificate issuance, transfer and redemption with serial-numbered audit trails |

Sources: [Powerledger offerings](https://powerledger.io/offerings),
[Powerledger xGrid features](https://powerledger.io/platform-features/xgrid),
[Energy Web vs Powerledger vs Xpansiv](https://www.fluidrwa.com/blog/energy-web-vs-powerledger-vs-xpansiv-renewable-energy-certificates),
[Kraken platform](https://www.kraken.tech/press-releases/schneider-electric-and-kraken-partner-to-boost-grid-flexibility),
[KrakenFlex explained](https://pefconsultingpartners.co.uk/news/krakenflex-explained/),
[Voltus](https://www.voltus.co/press/voltus-octopus-energy-launch-partnership).

## Gap analysis

| Capability | IEE | Powerledger | Energy Web | Kraken | Voltus | نیروست before | نیروست now |
|---|---|---|---|---|---|---|---|
| Order-book depth & price analytics | ✅ | ✅ | – | – | – | Partial (order table only) | ✅ Trading Terminal |
| Renewable certificate registry with serials & retirement | ✅ | ✅ | ✅ | – | – | ❌ | ✅ Certificates view |
| Flexibility / demand-response events with settlement | ✅ (VPP board) | ✅ (batteries) | – | ✅ | ✅ | ❌ | ✅ Flexibility view |
| Settlement audit trail & data export | ✅ | ✅ | – | ✅ | ✅ | Partial (status list only) | ✅ Settlement view |
| Forecasting, fair-price suggestion, anomaly alerts | – | ✅ (pricing) | – | ✅ | – | Built but unreachable | ✅ Market Intelligence in nav |

## The five features added

1. **Trading Terminal — market depth & price analytics.**
   Cumulative bid/ask depth ladder, spread, mid price, order-book imbalance,
   VWAP and clearing-price statistics. Inspired by IEE broker terminals and
   Powerledger's real-time local pricing. Reads `getOrderBook` / `getAuction`
   live, falls back to demo depth.

2. **Renewable Certificates — issuance, transfer, retirement.**
   Serial-numbered certificates (`REC-YYYY-NNNNNN`) issued against panel
   production, with an owner, a transfer history and permanent retirement.
   Inspired by Powerledger traceability, Energy Web / I-REC registries and the
   IEE green board. Tracks MWh issued, transferred and retired per panel.

3. **Flexibility & Storage — VPP events.**
   Demand-reduction events with dispatch windows, per-asset pledges, simulated
   dispatch, measured delivery and payout settlement. Storage assets (batteries)
   expose deliverable capacity from state of charge. Inspired by Voltus, Kraken
   Flex and the IEE virtual power plant rules.

4. **Settlement — audit trail, calculation transparency and CSV export.**
   Every settlement now exposes its business steps (validation → calculation →
   approval → on-chain settlement), the exact input/result lines, and a
   one-click CSV export of the filtered records. Inspired by IEE clearing and
   Kraken's bill transparency.

5. **Market Intelligence — forecasting and anomaly detection, now reachable.**
   The existing heuristics (supply/demand forecast, recency-weighted fair price,
   z-score production anomalies) were implemented but not linked in navigation.
   They are now a first-class view with a confidence band, a per-panel anomaly
   selection, a countdown to the next auction and a shortcut to trade at the
   suggested price. Inspired by Gridmatic/Kraken-style analytics.

## Data honesty

Features 1, 4 and 5 read live contracts when a wallet is connected and fall back
to clearly labelled demo data otherwise. Features 2 and 3 are **off-chain demo
ledgers**: certificates and flexibility events are stored in the browser, not on
chain. The UI shows a "simulated ledger" badge and the values are never presented
as on-chain state. Moving them on-chain requires new contracts (`CertificateRegistry`,
`FlexibilityMarket`), which is out of scope for this change and listed as a
follow-up below.

## Follow-ups (not implemented)

- `CertificateRegistry.sol` + `FlexibilityMarket.sol` with the same interfaces
  the UI already consumes.
- Signed oracle attestations attached to certificate issuance (Energy Web style).
- Settlement export to Excel with formatting (CSV only today).
- Multi-asset optimization of pledges across events (currently first-come).
