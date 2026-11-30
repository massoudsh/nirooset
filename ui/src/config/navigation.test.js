import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const uiRoot = join(here, '..', '..')
const read = (p) => readFileSync(join(uiRoot, p), 'utf8')

const NAV_ITEMS = [
  'dashboard',
  'terminal',
  'market',
  'intelligence',
  'panels',
  'certificates',
  'flexibility',
  'utilities',
  'wallet',
  'settlement',
  'staking',
  'governance',
  'activity',
  'settings',
]

test('every sidebar entry has a route in the dashboard router', () => {
  const sidebar = read('src/components/Sidebar.jsx')
  const router = read('src/components/Dashboard.jsx')

  for (const id of NAV_ITEMS) {
    assert.ok(sidebar.includes(`id: '${id}'`), `sidebar is missing "${id}"`)
    assert.ok(router.includes(`case '${id}':`), `router is missing "${id}"`)
  }
})

test('every view file referenced by the router exists', () => {
  const router = read('src/components/Dashboard.jsx')
  const imports = [...router.matchAll(/import\s+(\w+)\s+from\s+'\.\/views\/(\w+)'/g)]
  assert.ok(imports.length >= 14, 'expected all views to be imported')
  for (const [, , file] of imports) {
    assert.ok(existsSync(join(uiRoot, 'src', 'components', 'views', `${file}.jsx`)), `${file}.jsx missing`)
  }
})

test('every view module import resolves on disk', () => {
  const router = read('src/components/Dashboard.jsx')
  const views = [...router.matchAll(/views\/(\w+)'/g)].map((m) => m[1])
  for (const view of views) {
    const source = read(`src/components/views/${view}.jsx`)
    for (const [, mod] of source.matchAll(/from '(?:\.\.\/)+lib\/([\w]+)'/g)) {
      assert.ok(existsSync(join(uiRoot, 'src', 'lib', `${mod}.js`)), `${view} imports missing lib/${mod}.js`)
    }
  }
})

test('competitor features are reachable from navigation', () => {
  const sidebar = read('src/components/Sidebar.jsx')
  const labels = ['Trading Terminal', 'Renewable Certificates', 'Flexibility', 'Market Intelligence', 'Settlement']
  for (const label of labels) {
    assert.ok(sidebar.includes(label), `navigation is missing "${label}"`)
  }
})
