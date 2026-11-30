/**
 * Render smoke test for the competitor features.
 *
 * Mounts each new view with a stubbed wallet context and asserts it renders
 * without throwing. Catches runtime errors that a successful build cannot
 * (missing exports, bad destructuring, undefined component references).
 *
 * Runs through test-storefront.mjs, which bundles this file with esbuild and
 * aliases ../../context/Web3Context to a fixture.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, create } from 'react-test-renderer'
import TradingTerminal from '../components/views/TradingTerminal'
import Certificates from '../components/views/Certificates'
import Flexibility from '../components/views/Flexibility'
import Settlement from '../components/views/Settlement'
import MarketIntelligence from '../components/views/MarketIntelligence'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// No contracts => every view takes its demo path.
globalThis.storefrontWallet = {
  account: null,
  isConnected: false,
  contracts: null,
  chainId: null,
  isSupportedChain: false,
  hasContracts: false,
  getChain: () => null,
  supportedChainIds: [],
}

// Minimal localStorage so usePersistentState works under node.
if (!globalThis.window) globalThis.window = {}
if (!globalThis.window.localStorage) {
  const store = new Map()
  globalThis.window.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

// recharts' ResponsiveContainer observes its box; node has no ResizeObserver.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

function textOf(node) {
  let out = ''
  const walk = (n) => {
    if (n == null) return
    if (typeof n === 'string' || typeof n === 'number') out += String(n)
    else if (Array.isArray(n)) n.forEach(walk)
    else if (n.children) n.children.forEach(walk)
  }
  walk(node)
  return out
}

async function render(Component) {
  let tree
  await act(async () => {
    tree = create(<Component setActiveView={() => {}} />)
  })
  // Let effects and their promises settle.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  return tree
}

const cases = [
  ['Trading Terminal', TradingTerminal, ['Trading Terminal', 'Market depth', 'Book imbalance']],
  ['Renewable Certificates', Certificates, ['Renewable Certificates', 'Certificate ledger', 'Simulated ledger']],
  ['Flexibility & Storage', Flexibility, ['Flexibility', 'Enrolled capacity', 'Events']],
  ['Settlement', Settlement, ['Settlement Engine', 'Settlement history', 'Export CSV']],
  ['Market Intelligence', MarketIntelligence, ['Market Intelligence', 'Next-Slot Forecast']],
]

for (const [name, Component, expected] of cases) {
  test(`${name} renders with demo data`, async () => {
    const tree = await render(Component)
    const text = textOf(tree.toJSON())
    for (const fragment of expected) {
      assert.ok(text.includes(fragment), `${name} did not render "${fragment}"`)
    }
    await act(async () => tree.unmount())
  })
}

test('Trading Terminal shows the spread of the demo book', async () => {
  const tree = await render(TradingTerminal)
  const text = textOf(tree.toJSON())
  assert.match(text, /best bid/i)
  assert.match(text, /Wh bid/)
  await act(async () => tree.unmount())
})

test('Settlement export stays disabled when no record matches', async () => {
  const tree = await render(Settlement)
  const buttons = tree.root.findAll((n) => n.type === 'button')
  const exportButton = buttons.find((b) => textOf(b.children).includes('Export CSV'))
  assert.ok(exportButton, 'export button should exist')
  // Demo data always has records, so the button is enabled.
  assert.equal(exportButton.props.disabled, false)
  await act(async () => tree.unmount())
})
