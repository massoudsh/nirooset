import { createRequire } from 'node:module'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const root = fileURLToPath(new URL('.', import.meta.url))
const temporary = await mkdtemp(join(root, '.storefront-test-'))

/**
 * recharts' ResponsiveContainer measures its host element with
 * getBoundingClientRect, which react-test-renderer cannot provide (no host
 * nodes). The render tests therefore swap recharts for a render-through stub;
 * the production bundle is untouched.
 */
const RECHARTS_STUB = `
import React from 'react';
const passthrough = (name) => {
  const C = ({ children }) => React.createElement('div', { 'data-stub': name }, children);
  C.displayName = name;
  return C;
};
export const ResponsiveContainer = passthrough('ResponsiveContainer');
export const AreaChart = passthrough('AreaChart');
export const LineChart = passthrough('LineChart');
export const BarChart = passthrough('BarChart');
export const Area = passthrough('Area');
export const Line = passthrough('Line');
export const Bar = passthrough('Bar');
export const XAxis = passthrough('XAxis');
export const YAxis = passthrough('YAxis');
export const CartesianGrid = passthrough('CartesianGrid');
export const Tooltip = passthrough('Tooltip');
export const Legend = passthrough('Legend');
`

try {
  // Both suites must register in a single module graph, otherwise node:test
  // finalises after the first import and never sees the second file's tests.
  const entry = join(temporary, 'entry.jsx')
  await writeFile(
    entry,
    [
      "import '../src/components/storefront.test.jsx'",
      "import '../src/components/featureViews.test.jsx'",
    ].join('\n')
  )

  const outfile = join(temporary, 'tests.mjs')
  await build({
    absWorkingDir: root,
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    packages: 'external',
    nodePaths: require.resolve.paths('react'),
    define: { 'process.env.NODE_ENV': '"test"' },
    plugins: [
      {
        name: 'wallet-fixture',
        setup(build) {
          build.onResolve({ filter: /context\/Web3Context$/ }, () => ({ path: 'wallet', namespace: 'fixture' }))
          build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const useWeb3 = () => globalThis.storefrontWallet' }))
        },
      },
      {
        name: 'recharts-stub',
        setup(build) {
          build.onResolve({ filter: /^recharts$/ }, () => ({ path: 'recharts', namespace: 'charts' }))
          build.onLoad({ filter: /.*/, namespace: 'charts' }, () => ({
            contents: RECHARTS_STUB,
            loader: 'jsx',
            resolveDir: root,
          }))
        },
      },
    ],
  })

  await import(pathToFileURL(outfile).href)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
