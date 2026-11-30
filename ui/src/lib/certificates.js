/**
 * certificates.js — renewable energy certificate ledger (off-chain, demo).
 *
 * Models the parts every certificate registry shares: serial-numbered
 * issuance against measured production, ownership transfer with a history,
 * and permanent retirement so a certificate can never be double-counted.
 *
 * This is a browser-side ledger, not on-chain state. See docs/COMPETITORS.md.
 */

export const KWH_PER_CERTIFICATE = 1000 // 1 certificate = 1 MWh

let sequence = 0

/** Deterministic, human-readable serial: REC-2026-000123. */
export function buildSerial(year, serial) {
  return `REC-${year}-${String(serial).padStart(6, '0')}`
}

/** Advance the module sequence so generated serials stay unique in a session. */
export function nextSerial(year = new Date().getFullYear()) {
  sequence += 1
  return buildSerial(year, sequence)
}

export function resetSerialSequence() {
  sequence = 0
}

/**
 * Issue certificates from measured production.
 * Fractional surplus below one certificate is NOT rounded up — a registry must
 * never create certificates for energy that was not produced.
 */
export function issue({ panelId, productionWh, owner, issueDate = new Date() }) {
  const wh = Number(productionWh)
  if (!Number.isFinite(wh) || wh < KWH_PER_CERTIFICATE) {
    return { issued: [], remainderWh: Number.isFinite(wh) ? Math.max(0, wh) : 0 }
  }
  const count = Math.floor(wh / KWH_PER_CERTIFICATE)
  const year = new Date(issueDate).getFullYear()
  const issued = []
  for (let i = 0; i < count; i++) {
    const n = ++sequence
    issued.push({
      id: `cert-${year}-${n}`,
      serial: buildSerial(year, n),
      panelId,
      owner,
      energyMWh: 1,
      status: 'active',
      issuedAt: new Date(issueDate).toISOString(),
      history: [{ action: 'issued', to: owner, at: new Date(issueDate).toISOString() }],
    })
  }
  return { issued, remainderWh: wh - count * KWH_PER_CERTIFICATE }
}

/**
 * Keep the session sequence ahead of any serials already in storage, so a
 * reload never reissues an existing serial number.
 */
export function ensureSequenceAtLeast(certificates) {
  for (const c of certificates ?? []) {
    const match = /^REC-\d{4}-(\d+)$/.exec(c?.serial ?? '')
    if (match) sequence = Math.max(sequence, Number(match[1]))
  }
}

export function activeCertificates(certificates) {
  return (certificates ?? []).filter((c) => c.status === 'active')
}

/** Transfer moves ownership; retired certificates cannot change hands. */
export function transfer(certificates, certificateId, to, at = new Date()) {
  if (!to) return certificates
  return (certificates ?? []).map((c) => {
    if (c.id !== certificateId || c.status !== 'active') return c
    return {
      ...c,
      owner: to,
      history: [
        ...c.history,
        { action: 'transferred', from: c.owner, to, at: new Date(at).toISOString() },
      ],
    }
  })
}

/** Retiring is terminal: the record stays, the certificate stops circulating. */
export function retire(certificates, certificateId, beneficiary, at = new Date()) {
  return (certificates ?? []).map((c) => {
    if (c.id !== certificateId || c.status !== 'active') return c
    return {
      ...c,
      status: 'retired',
      retiredAt: new Date(at).toISOString(),
      history: [
        ...c.history,
        { action: 'retired', by: c.owner, beneficiary, at: new Date(at).toISOString() },
      ],
    }
  })
}

export function summarize(certificates) {
  const all = certificates ?? []
  const active = all.filter((c) => c.status === 'active')
  const retired = all.filter((c) => c.status === 'retired')
  const sum = (rows) => rows.reduce((total, c) => total + Number(c.energyMWh || 0), 0)
  return {
    total: all.length,
    active: active.length,
    retired: retired.length,
    activeMWh: sum(active),
    retiredMWh: sum(retired),
  }
}

/** Per-panel issued/active/retired breakdown. */
export function byPanel(certificates) {
  const map = new Map()
  for (const c of certificates ?? []) {
    const row = map.get(c.panelId) ?? {
      panelId: c.panelId,
      issuedMWh: 0,
      activeMWh: 0,
      retiredMWh: 0,
      certificates: 0,
    }
    row.issuedMWh += Number(c.energyMWh || 0)
    row.certificates += 1
    if (c.status === 'active') row.activeMWh += Number(c.energyMWh || 0)
    if (c.status === 'retired') row.retiredMWh += Number(c.energyMWh || 0)
    map.set(c.panelId, row)
  }
  return [...map.values()].sort((a, b) => b.issuedMWh - a.issuedMWh)
}
